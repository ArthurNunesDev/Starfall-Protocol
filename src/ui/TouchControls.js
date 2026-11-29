import { Input } from "../core/Input.js";
import { touchHud } from "./touchHud.js";

// Controles de toque para celular e tablet: joystick virtual à esquerda e os
// cinco botões de habilidade à direita. Eles apertam "teclas virtuais" na
// entrada da partida atual, então o resto do jogo (inclusive o online) não muda.

const STICK_RADIUS = 52;
const DEAD_ZONE = 0.28;
const ABILITY_CODES = Object.freeze({ Q: "KeyQ", Z: "KeyZ", X: "KeyX", C: "KeyC", V: "KeyV" });
const DIRECTION_KEYS = Object.freeze(["KeyD", "KeyS", "KeyA", "KeyW"]);

export class TouchControls {
  #root;
  #zone;
  #base;
  #knob;
  #buttons = new Map();
  #stickPointer = null;
  #origin = { x: 0, y: 0 };
  #heldKeys = new Set();
  #enabled = false;
  #frame = 0;
  #vehicleButton = null;
  #vehicleState = null;

  constructor(viewport) {
    if (!viewport) return;
    this.#root = document.createElement("div");
    this.#root.className = "touch-controls";
    this.#root.setAttribute("aria-hidden", "true");
    this.#root.innerHTML = `
      <div class="touch-rotate">GIRE O CELULAR PARA JOGAR NA HORIZONTAL ⟳</div>
      <div class="touch-zone"><div class="touch-stick"><div class="touch-stick__knob"></div></div></div>
      <div class="touch-buttons">
        ${Object.keys(ABILITY_CODES).map((key) => `<button type="button" class="touch-ability touch-ability--${key.toLowerCase()}" data-touch-key="${key}"><b>${key}</b><span class="touch-ability__label"></span><span class="touch-ability__status"></span></button>`).join("")}
        <button type="button" class="touch-vehicle" data-touch-vehicle hidden>DIRIGIR</button>
      </div>`;
    viewport.append(this.#root);
    this.#zone = this.#root.querySelector(".touch-zone");
    this.#base = this.#root.querySelector(".touch-stick");
    this.#knob = this.#root.querySelector(".touch-stick__knob");
    for (const button of this.#root.querySelectorAll("[data-touch-key]")) this.#bindButton(button);
    // Botão do Bradley: só aparece perto do tanque (com o aprimoramento) ou dirigindo.
    this.#vehicleButton = this.#root.querySelector("[data-touch-vehicle]");
    this.#vehicleButton.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      Input.active?.setVirtualKey("KeyF", true);
      Input.active?.setVirtualKey("KeyF", false);
    });
    this.#bindStick();

    if (window.matchMedia?.("(pointer: coarse)").matches) this.#setEnabled(true);
    // Aparelho híbrido: o primeiro toque liga os controles; usar o teclado desliga.
    window.addEventListener("touchstart", () => this.#setEnabled(true), { passive: true });
    window.addEventListener("keydown", (event) => {
      if (/^(Key[WASDQZXCV]|Arrow)/.test(event.code)) this.#setEnabled(false);
    });
    window.addEventListener("blur", () => this.#releaseAll());
  }

  #setEnabled(enabled) {
    if (this.#enabled === enabled) return;
    this.#enabled = enabled;
    touchHud.active = enabled;
    touchHud.slots = null;
    document.body.classList.toggle("touch-mode", enabled);
    if (!enabled) this.#releaseAll();
    cancelAnimationFrame(this.#frame);
    if (enabled) this.#frame = requestAnimationFrame(() => this.#refresh());
  }

  #bindButton(button) {
    const code = ABILITY_CODES[button.dataset.touchKey];
    const release = (event) => {
      if (!button.classList.contains("is-held")) return;
      button.classList.remove("is-held");
      Input.active?.setVirtualKey(code, false);
      if (event?.pointerId !== undefined && button.hasPointerCapture?.(event.pointerId)) button.releasePointerCapture(event.pointerId);
    };
    button.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      button.setPointerCapture?.(event.pointerId);
      button.classList.add("is-held");
      Input.active?.setVirtualKey(code, true);
    });
    button.addEventListener("pointerup", release);
    button.addEventListener("pointercancel", release);
    button.addEventListener("contextmenu", (event) => event.preventDefault());
  }

  #bindStick() {
    this.#zone.addEventListener("pointerdown", (event) => {
      if (this.#stickPointer !== null) return;
      event.preventDefault();
      this.#stickPointer = event.pointerId;
      this.#zone.setPointerCapture?.(event.pointerId);
      const rect = this.#zone.getBoundingClientRect();
      this.#origin = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      this.#base.style.left = `${this.#origin.x}px`;
      this.#base.style.top = `${this.#origin.y}px`;
      this.#base.classList.add("is-active");
      this.#moveStick(event);
    });
    this.#zone.addEventListener("pointermove", (event) => {
      if (event.pointerId === this.#stickPointer) this.#moveStick(event);
    });
    const end = (event) => {
      if (event.pointerId !== this.#stickPointer) return;
      this.#stickPointer = null;
      this.#base.classList.remove("is-active");
      this.#base.style.left = "";
      this.#base.style.top = "";
      this.#knob.style.transform = "";
      this.#setDirection([]);
    };
    this.#zone.addEventListener("pointerup", end);
    this.#zone.addEventListener("pointercancel", end);
  }

  #moveStick(event) {
    const rect = this.#zone.getBoundingClientRect();
    let dx = event.clientX - rect.left - this.#origin.x;
    let dy = event.clientY - rect.top - this.#origin.y;
    const distance = Math.hypot(dx, dy);
    if (distance > STICK_RADIUS) {
      dx = (dx / distance) * STICK_RADIUS;
      dy = (dy / distance) * STICK_RADIUS;
    }
    this.#knob.style.transform = `translate(${dx}px, ${dy}px)`;
    if (distance < STICK_RADIUS * DEAD_ZONE) {
      this.#setDirection([]);
      return;
    }
    // O movimento do jogo é em 8 direções: cada setor de 45° aperta uma ou duas teclas.
    const sector = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
    const index = ((sector % 8) + 8) % 8;
    const keys = index % 2 === 0
      ? [DIRECTION_KEYS[index / 2]]
      : [DIRECTION_KEYS[(index - 1) / 2], DIRECTION_KEYS[((index + 1) / 2) % 4]];
    this.#setDirection(keys);
    Input.active?.setAimDirection(dx, dy);
  }

  #setDirection(keys) {
    const input = Input.active;
    for (const code of this.#heldKeys) {
      if (!keys.includes(code)) input?.setVirtualKey(code, false);
    }
    for (const code of keys) input?.setVirtualKey(code, true);
    this.#heldKeys = new Set(keys);
  }

  #releaseAll() {
    this.#setDirection([]);
    for (const [key, code] of Object.entries(ABILITY_CODES)) {
      Input.active?.setVirtualKey(code, false);
      this.#root?.querySelector(`[data-touch-key="${key}"]`)?.classList.remove("is-held");
    }
  }

  // Atualiza nome, recarga e estado de cada botão com o que o Renderer entregou.
  #refresh() {
    if (!this.#enabled) return;
    const slots = touchHud.slots ?? [];
    for (const button of this.#root.querySelectorAll("[data-touch-key]")) {
      const slot = slots.find((item) => item.key === button.dataset.touchKey);
      const label = slot?.label ?? "";
      const status = slot?.status ?? "";
      if (!this.#buttons.has(button)) this.#buttons.set(button, { label: null, status: null, ready: null });
      const last = this.#buttons.get(button);
      if (last.label !== label) button.querySelector(".touch-ability__label").textContent = last.label = label;
      // Ícone próprio da habilidade no lugar da letra da tecla (que não existe no toque).
      const icon = slot?.icon ?? "";
      if (last.icon !== icon) {
        last.icon = icon;
        button.classList.toggle("has-icon", Boolean(icon));
        if (icon) button.style.setProperty("--icon", `url("${icon}")`);
        else button.style.removeProperty("--icon");
      }
      if (last.status !== status) button.querySelector(".touch-ability__status").textContent = last.status = status;
      const ready = slot ? slot.ready !== false : true;
      if (last.ready !== ready) {
        button.classList.toggle("is-cooling", !(last.ready = ready));
        // Ficou pronta: pulso curto no botão.
        if (ready && last.seen) { button.classList.remove("is-ready-pulse"); void button.offsetWidth; button.classList.add("is-ready-pulse"); }
      }
      last.seen = true;
      const cooldown = Math.round((slot?.cooldown ?? 0) * 100) / 100;
      if (last.cooldown !== cooldown) button.style.setProperty("--cd", String(last.cooldown = cooldown));
    }
    const vehicle = touchHud.vehicle ?? null;
    if (vehicle !== this.#vehicleState) {
      this.#vehicleState = vehicle;
      this.#vehicleButton.hidden = !vehicle;
      this.#vehicleButton.textContent = vehicle === "exit" ? "SAIR DO TANQUE" : "DIRIGIR";
      this.#vehicleButton.classList.toggle("is-exit", vehicle === "exit");
    }
    this.#frame = requestAnimationFrame(() => this.#refresh());
  }
}
