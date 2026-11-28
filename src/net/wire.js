// Converte o estado visual do jogo em dados simples para envio pela rede.
// Só passam números, textos, booleanos, listas e objetos literais. Instâncias de
// classes (inimigos, Sets) são descartadas, exceto quando têm posição: nesse caso
// viram um ponto { x, y, radius, dead }, suficiente para o desenho no convidado.

const MAX_DEPTH = 5;

export function roundNumber(value, decimals = 1) {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function toWire(value, depth = 0) {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return roundNumber(value, 2);
  if (typeof value === "string" || typeof value === "boolean") return value;
  if (depth >= MAX_DEPTH || typeof value !== "object") return undefined;
  if (Array.isArray(value)) {
    return value.map((item) => toWire(item, depth + 1)).filter((item) => item !== undefined);
  }
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    if (Number.isFinite(value.x) && Number.isFinite(value.y)) {
      return { x: roundNumber(value.x), y: roundNumber(value.y), radius: roundNumber(value.radius ?? 0), dead: value.dead === true };
    }
    return undefined;
  }
  const result = {};
  for (const [key, item] of Object.entries(value)) {
    const converted = toWire(item, depth + 1);
    if (converted !== undefined) result[key] = converted;
  }
  return result;
}

export function toWireList(list) {
  return Array.isArray(list) ? toWire(list) : [];
}

// Aproxima suavemente um valor exibido do valor recebido da rede.
export function smoothTowards(current, target, deltaTime, response = 18) {
  return current + (target - current) * (1 - Math.exp(-response * Math.max(0, deltaTime)));
}
