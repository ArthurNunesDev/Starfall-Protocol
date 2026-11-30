import { OPERATORS } from "../data/operators.js";
import { MAPS } from "../data/maps.js";
import { OperatorSheet } from "./OperatorSheet.js";
import { pauseMenu } from "./PauseMenu.js";
import { scoreboard } from "./Scoreboard.js";

export class MainMenu {
  #screenManager;
  #game;
  #profile;
  #operatorSheet;
  #selectedMapId = "containment";
  #selectedMapSizeId = "medium";
  #multiplayer;

  constructor(screenManager, game, profile, multiplayer = null) {
    this.#screenManager = screenManager;
    this.#game = game;
    this.#profile = profile;
    this.#multiplayer = multiplayer;
    const sheetContainer = document.querySelector("#operator-sheet");
    if (sheetContainer instanceof HTMLElement) this.#operatorSheet = new OperatorSheet(sheetContainer);
    document.addEventListener("click", this.#handleClick);
    document.addEventListener("keydown", this.#handleKeydown);
    document.addEventListener("fullscreenchange", this.#handleFullscreenChange);
    // Trocar de aba ou minimizar no meio da partida solo: pausa sozinha.
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden" && !this.#onlineMatch && this.#game.isRunning && !this.#game.isPaused
        && this.#screenManager.currentScreen === "game-screen") this.#pauseGame();
    });
    // Placar: dados do co-op (anfitrião ou convidado) ou da partida solo.
    scoreboard.bind(() => (this.#onlineMatch ? this.#multiplayer.scoreboard : this.#game.scoreboard));
    document.addEventListener("keyup", (event) => {
      if (event.code === "Tab") scoreboard.close();
    });
    window.addEventListener("blur", () => scoreboard.close());
    pauseMenu.bind({
      resume: () => this.#resumeGame(),
      restart: () => this.#restartFromPause(),
      menu: () => this.#menuFromPause(),
    });
    this.#renderCharacterSelection();
    this.#refreshArchives();


    const fullscreenButton = document.querySelector('[data-action="fullscreen"]');
    fullscreenButton?.addEventListener("click", () => this.#toggleFullscreen(fullscreenButton));
  }

  #handleClick = (event) => {
    const mapButton = event.target.closest("[data-map-id]");
    if (mapButton) {
      this.#selectedMapId = mapButton.dataset.mapId;
      this.#renderMapSelection();
      return;
    }

    const mapSizeButton = event.target.closest("[data-map-size-id]");
    if (mapSizeButton) {
      this.#selectedMapSizeId = mapSizeButton.dataset.mapSizeId;
      this.#renderMapSizeSelection();
      return;
    }

    const characterButton = event.target.closest("[data-character-id]");
    if (characterButton) {
      this.#profile.selectCharacter(characterButton.dataset.characterId);
      this.#renderCharacterSelection();
      return;
    }

    const actionButton = event.target.closest("[data-action]");
    if (actionButton?.dataset.action === "scoreboard") {
      scoreboard.toggle();
      return;
    }

    if (actionButton?.dataset.action === "pause-game") {
      if (pauseMenu.isOpen) this.#resumeGame();
      else this.#pauseGame();
      return;
    }

    // Volta para a última partida salva (mesmo operador, mapa, wave e aprimoramentos).
    if (actionButton?.dataset.action === "continue-game") {
      this.#game.endSession({ keepSaved: true });
      if (!this.#game.restoreSession()) {
        this.#refreshContinue();
        return;
      }
      this.#screenManager.show("game-screen");
      try {
        this.#game.start();
      } catch (error) {
        this.#game.endSession();
        this.#screenManager.show("main-menu");
        this.#refreshContinue();
        console.error("Não foi possível retomar a partida:", error);
      }
      return;
    }

    if (actionButton?.dataset.action === "enter-game") {
      this.#renderCharacterSelection();
      this.#screenManager.show("character-select-screen");
      return;
    }

    if (actionButton?.dataset.action === "restart-game") {
      if (this.#multiplayer?.active) {
        this.#multiplayer.requestRestart();
        return;
      }
      this.#screenManager.show("game-screen");
      this.#game.restart();
      return;
    }

    if (actionButton?.dataset.action === "start-selected-game") {
      const profile = this.#profile.getProfile();
      if (!profile.unlockedCharacters.includes(profile.selectedCharacter)) {
        this.#renderCharacterSelection();
        return;
      }
      this.#renderMapSelection();
      this.#screenManager.show("map-select-screen");
      return;
    }

    // Sorteia um mapa diferente do atual e só marca a escolha; o jogador ainda
    // confere o tamanho da arena antes de iniciar.
    if (actionButton?.dataset.action === "choose-random-map") {
      const others = MAPS.filter((map) => map.id !== this.#selectedMapId);
      this.#selectedMapId = others[Math.floor(Math.random() * others.length)].id;
      this.#renderMapSelection();
      const card = document.querySelector(`[data-map-id="${this.#selectedMapId}"]`);
      card?.classList.remove("is-drawn"); void card?.offsetWidth; card?.classList.add("is-drawn");
      card?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
      return;
    }

    if (actionButton?.dataset.action === "launch-selected-game") {
      const profile = this.#profile.getProfile();
      if (!profile.unlockedCharacters.includes(profile.selectedCharacter)) {
        this.#screenManager.show("character-select-screen");
        this.#renderCharacterSelection();
        return;
      }
      this.#screenManager.show("game-screen");
      try {
        // Partida nova substitui a que estava salva em "Continuar".
        this.#game.endSession();
        this.#game.start(profile.selectedCharacter, this.#selectedMapId, this.#selectedMapSizeId, this.#profile.loadoutFor(profile.selectedCharacter));
      } catch (error) {
        this.#game.endSession();
        this.#screenManager.show("main-menu");
        console.error("Não foi possível iniciar a arena:", error);
      }
      return;
    }

    const gameFullscreenButton = event.target.closest('[data-action="game-fullscreen"]');
    if (gameFullscreenButton) {
      this.#toggleGameFullscreen(gameFullscreenButton);
      return;
    }

    const screenButton = event.target.closest("[data-screen]");
    if (screenButton) {
      if (screenButton.dataset.screen === "main-menu"
        && ["game-screen", "death-screen"].includes(this.#screenManager.currentScreen)) {
        this.#leaveMatch();
      }
      if (screenButton.dataset.screen === "multiplayer-screen") this.#multiplayer?.open();
      if (screenButton.dataset.screen === "main-menu") this.#refreshArchives();
      if (screenButton.dataset.screen === "character-select-screen") this.#renderCharacterSelection();
      if (screenButton.dataset.screen === "map-select-screen") this.#renderMapSelection();
      this.#screenManager.show(screenButton.dataset.screen);
      return;
    }
  };

  #handleKeydown = (event) => {
    // Deixa o Escape fechar primeiro a ficha modal, sem sair da seleção de personagem.
    if (event.key === "Escape" && document.querySelector(".operator-sheet-dialog[open]")) return;

    if (event.key === "Escape" && this.#screenManager.currentScreen === "game-screen") {
      const viewport = document.querySelector(".game-viewport");
      if (document.fullscreenElement === viewport) {
        event.preventDefault();
        document.exitFullscreen().catch((error) => {
          console.error("Não foi possível sair da tela cheia:", error);
        });
        return;
      }
    }

    // Tab segurado na partida: placar (como no LoL). Não troca o foco da página.
    if (event.code === "Tab" && this.#screenManager.currentScreen === "game-screen") {
      event.preventDefault();
      if (!event.repeat) scoreboard.open();
      return;
    }

    // Esc ou P na partida: abre ou fecha a pausa (nas configurações da pausa, volta para ela).
    if (this.#screenManager.currentScreen === "game-screen" && !event.repeat
      && (event.key === "Escape" || event.code === "KeyP")) {
      event.preventDefault();
      if (pauseMenu.settingsOpen) pauseMenu.closeSettings();
      else if (pauseMenu.isOpen) this.#resumeGame();
      else this.#pauseGame();
      return;
    }

    if (event.key === "Escape" && this.#screenManager.currentScreen !== "main-menu"
      && this.#screenManager.currentScreen !== "startup-screen") {
      if (this.#screenManager.currentScreen === "death-screen") this.#leaveMatch();
      else if (this.#screenManager.currentScreen === "multiplayer-screen") this.#multiplayer?.leave();
      this.#refreshArchives();
      this.#screenManager.show("main-menu");
      return;
    }

    if (!["ArrowDown", "ArrowUp"].includes(event.key)
      || this.#screenManager.currentScreen !== "main-menu") return;
    const buttons = [...document.querySelectorAll("#main-menu [data-screen]:not(:disabled), #main-menu [data-action]:not(:disabled)")];
    const index = buttons.indexOf(document.activeElement);
    const next = index < 0 ? 0 : (index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
    event.preventDefault();
    buttons[next]?.focus();
  };

  #handleFullscreenChange = () => {
    const button = document.querySelector('[data-action="game-fullscreen"]');
    const viewport = document.querySelector(".game-viewport");
    if (!button || !viewport) return;

    const isFullscreen = document.fullscreenElement === viewport;
    button.textContent = isFullscreen ? "SAIR DA TELA CHEIA" : "TELA CHEIA";
    button.setAttribute("aria-label", isFullscreen ? "Sair da tela cheia" : "Expandir mapa para tela cheia");
  };

  get #onlineMatch() { return this.#multiplayer?.active === true && this.#multiplayer.inMatch === true; }

  #pauseGame() {
    if (this.#screenManager.currentScreen !== "game-screen") return;
    if (this.#onlineMatch) {
      this.#multiplayer.setPaused(true);
      pauseMenu.open({ stats: this.#multiplayer.pauseSummary, online: true });
      return;
    }
    if (!this.#game.isRunning) return;
    this.#game.setPaused(true);
    pauseMenu.open({ stats: this.#game.pauseSummary });
  }

  #resumeGame() {
    if (this.#onlineMatch) this.#multiplayer.setPaused(false);
    else this.#game.setPaused(false);
    pauseMenu.close();
  }

  #restartFromPause() {
    pauseMenu.close();
    if (this.#onlineMatch) {
      this.#multiplayer.requestRestart();
      return;
    }
    this.#game.restart();
  }

  // Voltar ao menu: no solo a partida fica salva para "Continuar".
  #menuFromPause() {
    pauseMenu.close();
    if (this.#onlineMatch) this.#leaveMatch();
    else this.#game.suspend();
    this.#refreshArchives();
    this.#screenManager.show("main-menu");
  }

  // Botão "Continuar": aparece com o resumo da partida salva e vira a opção principal.
  #refreshContinue() {
    const button = document.querySelector('[data-action="continue-game"]');
    const play = document.querySelector("[data-play-button]");
    if (!button) return;
    const saved = this.#game.savedSession;
    button.hidden = !saved;
    play?.classList.toggle("home-item--primary", !saved);
    const playHint = document.querySelector("[data-play-hint]");
    if (playHint) playHint.textContent = saved ? "Nova partida (substitui a salva)" : "Escolha um operador e um mapa";
    if (!saved) return;
    const map = MAPS.find((entry) => entry.id === saved.mapId);
    const operator = OPERATORS.find((entry) => entry.id === saved.characterId);
    const total = Math.floor(saved.elapsedTime);
    const time = `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
    const hint = button.querySelector("[data-continue-hint]");
    if (hint) hint.textContent = `Wave ${saved.wave} em ${map?.name ?? "arena"}, com ${operator?.name ?? "operador"} (${time})`;
  }

  // Sai da partida atual, avisando o aliado se for uma partida online.
  #leaveMatch() {
    const wasOnline = this.#multiplayer?.active === true;
    this.#multiplayer?.leave();
    // No convidado a partida roda no GuestGame; o Game local (e o save solo) fica intacto.
    if (!wasOnline || this.#game.isRunning || this.#game.isMultiplayer) this.#game.endSession();
  }

  #renderCharacterSelection() {
    const profile = this.#profile.getProfile();
    const startButton = document.querySelector('[data-action="start-selected-game"]');
    for (const button of document.querySelectorAll("[data-character-id]")) {
      const isUnlocked = profile.unlockedCharacters.includes(button.dataset.characterId);
      const isSelected = profile.selectedCharacter === button.dataset.characterId && isUnlocked;
      button.disabled = !isUnlocked;
      button.classList.toggle("is-selected", isSelected);
      button.classList.toggle("character-card--locked", !isUnlocked);
      button.setAttribute("aria-pressed", String(isSelected));
      const status = button.querySelector(".character-card__status");
      const selection = button.querySelector(".character-card__selection");
      if (status) status.textContent = isUnlocked ? "DESBLOQUEADO" : "ACESSO RESTRITO";
      // Liberado mostra a classe; bloqueado mostra como liberar.
      if (selection) selection.textContent = isUnlocked ? button.dataset.classLabel ?? "" : button.dataset.unlockLabel ?? "Bloqueado";
    }
    if (startButton) startButton.disabled = !profile.unlockedCharacters.includes(profile.selectedCharacter);
    const selectedOperator = OPERATORS.find((operator) => operator.id === profile.selectedCharacter);
    if (selectedOperator) {
      this.#operatorSheet?.show(selectedOperator, {
        loadout: this.#profile.loadoutFor(selectedOperator.id),
        onLoadoutChange: (loadout) => this.#profile.setLoadout(selectedOperator.id, loadout),
      });
    }
    else this.#operatorSheet?.clear();
  }

  // Mapa e tamanho ficam na mesma tela ("Escolha a missão").
  #renderMapSelection() {
    for (const button of document.querySelectorAll("#map-select-screen [data-map-id]")) {
      const selected = button.dataset.mapId === this.#selectedMapId;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    }
    this.#renderMapSizeSelection();
  }

  #renderMapSizeSelection() {
    const selectedMap = MAPS.find((map) => map.id === this.#selectedMapId);
    const summary = document.querySelector("#selected-map-summary");
    const arena = { small: "pequena", medium: "média", large: "grande", huge: "enorme" }[this.#selectedMapSizeId] ?? "média";
    if (summary && selectedMap) summary.textContent = `${selectedMap.name}, arena ${arena}`;
    for (const button of document.querySelectorAll("#map-select-screen [data-map-size-id]")) {
      const selected = button.dataset.mapSizeId === this.#selectedMapSizeId;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    }
  }

  #refreshArchives() {
    this.#refreshContinue();
    const profile = this.#profile.getProfile();
    this.#renderArchive("weapons", profile.unlockedWeapons);
    this.#renderArchive("enemies", profile.defeatedEnemies);
  }

  #renderArchive(type, entries) {
    const menuButton = document.querySelector(`[data-archive-button="${type}"]`);
    const lockState = document.querySelector(`[data-archive-lock="${type}"]`);
    const list = document.querySelector(`[data-archive-list="${type}"]`);
    const hasEntries = entries.length > 0;

    if (menuButton) {
      menuButton.disabled = !hasEntries;
      // A dica embaixo do item explica o que libera a seção (ou o que ela guarda).
      const lockLabel = menuButton.querySelector(".menu-button__lock");
      if (lockLabel) lockLabel.textContent = hasEntries ? lockLabel.dataset.open ?? "" : lockLabel.dataset.locked ?? "Bloqueado";
    }

    if (lockState) lockState.hidden = hasEntries;
    if (!list) return;
    list.replaceChildren();
    list.hidden = !hasEntries;

    for (const entry of entries) {
      const card = document.createElement("article");
      card.className = "archive-card";
      const title = document.createElement("strong");
      title.textContent = entry.name;
      const description = document.createElement("p");
      description.textContent = entry.description || "Registro desbloqueado.";
      const code = document.createElement("span");
      code.textContent = entry.id.toUpperCase();
      card.append(title, description, code);
      list.append(card);
    }
  }

  async #toggleGameFullscreen(button) {
    const viewport = document.querySelector(".game-viewport");
    if (!viewport) return;

    try {
      if (document.fullscreenElement === viewport) {
        await document.exitFullscreen();
      } else {
        if (!viewport.requestFullscreen) {
          throw new Error("Tela cheia não é suportada neste navegador.");
        }
        await viewport.requestFullscreen();
      }
    } catch (error) {
      console.error("Não foi possível alterar o modo de tela cheia do mapa:", error);
      button.textContent = "INDISPONÍVEL";
    }
  }

  async #toggleFullscreen(button) {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
      else throw new Error("Tela cheia não é suportada neste navegador.");
      button.textContent = document.fullscreenElement ? "SAIR DA TELA CHEIA" : "ATIVAR ↗";
    } catch (error) {
      console.error("Não foi possível alterar o modo de tela cheia:", error);
      button.textContent = "INDISPONÍVEL";
    }
  }
}
