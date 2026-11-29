// Dano das habilidades dos operadores: cresce 12% por wave (como os inimigos
// ficam mais fortes, as habilidades acompanham). O HUD usa o mesmo número.
export function abilityWaveScale(wave) {
  return 1 + 0.12 * (Math.max(1, Math.floor(Number(wave) || 1)) - 1);
}

// Tremor de tela pedido por uma habilidade forte: contador (para o convidado
// perceber pedidos novos pelo estado da rede), força em px e duração em s.
export function shakeRequest(previous, strength, duration) {
  return { seq: (previous?.seq ?? 0) + 1, strength, duration };
}
