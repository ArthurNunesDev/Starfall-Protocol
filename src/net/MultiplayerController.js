import { OPERATORS } from "../data/operators.js";
import { MAPS, MAP_SIZES, resolveMap, resolveMapSize } from "../data/maps.js";
import { PeerLink } from "./PeerLink.js";
import { createRoomCode, normalizeRoomCode, RoomSignal, ROOM_CODE_LENGTH } from "./RoomSignal.js";

const PROTOCOL_VERSION = 1;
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
  #guestCharacterId = null;
  #hostLobby = null;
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
      operator: query("#mp-operator"),
      map: query("#mp-map"),
      size: query("#mp-size"),
      invite: query("#mp-invite"),
      roomCode: query("#mp-room-code"),
      roomInput: query("#mp-room-input"),
      hostManual: query("#mp-host-manual"),
      guestManual: query("#mp-guest-manual"),
      answerInput: query("#mp-answer-input"),
      inviteInput: query("#mp-invite-input"),
      answer: query("#mp-answer"),
      squad: query("#mp-squad"),
      status: query("#mp-status"),
      deathTitle: query("#death-title"),
      deathDescription: query(".death-description"),
    };
    this.#defaultDeathText = {
      title: this.#elements.deathTitle?.textContent ?? "",
      description: this.#elements.deathDescription?.textContent ?? "",
    };
    this.#fillSelect(this.#elements.map, MAPS.map((map) => [map.id, map.name]));
    this.#fillSelect(this.#elements.size, MAP_SIZES.map((size) => [size.id, `${size.name} · ${size.width} × ${size.height}`]));
    this.#elements.size.value = "medium";
    document.addEventListener("click", this.#handleClick);
    this.#elements.operator?.addEventListener("change", this.#handleSetupChange);
    this.#elements.map?.addEventListener("change", this.#handleSetupChange);
    this.#elements.size?.addEventListener("change", this.#handleSetupChange);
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
    this.#refreshOperators();
  }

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

  #handleSetupChange = () => {
    if (!this.#connected) return;
    if (this.#role === "guest") {
      this.#link.send({ t: "op", op: this.#elements.operator.value });
    } else {
      this.#sendLobby();
    }
    this.#renderSquad();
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
    if (this.#elements.roomCode) this.#elements.roomCode.textContent = code;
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
    if (this.#role === "guest") this.#link.send({ t: "hello", v: PROTOCOL_VERSION, op: this.#elements.operator.value });
    else this.#sendLobby();
    this.#renderSquad();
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
    } else if (message.t === "hello" || message.t === "op") {
      if (message.t === "hello" && message.v !== PROTOCOL_VERSION) {
        this.#setStatus("O aliado está usando outra versão do jogo.", true);
      }
      this.#guestCharacterId = OPERATORS.some((operator) => operator.id === message.op) ? message.op : OPERATORS[0].id;
      this.#renderSquad();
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
      this.#hostLobby = message;
      this.#renderSquad();
    } else if (message.t === "start") {
      this.#hostLobby = message;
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
    if (this.#role !== "host" || !this.#connected) return;
    const settings = {
      t: "start",
      hostOp: this.#elements.operator.value,
      guestOp: this.#guestCharacterId ?? OPERATORS[0].id,
      map: this.#elements.map.value,
      size: this.#elements.size.value,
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
      network: { send: (message) => this.#link?.send(message) },
    });
  }

  #sendLobby() {
    this.#link?.send({ t: "lobby", op: this.#elements.operator.value, map: this.#elements.map.value, size: this.#elements.size.value });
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
    this.#guestCharacterId = null;
    this.#hostLobby = null;
    this.#restoreDeathText();
    this.#reset({ keepStatus, keepInputs });
  }

  #reset({ keepStatus = false, keepInputs = false } = {}) {
    if (!keepInputs) {
      for (const field of [this.#elements.invite, this.#elements.answerInput, this.#elements.inviteInput, this.#elements.answer, this.#elements.roomInput]) {
        if (field) field.value = "";
      }
    }
    if (this.#elements.roomCode) this.#elements.roomCode.textContent = "·····";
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

  // No multijogador todos os operadores ficam liberados por padrão. A escolha
  // feita aqui não é salva no perfil, então a seleção e os desbloqueios do solo
  // continuam como estão.
  #refreshOperators() {
    const current = this.#elements.operator.value || this.#profile.getProfile().selectedCharacter;
    this.#fillSelect(this.#elements.operator, OPERATORS.map((operator) => [operator.id, `${operator.name} · ${operator.className}`]));
    this.#elements.operator.value = OPERATORS.some((operator) => operator.id === current) ? current : OPERATORS[0].id;
  }

  #renderSquad() {
    const nameOf = (id) => OPERATORS.find((operator) => operator.id === id)?.name ?? "—";
    const lobby = this.#role === "host"
      ? { op: this.#elements.operator.value, map: this.#elements.map.value, size: this.#elements.size.value }
      : this.#hostLobby;
    const guestOp = this.#role === "host" ? this.#guestCharacterId : this.#elements.operator.value;
    if (!this.#elements.squad) return;
    if (!lobby) {
      this.#elements.squad.textContent = "Recebendo dados da sala…";
      return;
    }
    const size = resolveMapSize(lobby.size);
    this.#elements.squad.textContent = `Anfitrião: ${nameOf(lobby.op)} · Convidado: ${guestOp ? nameOf(guestOp) : "aguardando…"} · `
      + `Mapa: ${resolveMap(lobby.map).name} (${size.name})`;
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

  #fillSelect(select, options) {
    if (!select) return;
    select.replaceChildren(...options.map(([value, label]) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      return option;
    }));
  }
}
