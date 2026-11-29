const MOVEMENT_KEYS = new Set([
  "KeyW", "KeyA", "KeyS", "KeyD",
  "ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight",
]);
// F: entrar e sair do Bradley.
const ABILITY_KEYS = new Set(["KeyQ", "KeyZ", "KeyX", "KeyC", "KeyV", "KeyF"]);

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

  #handleKeyDown = (event) => {
    if (!MOVEMENT_KEYS.has(event.code) && !ABILITY_KEYS.has(event.code)) return;
    event.preventDefault();
    if (!this.#pressedKeys.has(event.code)) this.#justPressed.add(event.code);
    this.#pressedKeys.add(event.code);
  };

  #handleKeyUp = (event) => {
    if (this.#pressedKeys.delete(event.code)) this.#justReleased.add(event.code);
  };

  #clearPressedKeys = () => {
    for (const code of this.#pressedKeys) this.#justReleased.add(code);
    this.#pressedKeys.clear();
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
