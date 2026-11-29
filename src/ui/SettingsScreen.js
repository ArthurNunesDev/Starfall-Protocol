import { settings } from "../core/Settings.js";

const PROGRESS_KEYS = Object.freeze(["starfall-protocol:player-profile", "starfall-protocol:active-session"]);
const CONFIRM_WINDOW = 4000;

// Liga os controles da tela de configurações às preferências salvas.
export class SettingsScreen {
  #confirmTimer = null;

  constructor() {
    for (const toggle of document.querySelectorAll("[data-setting-toggle]")) {
      toggle.addEventListener("change", () => settings.set(toggle.dataset.settingToggle, toggle.checked));
    }
    document.addEventListener("click", (event) => {
      const choice = event.target.closest("[data-setting-choice]");
      if (choice) {
        settings.set(choice.dataset.settingChoice, choice.dataset.value);
        return;
      }
      if (event.target.closest('[data-action="reset-settings"]')) settings.reset();
      const wipe = event.target.closest('[data-action="wipe-progress"]');
      if (wipe) this.#wipeProgress(wipe);
    });
    settings.subscribe(() => this.#render());
    this.#render();
  }

  #render() {
    for (const toggle of document.querySelectorAll("[data-setting-toggle]")) toggle.checked = settings.get(toggle.dataset.settingToggle) === true;
    for (const choice of document.querySelectorAll("[data-setting-choice]")) {
      const selected = settings.get(choice.dataset.settingChoice) === choice.dataset.value;
      choice.classList.toggle("is-selected", selected);
      choice.setAttribute("aria-pressed", String(selected));
    }
    document.body.classList.toggle("reduce-motion", settings.get("reducedMotion"));
  }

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
