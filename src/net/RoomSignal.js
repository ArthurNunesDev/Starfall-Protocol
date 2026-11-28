// Sala com código curto: usa o ntfy.sh, um serviço público e gratuito de
// mensagens, apenas para repassar os dois códigos de conexão (convite e resposta).
// Depois disso a partida é ponto a ponto e o serviço não participa mais.
// Só APIs nativas: fetch para publicar e EventSource para escutar.

const DEFAULT_SERVER = "https://ntfy.sh";
const TOPIC_PREFIX = "starfall-protocol-sala-";
const ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const ROOM_CODE_LENGTH = 5;

// Permite apontar para outro servidor compatível com ntfy (útil para testes locais).
function signalServer() {
  const custom = new URLSearchParams(location.search).get("sinalizacao");
  return custom && /^https?:\/\//.test(custom) ? custom.replace(/\/+$/, "") : DEFAULT_SERVER;
}

export function createRoomCode() {
  const values = crypto.getRandomValues(new Uint8Array(ROOM_CODE_LENGTH));
  return Array.from(values, (value) => ROOM_ALPHABET[value % ROOM_ALPHABET.length]).join("");
}

export function normalizeRoomCode(text) {
  return String(text ?? "").toUpperCase().split("").filter((char) => ROOM_ALPHABET.includes(char)).join("").slice(0, ROOM_CODE_LENGTH);
}

export class RoomSignal {
  #url;
  #source = null;

  constructor(code) {
    this.#url = `${signalServer()}/${TOPIC_PREFIX}${code}`;
  }

  async publish(payload) {
    const response = await fetch(this.#url, { method: "POST", body: JSON.stringify(payload) });
    if (!response.ok) throw new Error("O servidor de salas recusou a mensagem.");
  }

  // since: "10m" para receber também o que já foi publicado, ou um horário Unix.
  listen(onPayload, { since = null, onError = () => {} } = {}) {
    this.close();
    const query = since ? `?since=${encodeURIComponent(since)}` : "";
    const source = new EventSource(`${this.#url}/sse${query}`);
    let opened = false;
    source.addEventListener("open", () => { opened = true; });
    source.addEventListener("message", (event) => {
      let data;
      try { data = JSON.parse(event.data); } catch (error) { return; }
      if (data?.event !== "message" || typeof data.message !== "string") return;
      try { onPayload(JSON.parse(data.message)); } catch (error) { /* mensagem que não é do jogo */ }
    });
    // Depois de aberto, o EventSource reconecta sozinho em quedas breves. Se nunca
    // abriu, o servidor está fora do ar: desiste e avisa, sem insistir em loop.
    source.addEventListener("error", () => {
      if (opened) return;
      source.close();
      if (this.#source === source) this.#source = null;
      onError();
    });
    this.#source = source;
  }

  close() {
    this.#source?.close();
    this.#source = null;
  }
}
