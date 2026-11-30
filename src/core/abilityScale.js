// Tremor de tela pedido por uma habilidade forte: contador (para o convidado
// perceber pedidos novos pelo estado da rede), força em px e duração em s.
// (O dano das habilidades agora escala com o atributo Dano do personagem:
// veja attackDamageAt em src/core/Augments.js.)
export function shakeRequest(previous, strength, duration) {
  return { seq: (previous?.seq ?? 0) + 1, strength, duration };
}
