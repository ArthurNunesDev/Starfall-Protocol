// Esquadrão online: até 5 jogadores (o anfitrião e 4 convidados), cada um numa
// vaga numerada. A vaga dá o nome curto (J1…J5), a cor do jogador na arena e o
// "dono" usado para creditar dano, abates e o motorista do Bradley.
export const MAX_PLAYERS = 5;
export const MAX_GUESTS = MAX_PLAYERS - 1;

// Você é sempre ciano; os outros jogadores usam a cor da própria vaga.
export const SELF_COLOR = "#8ceeff";
export const PLAYER_COLORS = Object.freeze(["#ffcf7a", "#7df0b0", "#ff8ee0", "#bca5ff", "#ff9f6b"]);

export function playerLabel(index) { return `J${index + 1}`; }
export function playerName(index) { return `Jogador ${index + 1}`; }
export function playerColor(index) { return PLAYER_COLORS[index] ?? PLAYER_COLORS[0]; }

// Dono de dano/abate de cada vaga: "host" para o anfitrião e "g1"…"g4" para os convidados.
export function ownerOf(index) { return index === 0 ? "host" : `g${index}`; }
export function indexOfOwner(owner) {
  if (owner === "host") return 0;
  const match = /^g([1-4])$/.exec(owner ?? "");
  return match ? Number(match[1]) : -1;
}
