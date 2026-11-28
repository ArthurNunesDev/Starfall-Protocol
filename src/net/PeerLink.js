// Conexão ponto a ponto entre dois navegadores usando apenas a API nativa WebRTC.
// Como o GitHub Pages não tem servidor, a "sinalização" é manual: cada lado
// gera um código de texto (a descrição SDP compactada) e o jogador o envia ao outro.

import { base64UrlToBytes, bytesToBase64Url, COMPACT_PREFIX, compactDescription, expandDescription } from "./signalCodec.js";

const CODE_PREFIX_COMPRESSED = "SFP1.";
const CODE_PREFIX_PLAIN = "SFP0.";
const ICE_GATHERING_TIMEOUT = 5000;
const MAX_BUFFERED_STATE = 512 * 1024;
const ICE_SERVERS = Object.freeze([{ urls: "stun:stun.l.google.com:19302" }]);

async function transformBytes(bytes, stream) {
  const response = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await response.arrayBuffer());
}

export async function encodeSignal(description) {
  // Formato curto (SFP2) sempre que possível; o longo (SFP1) fica como reserva.
  const compact = compactDescription(description);
  if (compact) return compact;
  const json = JSON.stringify({ type: description.type, sdp: description.sdp });
  const bytes = new TextEncoder().encode(json);
  if (typeof CompressionStream === "function") {
    return CODE_PREFIX_COMPRESSED + bytesToBase64Url(await transformBytes(bytes, new CompressionStream("deflate-raw")));
  }
  return CODE_PREFIX_PLAIN + bytesToBase64Url(bytes);
}

export async function decodeSignal(code, expectedType) {
  const text = String(code ?? "").replace(/\s+/g, "");
  let bytes;
  if (text.startsWith(COMPACT_PREFIX)) {
    const description = expandDescription(text);
    if (description.type !== expectedType) {
      throw new Error(expectedType === "offer"
        ? "Este código não é um convite de anfitrião."
        : "Este código não é uma resposta de convidado.");
    }
    return description;
  }
  if (text.startsWith(CODE_PREFIX_COMPRESSED)) {
    if (typeof DecompressionStream !== "function") throw new Error("Este navegador não consegue ler códigos compactados.");
    bytes = await transformBytes(base64UrlToBytes(text.slice(CODE_PREFIX_COMPRESSED.length)), new DecompressionStream("deflate-raw"));
  } else if (text.startsWith(CODE_PREFIX_PLAIN)) {
    bytes = base64UrlToBytes(text.slice(CODE_PREFIX_PLAIN.length));
  } else {
    throw new Error("Código inválido. Copie o código completo, começando por SFP.");
  }
  const description = JSON.parse(new TextDecoder().decode(bytes));
  if (description?.type !== expectedType || typeof description.sdp !== "string") {
    throw new Error(expectedType === "offer"
      ? "Este código não é um convite de anfitrião."
      : "Este código não é uma resposta de convidado.");
  }
  return description;
}

function waitForIceGathering(connection) {
  if (connection.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(done, ICE_GATHERING_TIMEOUT);
    function done() {
      clearTimeout(timer);
      connection.removeEventListener("icegatheringstatechange", check);
      resolve();
    }
    function check() {
      if (connection.iceGatheringState === "complete") done();
    }
    connection.addEventListener("icegatheringstatechange", check);
  });
}

export class PeerLink {
  #connection = null;
  #channels = { control: null, state: null };
  #onMessage;
  #onOpen;
  #onClose;
  #opened = false;
  #closed = false;

  constructor({ onMessage = () => {}, onOpen = () => {}, onClose = () => {} } = {}) {
    if (typeof RTCPeerConnection !== "function") throw new Error("Este navegador não suporta WebRTC.");
    this.#onMessage = onMessage;
    this.#onOpen = onOpen;
    this.#onClose = onClose;
  }

  get isOpen() {
    return this.#channels.control?.readyState === "open" && this.#channels.state?.readyState === "open";
  }

  // Anfitrião: cria as duas vias de dados e devolve o código de convite.
  async createInvite() {
    const connection = this.#createConnection();
    // "control" é confiável e ordenado (entradas e eventos); "state" aceita perder
    // pacotes antigos, porque o próximo snapshot sempre substitui o anterior.
    this.#setupChannel(connection.createDataChannel("control", { ordered: true }));
    this.#setupChannel(connection.createDataChannel("state", { ordered: false, maxRetransmits: 0 }));
    await connection.setLocalDescription(await connection.createOffer());
    await waitForIceGathering(connection);
    return encodeSignal(connection.localDescription);
  }

  // Convidado: lê o convite e devolve o código de resposta.
  async acceptInvite(inviteCode) {
    const offer = await decodeSignal(inviteCode, "offer");
    const connection = this.#createConnection();
    connection.addEventListener("datachannel", (event) => this.#setupChannel(event.channel));
    await connection.setRemoteDescription(offer);
    await connection.setLocalDescription(await connection.createAnswer());
    await waitForIceGathering(connection);
    return encodeSignal(connection.localDescription);
  }

  // Anfitrião: conclui a conexão com a resposta do convidado.
  async acceptAnswer(answerCode) {
    if (!this.#connection) throw new Error("Gere o convite antes de colar a resposta.");
    if (this.#connection.signalingState !== "have-local-offer") throw new Error("Esta sala já recebeu uma resposta.");
    await this.#connection.setRemoteDescription(await decodeSignal(answerCode, "answer"));
  }

  send(message) {
    return this.#sendOn("control", message);
  }

  sendState(message) {
    const channel = this.#channels.state;
    // Se a rede estiver congestionada, descartar um snapshot é melhor que acumular atraso.
    if (!channel || channel.readyState !== "open" || channel.bufferedAmount > MAX_BUFFERED_STATE) return false;
    return this.#sendOn("state", message);
  }

  close() {
    if (this.#closed) return;
    this.#closed = true;
    for (const channel of Object.values(this.#channels)) {
      try { channel?.close(); } catch (error) { /* canal já encerrado */ }
    }
    try { this.#connection?.close(); } catch (error) { /* conexão já encerrada */ }
    this.#connection = null;
  }

  #createConnection() {
    if (this.#connection) throw new Error("Esta conexão já foi iniciada.");
    const connection = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    connection.addEventListener("connectionstatechange", () => {
      // "disconnected" pode ser só uma oscilação de rede; só encerra quando falha de vez.
      if (connection.connectionState === "failed" || connection.connectionState === "closed") this.#handleClose();
    });
    this.#connection = connection;
    return connection;
  }

  #setupChannel(channel) {
    if (!(channel.label in this.#channels)) return;
    this.#channels[channel.label] = channel;
    channel.addEventListener("open", () => {
      if (!this.#opened && this.isOpen) {
        this.#opened = true;
        this.#onOpen();
      }
    });
    channel.addEventListener("close", () => this.#handleClose());
    channel.addEventListener("message", (event) => {
      let message;
      try { message = JSON.parse(event.data); } catch (error) { return; }
      if (message && typeof message.t === "string") this.#onMessage(message);
    });
  }

  #sendOn(label, message) {
    const channel = this.#channels[label];
    if (!channel || channel.readyState !== "open") return false;
    try {
      channel.send(JSON.stringify(message));
      return true;
    } catch (error) {
      return false;
    }
  }

  #handleClose() {
    if (this.#closed) return;
    const wasOpen = this.#opened;
    this.close();
    this.#onClose({ wasOpen });
  }
}
