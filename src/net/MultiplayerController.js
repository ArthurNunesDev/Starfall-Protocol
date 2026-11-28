import { OPERATORS } from "../data/operators.js";
import { MAPS, MAP_SIZES, resolveMap, resolveMapSize } from "../data/maps.js";
import { PeerLink } from "./PeerLink.js";

const PROTOCOL_VERSION = 1;
const TOAST_DURATION = 4500;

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
  }

  // Há uma sala aberta ou uma partida online em andamento.
  get active() { return this.#link !== null; }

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

  #handleClick = async (event) => {
    const button = event.target.closest("[data-mp-action]");
    if (!button) return;
    const action = button.dataset.mpAction;
    try {
      if (action === "host") await this.#createRoom();
      else if (action === "join") this.#showStep("join");
      else if (action === "answer") await this.#answerInvite();
      else if (action === "connect") await this.#connectToGuest();
      else if (action === "copy-invite") await this.#copy(this.#elements.invite);
      else if (action === "copy-answer") await this.#copy(this.#elements.answer);
      else if (action === "launch") this.#launch();
      else if (action === "leave") {
        this.leave();
        this.#screens.show("main-menu");
      }
    } catch (error) {
      console.error("Falha no multijogador:", error);
      this.#setStatus(error?.message || "Não foi possível concluir a conexão.", true);
    }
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
    this.#teardown({ keepStatus: false });
    this.#role = "host";
    this.#link = this.#createLink();
    this.#applyRoleLayout();
    this.#showStep("host");
    this.#setStatus("Gerando convite… isso leva alguns segundos.");
    this.#elements.invite.value = await this.#link.createInvite();
    this.#setStatus("Convite pronto. Copie e envie ao seu aliado.");
  }

  async #answerInvite() {
    const code = this.#elements.inviteInput.value.trim();
    if (!code) throw new Error("Cole o convite do anfitrião antes de continuar.");
    this.#teardown({ keepStatus: false, keepInputs: true });
    this.#role = "guest";
    this.#link = this.#createLink();
    this.#applyRoleLayout();
    this.#showStep("join");
    this.#setStatus("Gerando resposta…");
    this.#elements.answer.value = await this.#link.acceptInvite(code);
    this.#setStatus("Resposta pronta. Envie ao anfitrião e aguarde a conexão.");
  }

  async #connectToGuest() {
    const code = this.#elements.answerInput.value.trim();
    if (!code) throw new Error("Cole a resposta do convidado antes de conectar.");
    await this.#link.acceptAnswer(code);
    this.#setStatus("Conectando…");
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

  #teardown({ keepStatus = false, keepInputs = false } = {}) {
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
      for (const field of [this.#elements.invite, this.#elements.answerInput, this.#elements.inviteInput, this.#elements.answer]) {
        if (field) field.value = "";
      }
    }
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

  #refreshOperators() {
    const profile = this.#profile.getProfile();
    const available = OPERATORS.filter((operator) => profile.unlockedCharacters.includes(operator.id));
    const current = this.#elements.operator.value || profile.selectedCharacter;
    this.#fillSelect(this.#elements.operator, available.map((operator) => [operator.id, `${operator.name} · ${operator.className}`]));
    this.#elements.operator.value = available.some((operator) => operator.id === current) ? current : profile.selectedCharacter;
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

  async #copy(field) {
    if (!field?.value) return;
    try {
      await navigator.clipboard.writeText(field.value);
    } catch (error) {
      field.select();
      document.execCommand?.("copy");
    }
    this.#setStatus("Código copiado.");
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
