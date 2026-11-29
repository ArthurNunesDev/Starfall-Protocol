import { OPERATORS } from "./operators.js";

// Personagens disponíveis no multijogador. Todos ficam liberados online, sem
// depender do progresso do solo. "exclusive" marca personagens que só existem
// no multijogador (a lista recebe os novos personagens quando forem criados).
const SPRITE_STYLES = Object.freeze({
  "operator-01": "",
  "operator-02": "vanguard",
  "operator-03": "spectre",
  "operator-04": "architect",
  "operator-05": "aegis",
});

export const MULTIPLAYER_ROSTER = Object.freeze(OPERATORS.map((operator) => Object.freeze({
  id: operator.id,
  operator,
  sprite: SPRITE_STYLES[operator.id] ?? "",
  exclusive: false,
})));

export function findRosterEntry(id) {
  return MULTIPLAYER_ROSTER.find((entry) => entry.id === id) ?? null;
}
