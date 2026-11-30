import { pauseMenu } from "../ui/PauseMenu.js";
import { MULTIPLAYER_ROSTER, findRosterEntry } from "../data/roster.js";
import { openOperatorDialog, renderLoadoutPicker } from "../ui/OperatorSheet.js";
import { decodeLoadout, encodeLoadout } from "../data/loadouts.js";
import { MAPS, MAP_SIZES, resolveMap, resolveMapSize } from "../data/maps.js";
import { PeerLink } from "./PeerLink.js";
import { createRoomCode, normalizeRoomCode, RoomSignal, ROOM_CODE_LENGTH } from "./RoomSignal.js";
import { MAX_GUESTS, MAX_PLAYERS, playerName } from "../data/squad.js";

const PROTOCOL_VERSION = 5;
const TOAST_DURATION = 4500;
const ROOM_SEARCH_TIMEOUT = 12000;
const CONNECT_TIMEOUT = 20000;
const OFFER_SETTLE_DELAY = 400;
const MIN_SIGNAL_LENGTH = 60;

// Coordena a sala online: lobby, troca de códigos, início, fim, reinício e saída.
// Até 5 jogadores: o anfitrião tem uma conexão com cada convidado (até 4) e
// sempre deixa um convite aberto para o próximo, até a sala encher ou a missão começar.
// Mensagens do canal de controle (campo "t"):
//   hello/op (convidado → anfitrião), lobby/start/over (anfitrião → convidados),
//   in e aug (entradas e escolhas do convidado), pause, restart e leave (qualquer lado).
export class MultiplayerController {
  #screens;
  #game;
  #guestGame;
  #profile;
  #role = null;
  // Convidado: a conexão com o anfitrião, a vaga recebida e a lista da sala.
  #link = null;
  #connected = false;
  #you = null;
  #lobby = [];
  // Anfitrião: convidados conectados (vaga → { index, link, pick }) e o convite aberto.
  #peers = new Map();
  #seat = null;
  #seatTimer = null;
  #fullPublished = false;
  // Sala: personagem deste jogador e zona escolhida pelo anfitrião.
  #myPick = null;
  #mapId = "containment";
  #sizeId = "medium";
  #inMatch = false;
  #elements;
  #defaultDeathText;
  #toastTimer = null;
  // Sala com código curto.
  #signal = null;
  #roomCode = null;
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
      slots: query("#mp-slots"),
      roster: query("#mp-roster"),
      loadout: query("#mp-loadout"),
      maps: query("#mp-maps"),
      sizes: query("#mp-sizes"),
      waiting: query("#mp-waiting"),
      launch: query('[data-mp-action="launch"]'),
      invite: query("#mp-invite"),
      roomCode: query("#mp-room-code"),
      roomCodeMini: query("#mp-room-code-mini"),
      seats: query("#mp-seats"),
      inviteBar: query("#mp-invite-bar"),
      hostStep: query('[data-mp-step="host"]'),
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
    // Fechou a aba: avisa os outros na hora (sem esperar a conexão cair sozinha).
    window.addEventListener("pagehide", () => {
      if (this.#role === "host") this.#broadcast({ t: "leave" });
      else if (this.#connected) this.#link?.send({ t: "leave" });
    });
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
  get active() { return this.#role !== null; }

  open() {
    if (!this.#role) this.#reset();
    this.#renderRoom();
  }

  // Pausa compartilhada: o anfitrião para a partida; o convidado pede ao anfitrião.
  setPaused(on) {
    if (!this.#inMatch) return;
    if (this.#role === "host") this.#game.setPaused(on === true);
    else if (this.#connected) this.#link?.send({ t: "pause", on: on ? 1 : 0 });
  }

  get inMatch() { return this.#inMatch; }
  get scoreboard() { return this.#role === "host" ? this.#game.scoreboard : this.#guestGame.scoreboard; }
  get pauseSummary() { return this.#role === "host" ? this.#game.pauseSummary : this.#guestGame.pauseSummary; }

  requestRestart() {
    if (this.#role === "host") this.#launch({ restart: true });
    else if (this.#connected) {
      this.#link.send({ t: "restart" });
      this.#setStatus("Pedido enviado. Aguardando o anfitrião reiniciar…");
    }
  }

  leave() {
    if (this.#role === "host") this.#broadcast({ t: "leave" });
    else this.#link?.send({ t: "leave" });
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

  // ---------- Anfitrião ----------

  async #createRoom() {
    this.#teardown();
    this.#role = "host";
    this.#applyRoleLayout();
    this.#showStep("host");
    const code = createRoomCode();
    this.#roomCode = code;
    this.#renderRoomCode(code);
    this.#setStatus("Preparando a sala…");
    const signal = new RoomSignal(code);
    this.#signal = signal;
    signal.listen((payload) => this.#handleHostSignal(payload), {
      since: String(Math.floor(Date.now() / 1000) - 5),
      onError: () => this.#signalUnavailable(),
    });
    await this.#openSeat();
    if (this.#role === "host" && !this.#peers.size) this.#setStatus("Sala aberta. Aguardando os aliados entrarem…");
    this.#renderRoom();
  }

  // Deixa um convite aberto para o próximo convidado (um de cada vez). Com a
  // sala cheia ou a missão em andamento, avisa quem tentar entrar.
  async #openSeat() {
    if (this.#role !== "host" || this.#seat) return;
    if (this.#inMatch || this.#peers.size >= MAX_GUESTS) {
      if (!this.#fullPublished) {
        this.#fullPublished = true;
        this.#signal?.publish({ r: "f", m: this.#inMatch ? 1 : 0 }).catch(() => {});
      }
      return;
    }
    this.#fullPublished = false;
    const peer = { index: null, link: null, pick: null };
    peer.link = new PeerLink({
      onOpen: () => this.#handlePeerOpen(peer),
      onClose: () => this.#handlePeerClose(peer),
      onMessage: (message) => this.#handleHostMessage(peer, message),
    });
    const seat = { peer, nonce: createRoomCode() + createRoomCode(), answered: false };
    this.#seat = seat;
    const invite = await peer.link.createInvite();
    if (this.#seat !== seat) { peer.link.close(); return; }
    this.#elements.invite.value = invite;
    try {
      await this.#signal?.publish({ r: "h", n: seat.nonce, s: invite });
    } catch (error) {
      this.#signalUnavailable();
    }
  }

  #closeSeat() {
    clearTimeout(this.#seatTimer);
    const seat = this.#seat;
    this.#seat = null;
    seat?.peer.link.close();
    if (this.#elements.invite) this.#elements.invite.value = "";
  }

  async #handleHostSignal(payload) {
    const seat = this.#seat;
    if (this.#role !== "host" || !seat || seat.answered || payload?.r !== "g" || payload.n !== seat.nonce || typeof payload.s !== "string") return;
    try {
      seat.answered = true;
      await seat.peer.link.acceptAnswer(payload.s);
      this.#setStatus("Jogador encontrado. Conectando…");
      this.#startSeatTimer(seat);
    } catch (error) {
      // Resposta repetida ou já usada pela conexão manual.
    }
  }

  // Conexão manual (sem o servidor de salas): resposta colada pelo anfitrião.
  async #connectToGuest() {
    const code = this.#elements.answerInput.value.trim();
    if (!code) throw new Error("Cole a resposta do convidado antes de conectar.");
    const seat = this.#seat;
    if (this.#role !== "host" || !seat) throw new Error("Crie a sala antes de colar a resposta.");
    seat.answered = true;
    await seat.peer.link.acceptAnswer(code);
    this.#elements.answerInput.value = "";
    this.#setStatus("Conectando…");
    this.#startSeatTimer(seat);
  }

  // Resposta aceita, mas a conexão não abriu: descarta e abre outro convite.
  #startSeatTimer(seat) {
    clearTimeout(this.#seatTimer);
    this.#seatTimer = setTimeout(() => {
      if (this.#seat !== seat) return;
      this.#setStatus("Um jogador não conseguiu conectar. A rede dele pode estar bloqueando conexões entre jogadores; ele pode tentar de novo ou usar outra rede.", true);
      this.#closeSeat();
      this.#openSeat();
    }, CONNECT_TIMEOUT);
  }

  #freeIndex() {
    for (let index = 1; index <= MAX_GUESTS; index += 1) if (!this.#peers.has(index)) return index;
    return null;
  }

  #handlePeerOpen(peer) {
    if (this.#role !== "host") { peer.link.close(); return; }
    if (this.#seat?.peer === peer) { clearTimeout(this.#seatTimer); this.#seat = null; }
    const index = this.#inMatch ? null : this.#freeIndex();
    if (index === null) {
      peer.link.send({ t: "leave", full: 1 });
      peer.link.close();
      this.#openSeat();
      return;
    }
    peer.index = index;
    this.#peers.set(index, peer);
    this.#showStep("ready");
    this.#setStatus(`${playerName(index)} entrou na sala.`);
    this.#sendLobby();
    this.#renderRoom();
    this.#openSeat();
  }

  #handlePeerClose(peer) {
    if (this.#role !== "host") return;
    if (peer.index === null) {
      // Convite que não chegou a conectar.
      if (this.#seat?.peer === peer) { this.#seat = null; clearTimeout(this.#seatTimer); this.#openSeat(); }
      return;
    }
    if (this.#peers.get(peer.index) !== peer) return;
    this.#peers.delete(peer.index);
    peer.link.close();
    const name = playerName(peer.index);
    if (this.#inMatch) {
      this.#game.dropRemote(peer.index);
      if (this.#game.isRunning) this.#toast(`${name} saiu. A missão continua com quem ficou.`);
    } else {
      this.#setStatus(`${name} saiu da sala.`);
      this.#sendLobby();
      this.#renderRoom();
      this.#openSeat();
    }
  }

  #handleHostMessage(peer, message) {
    if (message.t === "hello" || message.t === "op") {
      if (message.t === "hello" && message.v !== PROTOCOL_VERSION) {
        this.#setStatus(`${peer.index !== null ? playerName(peer.index) : "Um jogador"} está usando outra versão do jogo. Peça para ele recarregar a página.`, true);
      }
      peer.pick = findRosterEntry(message.op) ? message.op : null;
      // Habilidades escolhidas pelo convidado (código de cinco dígitos).
      peer.loadout = peer.pick ? decodeLoadout(peer.pick, message.lo) : null;
      this.#sendLobby();
      this.#renderRoom();
      return;
    }
    if (peer.index === null) return;
    if (message.t === "in") {
      if (this.#inMatch) this.#game.receiveRemoteInput(peer.index, message);
    } else if (message.t === "aug") {
      if (this.#inMatch) this.#game.receiveAugmentChoice(peer.index, message);
    } else if (message.t === "pause") {
      if (!this.#inMatch) return;
      const on = message.on === 1;
      this.#game.setPaused(on);
      if (on) pauseMenu.open({ stats: this.#game.pauseSummary, online: true, note: `${playerName(peer.index)} pausou a partida. Qualquer jogador pode continuar.` });
      else pauseMenu.close();
    } else if (message.t === "restart") {
      this.#launch({ restart: true });
    } else if (message.t === "leave") {
      this.#handlePeerClose(peer);
    }
  }

  #broadcast(message) {
    for (const peer of this.#peers.values()) peer.link.send(message);
  }

  // Lista da sala: vaga e personagem de cada jogador (o anfitrião é a vaga 0).
  #roomPlayers() {
    const players = [{ i: 0, op: this.#myPick }];
    for (const index of [...this.#peers.keys()].sort((a, b) => a - b)) players.push({ i: index, op: this.#peers.get(index).pick });
    return players;
  }

  #sendLobby() {
    if (this.#role !== "host") return;
    const players = this.#roomPlayers();
    for (const peer of this.#peers.values()) peer.link.send({ t: "lobby", you: peer.index, players, map: this.#mapId, size: this.#sizeId });
  }

  get #squadReady() {
    return this.#role === "host" && this.#peers.size > 0 && Boolean(this.#myPick) && [...this.#peers.values()].every((peer) => peer.pick);
  }

  // Recomeçar (tela de derrota) não espera ninguém: quem entrou na sala nesse meio
  // tempo e ainda não escolheu vai com o primeiro operador, e sem aliados a missão
  // recomeça só com o anfitrião.
  #launch({ restart = false } = {}) {
    if (this.#role !== "host" || !this.#myPick) return;
    if (!restart && !this.#squadReady) return;
    // Missão começando: ninguém mais entra até ela acabar.
    this.#closeSeat();
    this.#inMatch = true;
    this.#openSeat();
    for (const peer of this.#peers.values()) {
      peer.pick ??= MULTIPLAYER_ROSTER[0].id;
      peer.link.send({ t: "start", you: peer.index, players: this.#roomPlayers(), map: this.#mapId, size: this.#sizeId });
    }
    this.#restoreDeathText();
    this.#screens.show("game-screen");
    this.#game.startHost({
      characterId: this.#myPick,
      mapId: this.#mapId,
      mapSizeId: this.#sizeId,
      loadout: this.#profile?.loadoutFor(this.#myPick) ?? null,
      guests: [...this.#peers.values()].map((peer) => ({ index: peer.index, characterId: peer.pick, loadout: peer.loadout ?? null })),
      network: {
        sendState: (index, snapshot) => this.#peers.get(index)?.link.sendState(snapshot),
        onGameOver: (summary) => {
          this.#inMatch = false;
          this.#broadcast({ t: "over", ...summary });
          this.#showSquadDeath(summary);
          // Entre uma missão e outra, a sala volta a aceitar jogadores.
          this.#fullPublished = false;
          this.#openSeat();
        },
      },
    });
  }

  // ---------- Convidado ----------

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
      if (payload?.r === "f") {
        // Sala cheia ou missão em andamento: espera abrir uma vaga.
        clearTimeout(this.#offerTimer);
        clearTimeout(this.#searchTimer);
        if (!this.#connected) this.#setStatus(payload.m === 1
          ? "A missão dessa sala já começou. Você entra quando ela acabar (deixe esta tela aberta)."
          : `A sala está cheia (${MAX_PLAYERS} jogadores). Você entra se alguém sair (deixe esta tela aberta).`, true);
        return;
      }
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

  // Responde ao convite aberto. Se outro jogador pegar esse convite primeiro, o
  // anfitrião publica um novo e este convidado responde de novo.
  async #answerRoomOffer(signal, payload) {
    if (this.#signal !== signal || this.#connected || this.#answeredNonce === payload.n) return;
    this.#answeredNonce = payload.n;
    this.#link?.close();
    const link = this.#createGuestLink();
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
    const link = this.#createGuestLink();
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

  #startConnectTimer() {
    clearTimeout(this.#connectTimer);
    this.#connectTimer = setTimeout(() => {
      if (!this.#connected) {
        this.#setStatus("Não foi possível conectar diretamente. A rede de um de vocês pode estar bloqueando conexões entre jogadores; tentem outra rede (por exemplo, o roteador do celular).", true);
      }
    }, CONNECT_TIMEOUT);
  }

  #createGuestLink() {
    const link = new PeerLink({
      onOpen: () => this.#handleGuestOpen(link),
      onClose: () => this.#handleGuestClose(link),
      onMessage: (message) => { if (this.#link === link) this.#handleGuestMessage(message); },
    });
    return link;
  }

  #handleGuestOpen(link) {
    if (this.#link !== link) { link.close(); return; }
    this.#connected = true;
    this.#closeSignal();
    this.#showStep("ready");
    this.#setStatus("Conexão estabelecida.");
    link.send({ t: "hello", v: PROTOCOL_VERSION, op: this.#myPick, lo: this.#myLoadoutCode });
    this.#renderRoom();
  }

  #handleGuestClose(link, { full = false } = {}) {
    if (this.#link !== link) return;
    const wasInMatch = this.#inMatch;
    this.#teardown({ keepStatus: true });
    if (wasInMatch || this.#screens.currentScreen !== "multiplayer-screen") this.#screens.show("multiplayer-screen");
    this.#setStatus(full ? `A sala está cheia (${MAX_PLAYERS} jogadores).` : "A conexão com o anfitrião foi perdida.", true);
  }

  #handleGuestMessage(message) {
    if (message.t === "s") {
      if (this.#inMatch) this.#guestGame.receiveSnapshot(message);
    } else if (message.t === "lobby") {
      if (Number.isInteger(message.you)) this.#you = message.you;
      this.#lobby = Array.isArray(message.players) ? message.players.filter((item) => Number.isInteger(item?.i)) : [];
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
      const link = this.#link;
      link?.close();
      this.#handleGuestClose(link, { full: message.full === 1 });
    }
  }

  #startGuestMatch(settings) {
    if (Number.isInteger(settings.you)) this.#you = settings.you;
    const players = (Array.isArray(settings.players) ? settings.players : [])
      .filter((item) => Number.isInteger(item?.i))
      .map((item) => ({ index: item.i, characterId: findRosterEntry(item.op) ? item.op : null }));
    this.#lobby = Array.isArray(settings.players) ? settings.players : this.#lobby;
    this.#inMatch = true;
    this.#restoreDeathText();
    this.#screens.show("game-screen");
    this.#guestGame.start({
      mapId: settings.map,
      mapSizeId: settings.size,
      you: this.#you ?? 1,
      players,
      network: {
        send: (message) => this.#link?.send(message),
        // Alguém pausou/retomou pelo menu.
        onPauseChange: (paused) => {
          if (!paused) { pauseMenu.close(); return; }
          if (!pauseMenu.isOpen) pauseMenu.open({ stats: this.#guestGame.pauseSummary, online: true, note: "A partida foi pausada. Qualquer jogador pode continuar." });
        },
      },
    });
  }

  // ---------- Comum ----------

  #signalUnavailable() {
    if (this.#connected || this.#peers.size) return;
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

  #closeSignal() {
    this.#signal?.close();
    this.#signal = null;
    clearTimeout(this.#searchTimer);
    clearTimeout(this.#connectTimer);
    clearTimeout(this.#offerTimer);
  }

  #teardown({ keepStatus = false, keepInputs = false } = {}) {
    const wasInMatch = this.#inMatch;
    const role = this.#role;
    this.#closeSignal();
    this.#closeSeat();
    this.#roomCode = null;
    this.#answeredNonce = null;
    const link = this.#link;
    this.#link = null;
    link?.close();
    for (const peer of this.#peers.values()) peer.link.close();
    this.#peers.clear();
    if (wasInMatch) {
      if (role === "host") this.#game.endSession();
      else this.#guestGame.endSession();
    }
    this.#inMatch = false;
    this.#connected = false;
    this.#role = null;
    this.#you = null;
    this.#lobby = [];
    this.#myPick = null;
    this.#renderLoadout();
    this.#fullPublished = false;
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
    // Na sala, o anfitrião continua vendo o código (e a conexão manual) para chamar mais gente.
    const manual = this.#elements.hostManual;
    if (manual) {
      const target = step === "ready" ? this.#elements.inviteBar : this.#elements.hostStep;
      if (target && manual.parentElement !== target) target.append(manual);
    }
  }

  // ---------- Sala: personagens e zona de operação ----------

  #buildRoom() {
    const { slots, roster, maps, sizes } = this.#elements;
    if (slots) {
      // Cinco vagas: a do anfitrião e quatro para convidados.
      slots.replaceChildren(...Array.from({ length: MAX_PLAYERS }, (_, index) => {
        const slot = document.createElement("div");
        slot.className = "mp-slot";
        slot.dataset.mpSlot = String(index);
        slot.innerHTML = `
          <span class="mp-slot__sprite op-sprite op-sprite--bust" aria-hidden="true"></span>
          <div><small></small><strong data-mp-slot-name></strong><span class="mp-slot__class" data-mp-slot-class></span></div>`;
        slot.querySelector("small").textContent = index === 0 ? `${playerName(0)} · Anfitrião` : playerName(index);
        return slot;
      }));
    }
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
    if (this.#elements.roomCodeMini) this.#elements.roomCodeMini.textContent = code || "·····";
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
    const changed = this.#myPick !== id;
    this.#myPick = id;
    this.#sendPick();
    if (this.#role === "host") this.#sendLobby();
    if (changed) this.#renderLoadout();
    this.#renderRoom();
  }

  // Código das habilidades escolhidas para o operador atual (salvas no perfil).
  get #myLoadoutCode() {
    return this.#myPick ? encodeLoadout(this.#myPick, this.#profile?.loadoutFor(this.#myPick)) : "";
  }

  #sendPick() {
    if (this.#role === "guest" && this.#connected) this.#link.send({ t: "op", op: this.#myPick, lo: this.#myLoadoutCode });
  }

  // Escolha das variações (Q Z X C V) do operador escolhido, abaixo da lista.
  #renderLoadout() {
    const host = this.#elements.loadout;
    if (!host) return;
    const entry = this.#myPick ? findRosterEntry(this.#myPick) : null;
    host.hidden = !entry;
    if (!entry) { host.replaceChildren(); return; }
    const operator = entry.operator;
    host.replaceChildren(renderLoadoutPicker(operator, this.#profile?.loadoutFor(operator.id), (loadout) => {
      this.#profile?.setLoadout(operator.id, loadout);
      this.#sendPick();
    }));
  }

  #chooseZone(mapId, sizeId) {
    if (this.#role !== "host") return;
    this.#mapId = mapId;
    this.#sizeId = sizeId;
    this.#sendLobby();
    this.#renderRoom();
  }

  // Jogadores na sala: [{ i: vaga, op: personagem ou null }].
  get #roomList() {
    if (this.#role === "host") return this.#roomPlayers();
    // Convidado: a lista vem do anfitrião; a própria escolha aparece na hora.
    return this.#lobby.map((item) => (item.i === this.#you ? { i: item.i, op: this.#myPick } : item));
  }

  #renderRoom() {
    const players = this.#roomList;
    const you = this.#role === "host" ? 0 : this.#you;
    for (const slot of document.querySelectorAll("[data-mp-slot]")) {
      const index = Number(slot.dataset.mpSlot);
      const entry = players.find((item) => item.i === index);
      const operator = entry ? findRosterEntry(entry.op) : null;
      const sprite = slot.querySelector(".mp-slot__sprite");
      sprite.className = "mp-slot__sprite op-sprite op-sprite--bust" + (operator ? ` op-sprite--${operator.id}` : "");
      sprite.classList.toggle("is-empty", !operator);
      slot.className = "mp-slot" + (operator ? ` mp-slot--${operator.id}` : "") + (entry ? "" : " is-open");
      slot.querySelector("[data-mp-slot-name]").textContent = operator ? operator.operator.name : entry ? "Escolhendo…" : "Vaga livre";
      slot.querySelector("[data-mp-slot-class]").textContent = operator ? operator.operator.className : entry ? "" : "Aguardando jogador";
      slot.classList.toggle("is-you", entry !== undefined && index === you);
    }
    for (const card of document.querySelectorAll("[data-mp-card]")) {
      const id = card.dataset.mpCard;
      card.classList.toggle("is-mine", id === this.#myPick);
      card.classList.toggle("is-ally", players.some((item) => item.i !== you && item.op === id));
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
    if (this.#elements.launch) this.#elements.launch.disabled = !this.#squadReady;
    if (this.#elements.seats) {
      const free = MAX_PLAYERS - players.length;
      this.#elements.seats.textContent = free > 0 ? `${players.length} de ${MAX_PLAYERS} jogadores · ${free} ${free === 1 ? "vaga livre" : "vagas livres"}` : `Sala cheia · ${MAX_PLAYERS} jogadores`;
    }
    if (this.#elements.waiting) {
      const choosing = players.filter((item) => !item.op && item.i !== you);
      this.#elements.waiting.textContent = !this.#myPick ? "Escolha seu personagem para continuar."
        : isHost && players.length < 2 ? "Aguardando pelo menos um aliado entrar na sala…"
          : choosing.length ? `Aguardando ${choosing.map((item) => playerName(item.i)).join(", ")} escolher o personagem…`
            : isHost ? `Esquadrão pronto (${players.length} jogadores). Inicie a missão quando quiser.`
              : `Esquadrão pronto (${players.length} jogadores). Aguardando o anfitrião iniciar a missão…`;
    }
  }

  #showSquadDeath(summary) {
    if (this.#elements.deathTitle) this.#elements.deathTitle.textContent = "ESQUADRÃO ELIMINADO";
    if (this.#elements.deathDescription) {
      const wave = Number(summary?.wave) || 1;
      const kills = Number(summary?.kills) || 0;
      const players = Number(summary?.players) || 2;
      const who = players === 2 ? "Os dois operadores caíram" : `Os ${players} operadores caíram`;
      this.#elements.deathDescription.textContent = `${who} na wave ${wave}, com ${kills} eliminações. Qualquer jogador pode recomeçar a operação.`;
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
