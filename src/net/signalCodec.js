// Código de conexão compacto (formato SFP2).
// Uma descrição SDP de canal de dados tem ~600 caracteres mesmo compactada, mas
// só poucos campos mudam de uma conexão para outra: credenciais ICE, impressão
// digital do certificado DTLS, papel DTLS, "mid" e os candidatos de rede.
// Aqui esses campos viram bytes; do outro lado o SDP é remontado a partir deles.

const VERSION = 2;
export const COMPACT_PREFIX = "SFP2.";
const SETUP_ROLES = ["actpass", "active", "passive"];
const ADDRESS_IPV4 = 0;
const ADDRESS_IPV6 = 1;
const ADDRESS_MDNS_UUID = 2;
const ADDRESS_HOSTNAME = 3;
const SRFLX_FLAG = 4;
const MAX_CANDIDATES = 8;
const UUID_MDNS = /^([0-9a-f]{8})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{4})-([0-9a-f]{12})\.local$/i;

export function bytesToBase64Url(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function base64UrlToBytes(text) {
  const normalized = text.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function readAttribute(sdp, name) {
  const match = sdp.match(new RegExp(`^a=${name}:(.+)$`, "m"));
  return match ? match[1].trim() : null;
}

function parseCandidates(sdp) {
  const candidates = [];
  for (const line of sdp.split(/\r?\n/)) {
    const match = line.match(/^a=candidate:\S+ (\d+) (\S+) \d+ (\S+) (\d+) typ (host|srflx)/i);
    if (!match || match[1] !== "1" || match[2].toLowerCase() !== "udp") continue;
    candidates.push({ address: match[3], port: Number(match[4]), type: match[5].toLowerCase() });
    if (candidates.length >= MAX_CANDIDATES) break;
  }
  return candidates;
}

function ipv6ToBytes(address) {
  const [head, tail = ""] = address.split("::");
  const headParts = head ? head.split(":") : [];
  const tailParts = tail ? tail.split(":") : [];
  if (headParts.length + tailParts.length > 8) return null;
  const groups = address.includes("::")
    ? [...headParts, ...new Array(8 - headParts.length - tailParts.length).fill("0"), ...tailParts]
    : headParts;
  if (groups.length !== 8) return null;
  const bytes = [];
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/i.test(group)) return null;
    const value = parseInt(group, 16);
    bytes.push(value >> 8, value & 255);
  }
  return bytes;
}

function bytesToIpv6(bytes) {
  const groups = [];
  for (let i = 0; i < 16; i += 2) groups.push(((bytes[i] << 8) | bytes[i + 1]).toString(16));
  return groups.join(":");
}

class ByteWriter {
  bytes = [];
  byte(value) { this.bytes.push(value & 255); }
  port(value) { this.byte(value >> 8); this.byte(value); }
  text(value) {
    const encoded = new TextEncoder().encode(value);
    if (encoded.length > 255) throw new Error("Campo longo demais para o código compacto.");
    this.byte(encoded.length);
    this.bytes.push(...encoded);
  }
  raw(values) { this.bytes.push(...values); }
}

class ByteReader {
  #bytes;
  #offset = 0;
  constructor(bytes) { this.#bytes = bytes; }
  byte() {
    if (this.#offset >= this.#bytes.length) throw new Error("Código incompleto. Copie o código inteiro.");
    return this.#bytes[this.#offset++];
  }
  port() { return (this.byte() << 8) | this.byte(); }
  raw(length) { return Array.from({ length }, () => this.byte()); }
  text() { return new TextDecoder().decode(new Uint8Array(this.raw(this.byte()))); }
}

// Devolve null quando o SDP foge do formato esperado; nesse caso usa-se o código longo.
export function compactDescription(description) {
  const sdp = description.sdp;
  const ufrag = readAttribute(sdp, "ice-ufrag");
  const pwd = readAttribute(sdp, "ice-pwd");
  const fingerprint = readAttribute(sdp, "fingerprint");
  const setup = SETUP_ROLES.indexOf(readAttribute(sdp, "setup"));
  const mid = readAttribute(sdp, "mid") ?? "0";
  if (!ufrag || !pwd || !fingerprint || setup < 0) return null;
  const [algorithm, hex] = fingerprint.split(/\s+/);
  const fingerprintBytes = (hex ?? "").split(":").map((part) => parseInt(part, 16));
  if (algorithm.toLowerCase() !== "sha-256" || fingerprintBytes.length !== 32 || fingerprintBytes.some(Number.isNaN)) return null;

  const writer = new ByteWriter();
  writer.byte(VERSION);
  writer.byte((description.type === "answer" ? 1 : 0) | (setup << 1));
  writer.text(ufrag);
  writer.text(pwd);
  writer.text(mid);
  writer.raw(fingerprintBytes);
  const candidates = parseCandidates(sdp);
  writer.byte(candidates.length);
  for (const candidate of candidates) {
    const srflx = candidate.type === "srflx" ? SRFLX_FLAG : 0;
    const ipv4 = candidate.address.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
    const uuid = candidate.address.match(UUID_MDNS);
    const ipv6 = candidate.address.includes(":") ? ipv6ToBytes(candidate.address) : null;
    if (ipv4) {
      writer.byte(ADDRESS_IPV4 | srflx);
      writer.raw(ipv4.slice(1).map(Number));
    } else if (ipv6) {
      writer.byte(ADDRESS_IPV6 | srflx);
      writer.raw(ipv6);
    } else if (uuid) {
      writer.byte(ADDRESS_MDNS_UUID | srflx);
      writer.raw(uuid.slice(1).join("").match(/../g).map((pair) => parseInt(pair, 16)));
    } else {
      writer.byte(ADDRESS_HOSTNAME | srflx);
      writer.text(candidate.address);
    }
    writer.port(candidate.port);
  }
  return COMPACT_PREFIX + bytesToBase64Url(new Uint8Array(writer.bytes));
}

export function expandDescription(code) {
  const reader = new ByteReader(base64UrlToBytes(code.slice(COMPACT_PREFIX.length)));
  if (reader.byte() !== VERSION) throw new Error("Código de outra versão do jogo. Atualizem a página.");
  const flags = reader.byte();
  const type = flags & 1 ? "answer" : "offer";
  const setup = SETUP_ROLES[(flags >> 1) & 3] ?? "actpass";
  const ufrag = reader.text();
  const pwd = reader.text();
  const mid = reader.text();
  const fingerprint = reader.raw(32).map((value) => value.toString(16).padStart(2, "0").toUpperCase()).join(":");
  const count = reader.byte();
  const candidateLines = [];
  for (let i = 0; i < count; i += 1) {
    const kind = reader.byte();
    const form = kind & 3;
    let address;
    if (form === ADDRESS_IPV4) address = reader.raw(4).join(".");
    else if (form === ADDRESS_IPV6) address = bytesToIpv6(reader.raw(16));
    else if (form === ADDRESS_MDNS_UUID) {
      const hex = reader.raw(16).map((value) => value.toString(16).padStart(2, "0")).join("");
      address = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}.local`;
    } else address = reader.text();
    const port = reader.port();
    const srflx = (kind & SRFLX_FLAG) !== 0;
    const priority = (srflx ? 1686052607 : 2122260223) - i;
    candidateLines.push(`a=candidate:${i + 1} 1 udp ${priority} ${address} ${port} typ ${srflx ? "srflx raddr 0.0.0.0 rport 0" : "host"}`);
  }
  const sessionId = String(Date.now()) + String(Math.floor(Math.random() * 1000));
  const sdp = [
    "v=0",
    `o=- ${sessionId} 2 IN IP4 127.0.0.1`,
    "s=-",
    "t=0 0",
    `a=group:BUNDLE ${mid}`,
    "a=msid-semantic: WMS",
    "m=application 9 UDP/DTLS/SCTP webrtc-datachannel",
    "c=IN IP4 0.0.0.0",
    `a=ice-ufrag:${ufrag}`,
    `a=ice-pwd:${pwd}`,
    `a=fingerprint:sha-256 ${fingerprint}`,
    `a=setup:${setup}`,
    `a=mid:${mid}`,
    "a=sctp-port:5000",
    "a=max-message-size:262144",
    ...candidateLines,
    "a=end-of-candidates",
    "",
  ].join("\r\n");
  return { type, sdp };
}
