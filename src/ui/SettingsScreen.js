import { settings } from "../core/Settings.js";
import {
  BINDABLE_ACTIONS, DEFAULT_KEYBINDS, actionForCode, bindingFor, isBindable, keyLabel, onBindingsChange, resetBindings, setBinding, slotKeyLabel,
} from "../core/keybinds.js";

const PROGRESS_KEYS = Object.freeze(["starfall-protocol:player-profile", "starfall-protocol:active-session"]);
const CONFIRM_WINDOW = 4000;

// Liga os controles da tela de configurações às preferências salvas.
export class SettingsScreen {
  #confirmTimer = null;
  // Ação esperando a tecla nova: { action, button }.
  #capturing = null;

  constructor() {
    this.#buildKeybindRows();
    for (const toggle of document.querySelectorAll("[data-setting-toggle]")) {
      toggle.addEventListener("change", () => settings.set(toggle.dataset.settingToggle, toggle.checked));
    }
    for (const range of document.querySelectorAll("[data-setting-range]")) {
      range.addEventListener("input", () => settings.set(range.dataset.settingRange, Number(range.value)));
    }
    document.addEventListener("click", (event) => {
      const choice = event.target.closest("[data-setting-choice]");
      if (choice) {
        settings.set(choice.dataset.settingChoice, choice.dataset.value);
        return;
      }
      if (event.target.closest('[data-action="reset-settings"]')) settings.reset();
      if (event.target.closest('[data-action="reset-keybinds"]')) {
        this.#stopCapture();
        resetBindings();
        this.#status("Teclas restauradas: Q, Z, X, C, V e F.");
      }
      if (event.target.closest("[data-screen]")) this.#stopCapture();
      const keybind = event.target.closest("[data-keybind]");
      if (keybind && this.#capturing?.button !== keybind) this.#startCapture(keybind);
      const wipe = event.target.closest('[data-action="wipe-progress"]');
      if (wipe) this.#wipeProgress(wipe);
    });
    settings.subscribe(() => this.#render());
    onBindingsChange(() => this.#renderKeybinds());
    // Fechou as configurações da pausa no meio de uma troca de tecla.
    document.addEventListener("starfall:settings-closed", () => this.#stopCapture());
    this.#render();
  }

  // ---------- Teclas ----------

  #buildKeybindRows() {
    const panel = document.querySelector("[data-keybind-panel]");
    const reset = panel?.querySelector("[data-keybind-reset]");
    if (!panel || panel.querySelector("[data-keybind]")) return;
    for (const action of BINDABLE_ACTIONS) {
      const row = document.createElement("div");
      row.className = "setting-row setting-row--keybind";
      const text = document.createElement("span");
      const title = document.createElement("strong");
      title.textContent = action.label.toUpperCase();
      const hint = document.createElement("small");
      hint.dataset.keybindHint = action.code;
      text.append(title, hint);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "keybind-button";
      button.dataset.keybind = action.code;
      row.append(text, button);
      panel.insertBefore(row, reset);
    }
  }

  #renderKeybinds() {
    for (const action of BINDABLE_ACTIONS) {
      const code = bindingFor(action.code);
      const button = document.querySelector(`[data-keybind="${action.code}"]`);
      const hint = document.querySelector(`[data-keybind-hint="${action.code}"]`);
      const custom = code !== DEFAULT_KEYBINDS[action.code];
      if (hint) hint.textContent = custom ? `${action.hint} · padrão: ${keyLabel(DEFAULT_KEYBINDS[action.code])}` : action.hint;
      if (!button || this.#capturing?.button === button) continue;
      button.textContent = keyLabel(code);
      button.classList.toggle("is-custom", custom);
      button.setAttribute("aria-label", `${action.label}: ${keyLabel(code)}. Clique para trocar a tecla.`);
    }
    // Rodapé da partida: teclas das habilidades.
    const footer = document.querySelector("[data-ability-keys]");
    if (footer) footer.textContent = ["Q", "Z", "X", "C", "V"].map((slot) => slotKeyLabel(slot)).join(" ");
  }

  #startCapture(button) {
    this.#stopCapture();
    this.#capturing = { action: button.dataset.keybind, button };
    button.classList.add("is-listening");
    button.textContent = "APERTE…";
    const action = BINDABLE_ACTIONS.find((entry) => entry.code === button.dataset.keybind);
    this.#status(`Aperte a tecla nova para ${action?.label ?? "a ação"} (Esc cancela).`);
    window.addEventListener("keydown", this.#captureKey, true);
    window.addEventListener("mousedown", this.#captureMouse, true);
    window.addEventListener("contextmenu", this.#blockMenu, true);
  }

  #stopCapture() {
    if (!this.#capturing) return;
    this.#capturing.button.classList.remove("is-listening");
    this.#capturing = null;
    window.removeEventListener("keydown", this.#captureKey, true);
    window.removeEventListener("mousedown", this.#captureMouse, true);
    // O menu do botão direito só volta depois do clique que escolheu a tecla.
    setTimeout(() => window.removeEventListener("contextmenu", this.#blockMenu, true), 0);
    this.#renderKeybinds();
  }

  #blockMenu = (event) => { event.preventDefault(); };

  // A tecla escolhida não chega ao jogo (nem pausa, nem solta habilidade).
  #captureKey = (event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.repeat) return;
    if (event.code === "Escape") {
      this.#stopCapture();
      this.#status("Troca cancelada.");
      return;
    }
    this.#bind(event.code);
  };

  #captureMouse = (event) => {
    if (event.button === 0) {
      // Clique fora do botão cancela; no próprio botão continua esperando.
      if (!event.target.closest?.("[data-keybind]")) {
        this.#stopCapture();
        this.#status("Troca cancelada.");
      }
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    this.#bind(`Mouse${event.button}`);
  };

  #bind(code) {
    const capture = this.#capturing;
    if (!capture) return;
    const action = BINDABLE_ACTIONS.find((entry) => entry.code === capture.action);
    if (!isBindable(code)) {
      this.#status(`${keyLabel(code)} não pode ser usada (movimento, pausa, placar ou do navegador). Escolha outra.`);
      return;
    }
    const previous = bindingFor(capture.action);
    const owner = actionForCode(code);
    const other = owner && owner !== capture.action ? BINDABLE_ACTIONS.find((entry) => entry.code === owner) : null;
    setBinding(capture.action, code);
    this.#stopCapture();
    this.#status(other
      ? `${action.label}: ${keyLabel(code)}. ${other.label} ficou com ${keyLabel(previous)}.`
      : `${action.label}: ${keyLabel(code)}.`);
  }

  #status(text) {
    const status = document.querySelector("[data-keybind-status]");
    if (status) status.textContent = text;
  }

  #render() {
    for (const toggle of document.querySelectorAll("[data-setting-toggle]")) toggle.checked = settings.get(toggle.dataset.settingToggle) === true;
    for (const range of document.querySelectorAll("[data-setting-range]")) {
      const value = settings.get(range.dataset.settingRange);
      if (Number(range.value) !== value) range.value = String(value);
      // Trilho preenchido até o valor (CSS usa --fill).
      range.style.setProperty("--fill", `${value}%`);
    }
    for (const output of document.querySelectorAll("[data-setting-value]")) output.textContent = `${settings.get(output.dataset.settingValue)}%`;
    for (const choice of document.querySelectorAll("[data-setting-choice]")) {
      const selected = settings.get(choice.dataset.settingChoice) === choice.dataset.value;
      choice.classList.toggle("is-selected", selected);
      choice.setAttribute("aria-pressed", String(selected));
    }
    document.body.classList.toggle("reduce-motion", settings.get("reducedMotion"));
    this.#renderKeybinds();
  }

  // Fecha a escolha de tecla (ao sair da tela de configurações).
  cancelCapture() { this.#stopCapture(); }

  // Apagar progresso pede um segundo clique para confirmar.
  #wipeProgress(button) {
    if (button.dataset.confirming !== "true") {
      button.dataset.confirming = "true";
      button.textContent = "CONFIRMAR? CLIQUE DE NOVO";
      clearTimeout(this.#confirmTimer);
      this.#confirmTimer = setTimeout(() => {
        button.dataset.confirming = "false";
        button.textContent = "APAGAR PROGRESSO";
      }, CONFIRM_WINDOW);
      return;
    }
    for (const key of PROGRESS_KEYS) {
      try { localStorage.removeItem(key); } catch (error) { /* armazenamento indisponível */ }
    }
    location.reload();
  }
}
