// Abertura: logotipo e, quando tudo carrega, "clique ou aperte qualquer tecla".
// O navegador só libera o som depois de um gesto, por isso a abertura espera
// esse toque: aí toca o tema de abertura enquanto a barra de carga enche e o
// jogo segue para o menu.
const BOOT_TIME = 2600;

export class StartupScreen {
  #screenManager;
  #timeoutId = null;
  #skipButton;
  #pressButton;
  #started = false;
  #finished = false;
  #pressed = false;

  constructor(screenManager) {
    this.#screenManager = screenManager;
    this.#skipButton = document.querySelector("[data-skip-startup]");
    this.#pressButton = document.querySelector("[data-startup-press]");

    if (!this.#skipButton) {
      throw new Error("Botão para pular a inicialização não encontrado.");
    }

    this.#skipButton.addEventListener("click", (event) => { event.stopPropagation(); this.finish(); });
    this.#pressButton?.addEventListener("click", () => this.#press());
    // Qualquer tecla (menos Tab, para navegar) ou toque na tela começa.
    window.addEventListener("keydown", (event) => {
      if (!this.#active || event.key === "Tab" || event.key === "Escape") return;
      if (document.activeElement === this.#skipButton && (event.key === "Enter" || event.key === " ")) return;
      this.#press();
    });
    document.querySelector("#startup-screen")?.addEventListener("pointerup", (event) => {
      if (event.target.closest("[data-skip-startup]")) return;
      this.#press();
    });
  }

  get #active() {
    return !this.#finished && !document.querySelector("#startup-screen")?.hidden;
  }

  start() {
    if (this.#started) return;
    this.#started = true;
    // Se o jogador já pulou a introdução enquanto os assets carregavam, vai direto
    // ao menu em vez de agendar um retorno tardio (que poderia tirá-lo de uma partida).
    if (this.#finished) {
      this.finish();
      return;
    }
    document.body.classList.add("startup-ready");
    if (this.#pressed) this.#boot();
  }

  #press() {
    if (this.#pressed || this.#finished) return;
    this.#pressed = true;
    if (this.#started) this.#boot();
  }

  #boot() {
    document.body.classList.add("startup-pressed");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.body.classList.contains("reduce-motion");
    this.#timeoutId = window.setTimeout(() => this.finish(), reducedMotion ? 900 : BOOT_TIME);
  }

  finish() {
    this.#finished = true;
    if (this.#timeoutId !== null) {
      window.clearTimeout(this.#timeoutId);
      this.#timeoutId = null;
    }

    this.#screenManager.show("main-menu", { announce: false });
  }
}
