import { pauseMenu } from "../ui/PauseMenu.js";
import { MULTIPLAYER_ROSTER, findRosterEntry } from "../data/roster.js";
import { openOperatorDialog } from "../ui/OperatorSheet.js";
import { MAPS, MAP_SIZES, resolveMap, resolveMapSize } from "../data/maps.js";
import { PeerLink } from "./PeerLink.js";
import { createRoomCode, normalizeRoomCode, RoomSignal, ROOM_CODE_LENGTH } from "./RoomSignal.js";

const PROTOCOL_VERSION = 2;
const TOAST_DURATION = 4500;
const ROOM_SEARCH_TIMEOUT = 12000;
const CONNECT_TIMEOUT = 20000;
const OFFER_SETTLE_DELAY = 400;
const MIN_SIGNAL_LENGTH = 60;

// Coordena a sala online: lobby, troca de códigos, início, fim, reinício e saída.
// Mensagens do canal de controle (campo "t"):
//   hello/op (convidado → anfitrião), lobby/start/over (anfitrião → convidado),
//   in (entradas do convidado), restart e leave (qualquer lado).
export class MultiplayerController {
  #screens;
  #game;
  #guestGame;
  #profile;
  #link = null;
  #role = null;
  #connected = false;
  // Sala: personagem de cada jogador e zona escolhida pelo anfitrião.
  #myPick = null;
  #allyPick = null;
  #mapId = "containment";
  #sizeId = "medium";
  #inMatch = false;
  #elements;
  #defaultDeathText;
  #toastTimer = null;
  // Sala com código curto.
  #signal = null;
  #roomCode = null;
  #hostNonce = null;
  #answeredNonce = null;
  #searchTimer = null;
  #connectTimer = null;
  #offerTimer = null;

  constructor({ screenManager, game, guestGame, profile }) {
    this.#screens = screenManager;
    this.#game = game;
    this.#guestGame = guestGame;
    this.#profile = profile;
    const query = (selector) => document.querySelector(selector);
    this.#elements = {
      roster: query("#mp-roster"),
      maps: query("#mp-maps"),
      sizes: query("#mp-sizes"),
      waiting: query("#mp-waiting"),
      launch: query('[data-mp-action="launch"]'),
      invite: query("#mp-invite"),
      roomCode: query("#mp-room-code"),
      roomInput: query("#mp-room-input"),
      hostManual: query("#mp-host-manual"),
      guestManual: query("#mp-guest-manual"),
      answerInput: query("#mp-answer-input"),
      inviteInput: query("#mp-invite-input"),
      answer: query("#mp-answer"),

      status: query("#mp-status"),
      deathTitle: query("#death-title"),
      deathDescription: query(".death-description"),
    };
    this.#defaultDeathText = {
      title: this.#elements.deathTitle?.textContent ?? "",
      description: this.#elements.deathDescription?.textContent ?? "",
    };
    this.#buildRoom();
    this.#renderRoomCode("·····");
    document.addEventListener("click", this.#handleClick);
    // Colar um código já dispara a próxima etapa, sem precisar clicar.
    this.#elements.answerInput?.addEventListener("input", () => this.#autoRun(this.#elements.answerInput, () => this.#connectToGuest()));
    this.#elements.inviteInput?.addEventListener("input", () => this.#autoRun(this.#elements.inviteInput, () => this.#answerInvite()));
    this.#elements.roomInput?.addEventListener("input", this.#handleRoomInput);
    this.#elements.roomInput?.addEventListener("keydown", (event) => {
      if (event.key === "Enter") this.#run(() => this.#joinRoom(this.#elements.roomInput.value));
    });
    // Link colado numa aba que já estava aberta (só muda o "#", sem recarregar).
    window.addEventListener("hashchange", () => { if (!this.#inMatch) this.consumeInviteLink(); });
    const canShare = typeof navigator.share === "function";
    for (const button of document.querySelectorAll("[data-mp-share]")) button.hidden = !canShare;
  }

  // Abre direto a sala ou o convite de um link (#sala=K7Q2X ou #convite=SFP2…).
  consumeInviteLink() {
    const params = new URLSearchParams(location.hash.slice(1));
    const room = normalizeRoomCode(params.get("sala"));
    const invite = params.get("convite");
    if (room.length !== ROOM_CODE_LENGTH && !invite) return false;
    history.replaceState(null, "", location.pathname + location.search);
    this.open();
    this.#screens.show("multiplayer-screen");
    if (room.length === ROOM_CODE_LENGTH) this.#run(() => this.#joinRoom(room));
    else {
      this.#role = "guest";
      this.#applyRoleLayout();
      this.#showStep("join");
      if (this.#elements.guestManual) this.#elements.guestManual.open = true;
      this.#elements.inviteInput.value = invite;
      this.#run(() => this.#answerInvite());
    }
    return true;
  }

  // Há uma sala aberta (ou sendo procurada) ou uma partida online em andamento.
  get active() { return this.#link !== null || this.#signal !== null; }

  open() {
    if (!this.#link) this.#reset();
    this.#renderRoom();
  }

  // Pausa compartilhada: o anfitrião para a partida; o convidado pede ao anfitrião.
  setPaused(on) {
    if (!this.#inMatch || !this.#connected) return;
    if (this.#role === "host") this.#game.setPaused(on === true);
    else this.#link?.send({ t: "pause", on: on ? 1 : 0 });
  }

  get inMatch() { return this.#inMatch; }
  get scoreboard() { return this.#role === "host" ? this.#game.scoreboard : this.#guestGame.scoreboard; }
  get pauseSummary() { return this.#role === "host" ? this.#game.pauseSummary : this.#guestGame.pauseSummary; }

  requestRestart() {
    if (!this.#connected) return;
    if (this.#role === "host") this.#launch();
    else {
      this.#link.send({ t: "restart" });
      this.#setStatus("Pedido enviado. Aguardando o anfitrião reiniciar…");
    }
  }

  leave() {
    if (this.#link) this.#link.send({ t: "leave" });
    this.#teardown();
  }

  #handleClick = (event) => {
    const pick = event.target.closest("[data-mp-pick]");
    if (pick) { this.#pick(pick.dataset.mpPick); return; }
    const sheet = event.target.closest("[data-mp-sheet]");
    if (sheet) {
      const entry = findRosterEntry(sheet.dataset.mpSheet);
      if (entry) openOperatorDialog(entry.operator);
      return;
    }
    const mapButton = event.target.closest("[data-mp-map]");
    if (mapButton) { this.#chooseZone(mapButton.dataset.mpMap, this.#sizeId); return; }
    const sizeButton = event.target.closest("[data-mp-size]");
    if (sizeButton) { this.#chooseZone(this.#mapId, sizeButton.dataset.mpSize); return; }
    const button = event.target.closest("[data-mp-action]");
    if (!button) return;
    const action = button.dataset.mpAction;
    const actions = {
      host: () => this.#createRoom(),
      join: () => this.#showJoin(),
      "join-room": () => this.#joinRoom(this.#elements.roomInput.value),
      answer: () => this.#answerInvite(),
      connect: () => this.#connectToGuest(),
      "copy-invite": () => this.#copyText(this.#elements.invite.value, "Convite copiado."),
      "copy-invite-link": () => this.#copyText(this.#inviteLink(), "Link do convite copiado."),
      "copy-room-link": () => this.#copyText(this.#roomLink(), "Link da sala copiado."),
      "copy-answer": () => this.#copyText(this.#elements.answer.value, "Resposta copiada."),
      "share-room": () => this.#share({ title: "Starfall Protocol", text: `Entre na minha sala do Starfall Protocol: ${this.#roomCode}`, url: this.#roomLink() }),
      "share-answer": () => this.#share({ title: "Starfall Protocol", text: this.#elements.answer.value }),
      launch: () => this.#launch(),
      leave: () => {
        this.leave();
        this.#screens.show("main-menu");
      },
    };
    if (actions[action]) this.#run(actions[action]);
  };

  async #run(task) {
    try {
      await task();
    } catch (error) {
      console.error("Falha no multijogador:", error);
      this.#setStatus(error?.message || "Não foi possível concluir a conexão.", true);
    }
  }

  #autoRun(field, task) {
    const value = field.value.trim();
    if (value.startsWith("SFP") && value.length >= MIN_SIGNAL_LENGTH) this.#run(task);
  }

  #handleRoomInput = () => {
    const field = this.#elements.roomInput;
    const code = normalizeRoomCode(field.value);
    if (field.value !== code) field.value = code;
    if (code.length === ROOM_CODE_LENGTH && this.#roomCode !== code) this.#run(() => this.#joinRoom(code));
  };

  async #createRoom() {
    this.#teardown();
    this.#role = "host";
    const link = this.#createLink();
    this.#link = link;
    this.#applyRoleLayout();
    this.#showStep("host");
    const code = createRoomCode();
    this.#roomCode = code;
    this.#renderRoomCode(code);
    this.#setStatus("Preparando a sala…");
    const invite = await link.createInvite();
    if (this.#link !== link) return;
    this.#elements.invite.value = invite;
    this.#hostNonce = createRoomCode() + createRoomCode();
    const signal = new RoomSignal(code);
    this.#signal = signal;
    signal.listen((payload) => this.#handleHostSignal(payload), {
      since: String(Math.floor(Date.now() / 1000) - 5),
      onError: () => this.#signalUnavailable(),
    });
    try {
      await signal.publish({ r: "h", n: this.#hostNonce, s: invite });
      if (!this.#connected) this.#setStatus("Sala aberta. Aguardando o aliado entrar…");
    } catch (error) {
      this.#signalUnavailable();
    }
  }

  async #handleHostSignal(payload) {
    if (this.#role !== "host" || this.#connected || payload?.r !== "g" || payload.n !== this.#hostNonce || typeof payload.s !== "string") return;
    try {
      await this.#link?.acceptAnswer(payload.s);
      this.#setStatus("Aliado encontrado. Conectando…");
      this.#startConnectTimer();
    } catch (error) {
      // Resposta repetida ou já usada pela conexão manual.
    }
  }

  #showJoin() {
    this.#teardown();
    this.#role = "guest";
    this.#applyRoleLayout();
    this.#showStep("join");
    this.#elements.roomInput?.focus();
  }

  async #joinRoom(rawCode) {
    const code = normalizeRoomCode(rawCode);
    if (code.length !== ROOM_CODE_LENGTH) throw new Error(`O código da sala tem ${ROOM_CODE_LENGTH} caracteres.`);
    this.#teardown({ keepInputs: true });
    this.#role = "guest";
    this.#roomCode = code;
    this.#applyRoleLayout();
    this.#showStep("join");
    this.#elements.roomInput.value = code;
    this.#setStatus("Procurando a sala…");
    const signal = new RoomSignal(code);
    this.#signal = signal;
    signal.listen((payload) => {
      if (payload?.r !== "h" || typeof payload.s !== "string" || typeof payload.n !== "string") return;
      // O histórico pode trazer convites antigos com o mesmo código; vale o mais recente.
      clearTimeout(this.#offerTimer);
      this.#offerTimer = setTimeout(() => this.#run(() => this.#answerRoomOffer(signal, payload)), OFFER_SETTLE_DELAY);
    }, { since: "15m", onError: () => this.#signalUnavailable() });
    this.#searchTimer = setTimeout(() => {
      if (!this.#answeredNonce && this.#signal === signal) {
        this.#setStatus("Sala não encontrada. Confira o código com o anfitrião ou peça que ele crie a sala de novo.", true);
      }
    }, ROOM_SEARCH_TIMEOUT);
  }

  async #answerRoomOffer(signal, payload) {
    if (this.#signal !== signal || this.#connected || this.#answeredNonce === payload.n) return;
    this.#answeredNonce = payload.n;
    this.#link?.close();
    const link = this.#createLink();
    this.#link = link;
    this.#setStatus("Sala encontrada. Conectando…");
    const answer = await link.acceptInvite(payload.s);
    if (this.#link !== link) return;
    this.#elements.answer.value = answer;
    await signal.publish({ r: "g", n: payload.n, s: answer });
    this.#startConnectTimer();
  }

  async #answerInvite() {
    const code = this.#elements.inviteInput.value.trim();
    if (!code) throw new Error("Cole o convite do anfitrião antes de continuar.");
    this.#teardown({ keepInputs: true });
    this.#role = "guest";
    const link = this.#createLink();
    this.#link = link;
    this.#applyRoleLayout();
    this.#showStep("join");
    if (this.#elements.guestManual) this.#elements.guestManual.open = true;
    this.#setStatus("Gerando resposta…");
    const answer = await link.acceptInvite(code);
    if (this.#link !== link) return;
    this.#elements.answer.value = answer;
    this.#setStatus("Resposta pronta. Envie ao anfitrião e aguarde a conexão.");
  }

  async #connectToGuest() {
    const code = this.#elements.answerInput.value.trim();
    if (!code) throw new Error("Cole a resposta do convidado antes de conectar.");
    if (!this.#link || this.#role !== "host") throw new Error("Crie a sala antes de colar a resposta.");
    await this.#link.acceptAnswer(code);
    this.#setStatus("Conectando…");
    this.#startConnectTimer();
  }

  #startConnectTimer() {
    clearTimeout(this.#connectTimer);
    this.#connectTimer = setTimeout(() => {
      if (!this.#connected) {
        this.#setStatus("Não foi possível conectar diretamente. A rede de um de vocês pode estar bloqueando conexões entre jogadores; tentem outra rede (por exemplo, o roteador do celular).", true);
      }
    }, CONNECT_TIMEOUT);
  }

  #signalUnavailable() {
    if (this.#connected) return;
    this.#setStatus("O servidor de salas não respondeu. Use a conexão sem servidor logo abaixo.", true);
    const manual = this.#role === "host" ? this.#elements.hostManual : this.#elements.guestManual;
    if (manual) manual.open = true;
  }

  #roomLink() {
    return `${location.origin}${location.pathname}${location.search}#sala=${this.#roomCode ?? ""}`;
  }

  #inviteLink() {
    return `${location.origin}${location.pathname}${location.search}#convite=${this.#elements.invite.value}`;
  }

  #createLink() {
    return new PeerLink({
      onOpen: this.#handleOpen,
      onClose: this.#handleClose,
      onMessage: this.#handleMessage,
    });
  }

  #handleOpen = () => {
    this.#connected = true;
    this.#closeSignal();
    this.#showStep("ready");
    this.#setStatus("Conexão estabelecida.");
    if (this.#role === "guest") this.#link.send({ t: "hello", v: PROTOCOL_VERSION, op: this.#myPick });
    else this.#sendLobby();
    this.#renderRoom();
  };

  #handleClose = () => {
    const wasInMatch = this.#inMatch;
    const role = this.#role;
    this.#teardown({ keepStatus: true });
    const message = role === "host" ? "O aliado se desconectou." : "A conexão com o anfitrião foi perdida.";
    if (role === "host" && wasInMatch && this.#game.isRunning) {
      this.#toast(message + " A missão continua só com você.");
      return;
    }
    if (wasInMatch || role === "guest") this.#screens.show("multiplayer-screen");
    this.#setStatus(message, true);
  };

  #handleMessage = (message) => {
    if (this.#role === "host") this.#handleHostMessage(message);
    else this.#handleGuestMessage(message);
  };

  #handleHostMessage(message) {
    if (message.t === "in") {
      if (this.#inMatch) this.#game.receiveRemoteInput(message);
    } else if (message.t === "aug") {
      if (this.#inMatch) this.#game.receiveAugmentChoice(message);
    } else if (message.t === "hello" || message.t === "op") {
      if (message.t === "hello" && message.v !== PROTOCOL_VERSION) {
        this.#setStatus("O aliado está usando outra versão do jogo.", true);
      }
      this.#allyPick = findRosterEntry(message.op) ? message.op : null;
      this.#renderRoom();
    } else if (message.t === "pause") {
      if (!this.#inMatch) return;
      const on = message.on === 1;
      this.#game.setPaused(on);
      if (on) pauseMenu.open({ stats: this.#game.pauseSummary, online: true, note: "O aliado pausou a partida. Qualquer um dos dois pode continuar." });
      else pauseMenu.close();
    } else if (message.t === "restart") {
      this.#launch();
    } else if (message.t === "leave") {
      this.#handleClose();
    }
  }

  #handleGuestMessage(message) {
    if (message.t === "s") {
      if (this.#inMatch) this.#guestGame.receiveSnapshot(message);
    } else if (message.t === "lobby") {
      this.#allyPick = findRosterEntry(message.op) ? message.op : null;
      if (MAPS.some((map) => map.id === message.map)) this.#mapId = message.map;
      if (MAP_SIZES.some((size) => size.id === message.size)) this.#sizeId = message.size;
      this.#renderRoom();
    } else if (message.t === "start") {
      this.#startGuestMatch(message);
    } else if (message.t === "over") {
      this.#guestGame.stop();
      this.#inMatch = false;
      this.#showSquadDeath(message);
      this.#screens.show("death-screen");
    } else if (message.t === "leave") {
      this.#handleClose();
    }
  }

  #launch() {
    if (this.#role !== "host" || !this.#connected || !this.#myPick || !this.#allyPick) return;
    const settings = {
      t: "start",
      hostOp: this.#myPick,
      guestOp: this.#allyPick,
      map: this.#mapId,
      size: this.#sizeId,
    };
    this.#link.send(settings);
    this.#inMatch = true;
    this.#restoreDeathText();
    this.#screens.show("game-screen");
    this.#game.startHost({
      characterId: settings.hostOp,
      mapId: settings.map,
      mapSizeId: settings.size,
      guestCharacterId: settings.guestOp,
      network: {
        sendState: (snapshot) => this.#link?.sendState(snapshot),
        onGameOver: (summary) => {
          this.#inMatch = false;
          this.#link?.send({ t: "over", ...summary });
          this.#showSquadDeath(summary);
        },
      },
    });
  }

  #startGuestMatch(settings) {
    this.#inMatch = true;
    this.#restoreDeathText();
    this.#screens.show("game-screen");
    this.#guestGame.start({
      mapId: settings.map,
      mapSizeId: settings.size,
      hostCharacterId: settings.hostOp,
      guestCharacterId: settings.guestOp,
      network: {
        send: (message) => this.#link?.send(message),
        // O anfitrião (ou este convidado) pausou/retomou pelo menu.
        onPauseChange: (paused) => {
          if (!paused) { pauseMenu.close(); return; }
          if (!pauseMenu.isOpen) pauseMenu.open({ stats: this.#guestGame.pauseSummary, online: true, note: "O aliado pausou a partida. Qualquer um dos dois pode continuar." });
        },
      },
    });
  }

  #sendLobby() {
    this.#link?.send({ t: "lobby", op: this.#myPick, map: this.#mapId, size: this.#sizeId });
  }

  #closeSignal() {
    this.#signal?.close();
    this.#signal = null;
    clearTimeout(this.#searchTimer);
    clearTimeout(this.#connectTimer);
    clearTimeout(this.#offerTimer);
  }

  #teardown({ keepStatus = false, keepInputs = false } = {}) {
    this.#closeSignal();
    this.#roomCode = null;
    this.#hostNonce = null;
    this.#answeredNonce = null;
    const link = this.#link;
    this.#link = null;
    link?.close();
    if (this.#inMatch) {
      if (this.#role === "host") this.#game.dropRemote();
      else this.#guestGame.endSession();
    }
    this.#inMatch = false;
    this.#connected = false;
    this.#role = null;
    this.#myPick = null;
    this.#allyPick = null;
    this.#restoreDeathText();
    this.#reset({ keepStatus, keepInputs });
  }

  #reset({ keepStatus = false, keepInputs = false } = {}) {
    if (!keepInputs) {
      for (const field of [this.#elements.invite, this.#elements.answerInput, this.#elements.inviteInput, this.#elements.answer, this.#elements.roomInput]) {
        if (field) field.value = "";
      }
    }
    this.#renderRoomCode("·····");
    for (const manual of [this.#elements.hostManual, this.#elements.guestManual]) if (manual) manual.open = false;
    if (!keepStatus) this.#setStatus("");
    this.#applyRoleLayout();
    this.#showStep("choose");
  }

  #applyRoleLayout() {
    const isGuest = this.#role === "guest";
    for (const element of document.querySelectorAll("[data-mp-host-field]")) element.hidden = isGuest;
    for (const element of document.querySelectorAll("[data-mp-host-only]")) element.hidden = isGuest;
    for (const element of document.querySelectorAll("[data-mp-guest-only]")) element.hidden = !isGuest;
  }

  #showStep(step) {
    for (const element of document.querySelectorAll("[data-mp-step]")) element.hidden = element.dataset.mpStep !== step;
  }

  // ---------- Sala: personagens e zona de operação ----------

  #buildRoom() {
    const { roster, maps, sizes } = this.#elements;
    if (roster) {
      roster.replaceChildren(...MULTIPLAYER_ROSTER.map((entry) => {
        const card = document.createElement("article");
        card.className = `mp-card mp-card--${entry.id}` + (entry.exclusive ? " mp-card--exclusive" : "");
        card.dataset.mpCard = entry.id;
        card.innerHTML = `
          <span class="mp-card__badges"><i class="mp-badge mp-badge--you">Você</i><i class="mp-badge mp-badge--ally">Aliado</i></span>
          <span class="mp-card__stage" aria-hidden="true"><span class="mp-card__sprite op-sprite op-sprite--${entry.id}"></span></span>
          <strong></strong><small></small>
          <span class="mp-card__actions">
            <button class="mp-small mp-card__pick" type="button" data-mp-pick="${entry.id}">Escolher</button>
            <button class="flow-link" type="button" data-mp-sheet="${entry.id}">Ver ficha</button>
          </span>`;
        card.querySelector("strong").textContent = entry.operator.name;
        card.querySelector("small").textContent = entry.exclusive ? "Exclusivo do online" : entry.operator.className;
        return card;
      }));
    }
    const visual = { station: "station", lunar: "lunar", forest: "forest", magma: "magma", cryo: "cryo", wreck: "wreck" };
    if (maps) {
      maps.replaceChildren(...MAPS.map((map) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "map-card mp-map";
        button.dataset.mpMap = map.id;
        button.innerHTML = `<span class="map-card__visual map-card__visual--${visual[map.theme] ?? "station"}" aria-hidden="true"></span><span class="map-card__text"><strong></strong><small></small></span>`;
        button.querySelector("strong").textContent = map.name;
        button.querySelector("small").textContent = map.subtitle;
        return button;
      }));
    }
    if (sizes) {
      sizes.replaceChildren(...MAP_SIZES.map((size) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "map-size-card mp-size";
        button.dataset.mpSize = size.id;
        button.innerHTML = '<strong></strong><span class="map-size-card__dimensions"></span><span class="map-size-card__multiplier"></span>';
        button.querySelector("strong").textContent = size.name;
        button.querySelector(".map-size-card__dimensions").textContent = `${size.width} × ${size.height}`;
        button.querySelector(".map-size-card__multiplier").textContent = `Experiência e chefes ${String(size.multiplier).replace(".", ",")}×`;
        return button;
      }));
    }
  }

  // Mostra o código da sala letra por letra (cada uma num "bloco").
  #renderRoomCode(code) {
    const target = this.#elements.roomCode;
    if (!target) return;
    target.setAttribute("aria-label", code && !code.includes("·") ? `Código da sala: ${code.split("").join(" ")}` : "Gerando código");
    target.replaceChildren(...[...(code || "·····")].map((char) => {
      const tile = document.createElement("span");
      tile.className = "mp-code__char";
      tile.textContent = char;
      return tile;
    }));
  }

  #pick(id) {
    if (!findRosterEntry(id)) return;
    this.#myPick = id;
    if (this.#connected) {
      if (this.#role === "guest") this.#link.send({ t: "op", op: id });
      else this.#sendLobby();
    }
    this.#renderRoom();
  }

  #chooseZone(mapId, sizeId) {
    if (this.#role !== "host") return;
    this.#mapId = mapId;
    this.#sizeId = sizeId;
    this.#sendLobby();
    this.#renderRoom();
  }

  #renderRoom() {
    const hostPick = this.#role === "guest" ? this.#allyPick : this.#myPick;
    const guestPick = this.#role === "guest" ? this.#myPick : this.#allyPick;
    for (const [slotName, pick] of [["host", hostPick], ["guest", guestPick]]) {
      const slot = document.querySelector(`[data-mp-slot="${slotName}"]`);
      if (!slot) continue;
      const entry = findRosterEntry(pick);
      const sprite = slot.querySelector(".mp-slot__sprite");
      sprite.className = "mp-slot__sprite op-sprite op-sprite--bust" + (entry ? ` op-sprite--${entry.id}` : "");
      sprite.classList.toggle("is-empty", !entry);
      slot.className = "mp-slot" + (entry ? ` mp-slot--${entry.id}` : "");
      slot.querySelector("[data-mp-slot-name]").textContent = entry ? entry.operator.name : "Escolhendo…";
      slot.querySelector("[data-mp-slot-class]").textContent = entry ? entry.operator.className : "";
      slot.classList.toggle("is-you", (slotName === "host") === (this.#role !== "guest"));
    }
    for (const card of document.querySelectorAll("[data-mp-card]")) {
      const id = card.dataset.mpCard;
      card.classList.toggle("is-mine", id === this.#myPick);
      card.classList.toggle("is-ally", id === this.#allyPick);
      const button = card.querySelector("[data-mp-pick]");
      if (button) button.textContent = id === this.#myPick ? "Escolhido" : "Escolher";
    }
    const isHost = this.#role !== "guest";
    for (const button of document.querySelectorAll("[data-mp-map]")) {
      button.classList.toggle("is-selected", button.dataset.mpMap === this.#mapId);
      button.disabled = !isHost;
    }
    for (const button of document.querySelectorAll("[data-mp-size]")) {
      button.classList.toggle("is-selected", button.dataset.mpSize === this.#sizeId);
      button.disabled = !isHost;
    }
    if (this.#elements.launch) this.#elements.launch.disabled = !(this.#connected && this.#myPick && this.#allyPick);
    if (this.#elements.waiting) {
      this.#elements.waiting.textContent = !this.#myPick ? "Escolha seu personagem para continuar."
        : !this.#allyPick ? "Aguardando o aliado escolher o personagem…"
          : isHost ? "Esquadrão pronto. Inicie a missão quando quiser." : "Esquadrão pronto. Aguardando o anfitrião iniciar a missão…";
    }
  }

  #showSquadDeath(summary) {
    if (this.#elements.deathTitle) this.#elements.deathTitle.textContent = "ESQUADRÃO ELIMINADO";
    if (this.#elements.deathDescription) {
      const wave = Number(summary?.wave) || 1;
      const kills = Number(summary?.kills) || 0;
      this.#elements.deathDescription.textContent = `Os dois operadores caíram na wave ${wave}, com ${kills} eliminações. Qualquer um pode recomeçar a operação.`;
    }
  }

  #restoreDeathText() {
    if (this.#elements.deathTitle) this.#elements.deathTitle.textContent = this.#defaultDeathText.title;
    if (this.#elements.deathDescription) this.#elements.deathDescription.textContent = this.#defaultDeathText.description;
  }

  async #copyText(text, message) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      this.#setStatus(message);
    } catch (error) {
      window.prompt("Copie o texto abaixo:", text);
    }
  }

  async #share(data) {
    try {
      await navigator.share(data);
    } catch (error) {
      if (error?.name !== "AbortError") await this.#copyText(data.url ?? data.text, "Copiado para a área de transferência.");
    }
  }

  #setStatus(text, isError = false) {
    if (!this.#elements.status) return;
    this.#elements.status.textContent = text;
    this.#elements.status.classList.toggle("is-error", isError);
  }

  #toast(text) {
    let toast = document.querySelector(".multiplayer-toast");
    if (!toast) {
      toast = document.createElement("p");
      toast.className = "multiplayer-toast";
      toast.setAttribute("role", "status");
      document.body.append(toast);
    }
    toast.textContent = text;
    toast.hidden = false;
    clearTimeout(this.#toastTimer);
    this.#toastTimer = setTimeout(() => { toast.hidden = true; }, TOAST_DURATION);
  }

}
