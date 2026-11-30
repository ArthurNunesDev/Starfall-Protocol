import { actionForCode } from "./keybinds.js";

const MOVEMENT_KEYS = new Set([
  "KeyW", "KeyA", "KeyS", "KeyD",
  "ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight",
]);
// F: entrar e sair do Bradley. São as ações; a tecla física de cada uma pode
// ser trocada em Configurações → Teclas (keybinds.js faz a tradução).
const ABILITY_KEYS = new Set(["KeyQ", "KeyZ", "KeyX", "KeyC", "KeyV", "KeyF"]);

// Tecla física → código usado pelo jogo (movimento fixo; ações conforme as teclas escolhidas).
function translate(code) {
  return actionForCode(code) ?? (MOVEMENT_KEYS.has(code) ? code : null);
}

export class Input {
  // Entrada ligada à partida atual; os controles de toque escrevem nela.
  static active = null;

  #pressedKeys = new Set();
  #aimDirection = null;
  #justPressed = new Set();
  #justReleased = new Set();
  #attached = false;
  #canvas = null;
  #mousePosition = null;

  // Tecla física apertada → ação, para soltar a ação certa mesmo se a tecla mudar.
  #held = new Map();

  #press(physical) {
    const code = translate(physical);
    if (!code) return false;
    this.#held.set(physical, code);
    if (!this.#pressedKeys.has(code)) this.#justPressed.add(code);
    this.#pressedKeys.add(code);
    return true;
  }

  #release(physical) {
    const code = this.#held.get(physical) ?? translate(physical);
    this.#held.delete(physical);
    if (!code) return false;
    // Outra tecla física ainda segura a mesma ação (trocada no meio do aperto).
    if ([...this.#held.values()].includes(code)) return true;
    if (this.#pressedKeys.delete(code)) this.#justReleased.add(code);
    return true;
  }

  #handleKeyDown = (event) => {
    if (this.#press(event.code)) event.preventDefault();
  };

  #handleKeyUp = (event) => { this.#release(event.code); };

  // Botões extras do mouse (meio, direito, laterais) também podem ser ações.
  #handleMouseDown = (event) => {
    if (event.button === 0) return;
    if (this.#press(`Mouse${event.button}`)) event.preventDefault();
  };

  #handleMouseUp = (event) => {
    if (event.button === 0) return;
    if (this.#release(`Mouse${event.button}`)) event.preventDefault();
  };

  // Botões laterais não voltam a página do navegador no meio da partida.
  #blockAuxNavigation = (event) => { if (event.button === 3 || event.button === 4) event.preventDefault(); };

  #clearPressedKeys = () => {
    for (const code of this.#pressedKeys) this.#justReleased.add(code);
    this.#pressedKeys.clear();
    this.#held.clear();
    this.#mousePosition = null;
  };

  #handlePointerMove = (event) => {
    if (!this.#canvas || event.pointerType === "touch") return;
    const rect = this.#canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      this.#mousePosition = null;
      return;
    }

    this.#mousePosition = {
      x: (event.clientX - rect.left) * (this.#canvas.clientWidth / rect.width),
      y: (event.clientY - rect.top) * (this.#canvas.clientHeight / rect.height),
    };
  };

  #contextTarget = null;
  #blockContextMenu = (event) => { event.preventDefault(); };

  #handlePointerLeave = () => {
    this.#mousePosition = null;
  };

  attach(canvas) {
    if (this.#attached) return;
    if (!(canvas instanceof HTMLCanvasElement)) {
      throw new TypeError("Input exige um Canvas válido para rastrear o cursor.");
    }

    this.#canvas = canvas;
    window.addEventListener("keydown", this.#handleKeyDown);
    window.addEventListener("keyup", this.#handleKeyUp);
    window.addEventListener("blur", this.#clearPressedKeys);
    canvas.addEventListener("pointermove", this.#handlePointerMove);
    canvas.addEventListener("pointerleave", this.#handlePointerLeave);
    // Botão direito na área do jogo não abre o menu do navegador.
    this.#contextTarget = canvas.closest(".game-screen") ?? canvas;
    this.#contextTarget.addEventListener("contextmenu", this.#blockContextMenu);
    this.#contextTarget.addEventListener("mousedown", this.#handleMouseDown);
    window.addEventListener("mouseup", this.#handleMouseUp);
    window.addEventListener("auxclick", this.#blockAuxNavigation);
    this.#attached = true;
    Input.active = this;
  }

  detach() {
    if (!this.#attached) return;
    window.removeEventListener("keydown", this.#handleKeyDown);
    window.removeEventListener("keyup", this.#handleKeyUp);
    window.removeEventListener("blur", this.#clearPressedKeys);
    this.#canvas?.removeEventListener("pointermove", this.#handlePointerMove);
    this.#canvas?.removeEventListener("pointerleave", this.#handlePointerLeave);
    this.#contextTarget?.removeEventListener("contextmenu", this.#blockContextMenu);
    this.#contextTarget?.removeEventListener("mousedown", this.#handleMouseDown);
    window.removeEventListener("mouseup", this.#handleMouseUp);
    window.removeEventListener("auxclick", this.#blockAuxNavigation);
    this.#contextTarget = null;
    this.#clearPressedKeys();
    this.#justPressed.clear();
    this.#justReleased.clear();
    this.#canvas = null;
    this.#aimDirection = null;
    this.#attached = false;
    if (Input.active === this) Input.active = null;
  }

  // Teclas virtuais (joystick e botões na tela) passam pelo mesmo caminho do teclado.
  setVirtualKey(code, down) {
    if (!MOVEMENT_KEYS.has(code) && !ABILITY_KEYS.has(code)) return;
    if (down) {
      if (!this.#pressedKeys.has(code)) this.#justPressed.add(code);
      this.#pressedKeys.add(code);
    } else if (this.#pressedKeys.delete(code)) {
      this.#justReleased.add(code);
    }
  }

  // Direção de mira no toque (vetor unitário): substitui o cursor do mouse.
  setAimDirection(x, y) {
    const length = Math.hypot(x, y);
    this.#aimDirection = length > 0 ? { x: x / length, y: y / length } : null;
  }

  get aimDirection() { return this.#aimDirection; }

  isPressed(code) { return this.#pressedKeys.has(code); }

  consumePressed(code) {
    const pressed = this.#justPressed.has(code);
    this.#justPressed.delete(code);
    return pressed;
  }

  // Sem consumir: só verifica se a tecla foi apertada (buffer de habilidades).
  peekPressed(code) { return this.#justPressed.has(code); }

  // Reinsere um aperto guardado no buffer, para a habilidade usar agora.
  pushPressed(code) { this.#justPressed.add(code); }

  consumeReleased(code) {
    const released = this.#justReleased.has(code);
    this.#justReleased.delete(code);
    return released;
  }

  get mousePosition() { return this.#mousePosition; }
}
