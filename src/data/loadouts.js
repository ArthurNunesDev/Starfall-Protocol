// Loadout: qual variação de habilidade o operador leva em cada tecla (Q Z X C V).
// O jogador escolhe antes da partida; vale no solo e no online.
import { OPERATORS, SLOT_KEYS, loadoutOf } from "./operators.js";

export { SLOT_KEYS };

function operatorById(operatorId) {
  return OPERATORS.find((entry) => entry.id === operatorId) ?? OPERATORS[0];
}

// Variações disponíveis numa tecla.
export function variantsFor(operatorId, key) {
  return loadoutOf(operatorById(operatorId))[key] ?? [];
}

// Escolha válida para cada tecla: o que veio (se existir) ou a primeira variação.
export function normalizeLoadout(operatorId, choice = null) {
  const result = {};
  for (const key of SLOT_KEYS) {
    const variants = variantsFor(operatorId, key);
    const wanted = choice?.[key];
    result[key] = variants.some((variant) => variant.id === wanted) ? wanted : variants[0]?.id ?? null;
  }
  return Object.freeze(result);
}

// Dados da habilidade escolhida numa tecla (ou da primeira, se o id não existir).
export function abilityFor(operatorId, key, variantId = null) {
  const variants = variantsFor(operatorId, key);
  return variants.find((variant) => variant.id === variantId) ?? variants[0] ?? null;
}

// Cópia do operador com as habilidades do loadout no lugar das padrões (fichas e HUD).
export function operatorWithLoadout(operator, choice = null) {
  if (!operator) return operator;
  const loadout = normalizeLoadout(operator.id, choice);
  return Object.freeze({
    ...operator,
    abilities: Object.freeze(["Q", "Z", "X", "C"].map((key) => abilityFor(operator.id, key, loadout[key]))),
    ultimate: abilityFor(operator.id, "V", loadout.V),
    chosenLoadout: loadout,
  });
}

// Rede e perfil: cinco dígitos, o índice da variação em cada tecla ("01020").
export function encodeLoadout(operatorId, choice) {
  const loadout = normalizeLoadout(operatorId, choice);
  return SLOT_KEYS.map((key) => Math.max(0, variantsFor(operatorId, key).findIndex((variant) => variant.id === loadout[key]))).join("");
}

export function decodeLoadout(operatorId, code) {
  const text = typeof code === "string" ? code : "";
  const choice = {};
  SLOT_KEYS.forEach((key, index) => {
    const variants = variantsFor(operatorId, key);
    const position = Number.parseInt(text[index] ?? "0", 10);
    choice[key] = variants[Number.isInteger(position) && position >= 0 && position < variants.length ? position : 0]?.id ?? null;
  });
  return normalizeLoadout(operatorId, choice);
}

// Valor de uma linha de dano no estilo LoL para um Dano e Poder de habilidade.
export function scaledValue(scaling, attackDamage = 10, power = 1) {
  if (!scaling) return null;
  return (scaling.base + scaling.ratio * attackDamage) * power;
}
