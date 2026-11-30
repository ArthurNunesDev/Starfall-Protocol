// Menu de pausa da partida: continuar, configurações, reiniciar (com confirmação)
// e voltar ao menu. Fica por cima da arena, dentro da área do jogo (funciona em
// tela cheia). As configurações abrem ali mesmo: o conteúdo da tela de
// configurações é emprestado para a pausa e devolvido ao fechar.
// Quem decide o que cada botão faz é o MainMenu (solo) ou o multijogador.

const CONFIRM_TIME = 3000;

function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds || 0));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

class PauseMenu {
  #overlay = null;
  #handlers = {};
  #confirmTimer = 0;
  #restartButton = null;
  #lastFocus = null;
  #panel = null;
  #settingsView = null;
  #settingsBody = null;
  // De onde veio o conteúdo das configurações (para devolver no lugar).
  #borrowed = null;

  // { resume, restart, menu }
  bind(handlers) { this.#handlers = handlers ?? {}; }

  get isOpen() { return Boolean(this.#overlay && !this.#overlay.hidden); }

  get settingsOpen() { return Boolean(this.#borrowed); }

  // Abre as configurações dentro da pausa.
  openSettings() {
    if (!this.isOpen || this.#borrowed) return;
    const groups = document.querySelector("#settings-screen .settings-groups");
    if (!groups) return;
    this.#borrowed = { groups, parent: groups.parentNode, next: groups.nextSibling };
    this.#settingsBody.append(groups);
    this.#panel.hidden = true;
    this.#settingsView.hidden = false;
    this.#overlay.classList.add("is-settings");
    this.#settingsBody.scrollTop = 0;
    this.#settingsView.querySelector("[data-pause-action='settings-back']").focus({ preventScroll: true });
  }

  // Volta para a pausa e devolve as configurações à tela delas.
  closeSettings({ focus = true } = {}) {
    if (!this.#borrowed) return;
    document.dispatchEvent(new CustomEvent("starfall:settings-closed"));
    const { groups, parent, next } = this.#borrowed;
    parent.insertBefore(groups, next && next.parentNode === parent ? next : null);
    this.#borrowed = null;
    this.#settingsView.hidden = true;
    this.#overlay.classList.remove("is-settings");
    this.#panel.hidden = false;
    if (focus) this.#overlay.querySelector("[data-pause-action='settings']")?.focus({ preventScroll: true });
  }

  // stats: { wave, kills, elapsed, level } · online: partida cooperativa · note: aviso extra
  open({ stats = null, online = false, note = "" } = {}) {
    const overlay = this.#build();
    const wasOpen = !overlay.hidden;
    const noteText = note || (online ? "A partida fica pausada para todo o esquadrão." : "");
    const noteElement = overlay.querySelector("[data-pause-note]");
    noteElement.textContent = noteText;
    noteElement.hidden = !noteText;
    overlay.querySelector("[data-pause-menu-hint]").textContent = online ? "Sai da sala e encerra a partida" : "A partida fica salva em Continuar";
    const values = {
      wave: String(stats?.wave ?? 1).padStart(2, "0"),
      kills: String(stats?.kills ?? 0),
      time: formatTime(stats?.elapsed),
      level: String(stats?.level ?? 1),
    };
    for (const [key, value] of Object.entries(values)) overlay.querySelector(`[data-pause-stat="${key}"]`).textContent = value;
    overlay.querySelector("[data-pause-action='resume'] .pause-button__hint").textContent = document.body.classList.contains("touch-mode") ? "Volta para a partida" : "Esc ou P";
    this.#resetConfirm();
    overlay.hidden = false;
    document.body.classList.add("game-paused");
    if (!wasOpen) {
      this.#lastFocus = document.activeElement;
      overlay.querySelector("[data-pause-action='resume']").focus({ preventScroll: true });
    }
  }

  close() {
    if (!this.#overlay || this.#overlay.hidden) return;
    this.closeSettings({ focus: false });
    this.#overlay.hidden = true;
    this.#resetConfirm();
    document.body.classList.remove("game-paused");
    if (this.#lastFocus instanceof HTMLElement && document.contains(this.#lastFocus)) this.#lastFocus.focus({ preventScroll: true });
    this.#lastFocus = null;
  }

  #build() {
    if (this.#overlay) return this.#overlay;
    const host = document.querySelector(".game-viewport") ?? document.body;
    const overlay = element("div", "pause-overlay");
    overlay.hidden = true;
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-labelledby", "pause-title");

    const panel = element("div", "pause-panel");
    const header = element("div", "pause-header");
    const glyph = element("span", "pause-glyph");
    glyph.setAttribute("aria-hidden", "true");
    glyph.append(element("i"), element("i"));
    const title = element("h2", "pause-title", "Pausado");
    title.id = "pause-title";
    header.append(glyph, title);

    const stats = element("dl", "pause-stats");
    for (const [key, label] of [["wave", "Wave"], ["kills", "Eliminações"], ["time", "Tempo"], ["level", "Nível"]]) {
      const cell = element("div", "pause-stat");
      const value = element("dd", "pause-stat__value", "—");
      value.dataset.pauseStat = key;
      cell.append(element("dt", "pause-stat__label", label), value);
      stats.append(cell);
    }

    const actions = element("div", "pause-actions");
    const button = (action, label, hint, extra = "") => {
      const node = element("button", `pause-button ${extra}`.trim());
      node.type = "button";
      node.dataset.pauseAction = action;
      const text = element("span", "pause-button__label", label);
      const small = element("small", "pause-button__hint", hint);
      if (action === "menu") small.dataset.pauseMenuHint = "";
      node.append(text, small);
      return node;
    };
    const resume = button("resume", "Continuar", "Esc ou P", "pause-button--primary");
    const settingsButton = button("settings", "Configurações", "Som, vídeo, mira, HUD e teclas");
    this.#restartButton = button("restart", "Reiniciar", "Começa a partida de novo, do zero");
    const menu = button("menu", "Voltar ao menu", "A partida fica salva em Continuar");
    actions.append(resume, settingsButton, this.#restartButton, menu);

    const note = element("p", "pause-note");
    note.dataset.pauseNote = "";
    panel.append(header, stats, actions, note);

    // Configurações dentro da pausa (mesma lista da tela do menu).
    const settingsView = element("div", "pause-settings");
    settingsView.hidden = true;
    settingsView.setAttribute("aria-labelledby", "pause-settings-title");
    const settingsHeader = element("div", "pause-settings__header");
    const back = element("button", "pause-settings__back");
    back.type = "button";
    back.dataset.pauseAction = "settings-back";
    back.append(element("span", "", "←"), element("span", "", "Voltar à pausa"));
    back.firstChild.setAttribute("aria-hidden", "true");
    const settingsTitle = element("h2", "pause-settings__title", "Configurações");
    settingsTitle.id = "pause-settings-title";
    settingsHeader.append(back, settingsTitle, element("small", "pause-settings__hint", "Esc volta à pausa · tudo fica salvo"));
    const settingsBody = element("div", "pause-settings__body");
    settingsView.append(settingsHeader, settingsBody);
    this.#panel = panel;
    this.#settingsView = settingsView;
    this.#settingsBody = settingsBody;
    overlay.append(panel, settingsView);
    overlay.addEventListener("click", (event) => {
      const action = event.target.closest("[data-pause-action]")?.dataset.pauseAction;
      if (action === "resume") this.#handlers.resume?.();
      else if (action === "settings") this.openSettings();
      else if (action === "settings-back") this.closeSettings();
      else if (action === "menu") this.#handlers.menu?.();
      else if (action === "restart") {
        // Reiniciar apaga o progresso: pede um segundo clique para confirmar.
        if (!this.#confirmTimer) {
          this.#restartButton.classList.add("is-confirming");
          this.#restartButton.querySelector(".pause-button__label").textContent = "Confirmar reinício";
          this.#restartButton.querySelector(".pause-button__hint").textContent = "Clique de novo: o progresso desta partida será perdido";
          this.#confirmTimer = window.setTimeout(() => this.#resetConfirm(), CONFIRM_TIME);
        } else {
          this.#resetConfirm();
          this.#handlers.restart?.();
        }
      }
    });
    host.append(overlay);
    this.#overlay = overlay;
    return overlay;
  }

  #resetConfirm() {
    if (this.#confirmTimer) window.clearTimeout(this.#confirmTimer);
    this.#confirmTimer = 0;
    if (!this.#restartButton) return;
    this.#restartButton.classList.remove("is-confirming");
    this.#restartButton.querySelector(".pause-button__label").textContent = "Reiniciar";
    this.#restartButton.querySelector(".pause-button__hint").textContent = "Começa a partida de novo, do zero";
  }
}

export const pauseMenu = new PauseMenu();
