// Armas: as cinco originais (uma por operador) e as dez novas, que saem na
// escolha de arma depois de derrotar um chefe. "damage" é a fração do atributo
// Dano por acerto (1 = 10% do Dano). A evolução fica em src/core/WeaponEvolution.js
// e o desenho de cada arma na mão do operador em src/core/weaponSprites.js.
//
// Modos: projectile, piercing, cone, chain (originais) e spread, minigun, rocket,
// sniper, flame, disc, dual, cryo, bolt, harpoon (novas).

export const WEAPONS = Object.freeze({
  // ----- Originais -----
  "pulse-rifle": { id: "pulse-rifle", name: "Fuzil de Pulso", icon: "bullet", mode: "projectile", damage: 1, fireInterval: 1.5, targetRange: 300, projectileRange: 340, projectileSpeed: 680, projectileRadius: 4, pierce: 1,
    description: "Disparo automático com prioridade para o alvo sob o cursor." },
  "shock-cannon": { id: "shock-cannon", name: "Canhão de Choque", icon: "wave", mode: "cone", damage: 3, fireInterval: 1.8, targetRange: 140, arc: 60, knock: 60,
    description: "Disparo em cone frontal de 60°, atingindo todos os inimigos próximos e empurrando-os." },
  "gauss-rifle": { id: "gauss-rifle", name: "Rifle Gauss", icon: "scope", mode: "piercing", damage: 4, fireInterval: 2.4, targetRange: 520, projectileRange: 560, projectileSpeed: 900, projectileRadius: 3, pierce: 2,
    description: "Disparo de longo alcance que atravessa até dois inimigos." },
  "arc-emitter": { id: "arc-emitter", name: "Emissor de Arco", icon: "bolt", mode: "chain", damage: 1, fireInterval: 1.1, targetRange: 240, jumps: 4, jumpRange: 115,
    description: "Raio elétrico que encadeia até três inimigos, reduzindo o dano em 25% a cada salto." },
  "nano-lance": { id: "nano-lance", name: "Lança-Nanitos", icon: "drop", mode: "projectile", damage: 1.2, fireInterval: 0.9, targetRange: 300, projectileRange: 330, projectileSpeed: 720, projectileRadius: 3, pierce: 1,
    description: "Dardos de nanitos de cadência média. Cada acerto cura um pouco quem estiver mais ferido por perto (você ou um aliado)." },

  // ----- Novas (escolha depois de um chefe) -----
  "plasma-shotgun": { id: "plasma-shotgun", name: "Escopeta de Plasma", icon: "bullet", mode: "spread", group: "Curta distância",
    damage: 0.35, fireInterval: 1.2, targetRange: 210, projectileRange: 250, projectileSpeed: 640, projectileRadius: 4.5, pellets: 6, arc: 42, knock: 12, pierce: 1,
    description: "Rajada de 6 bolas de plasma em leque. Quanto mais perto, mais bolas acertam, e cada uma empurra o inimigo." },
  "rotary-minigun": { id: "rotary-minigun", name: "Metralhadora Rotativa", icon: "bullet", mode: "minigun", group: "Cadência",
    damage: 0.15, fireInterval: 0.32, minInterval: 0.1, spinUp: 1.4, targetRange: 300, projectileRange: 330, projectileSpeed: 860, projectileRadius: 2.5, pierce: 1, procEvery: 3,
    description: "Os canos giram cada vez mais rápido enquanto você atira: começa devagar e chega a 10 tiros por segundo." },
  "rocket-launcher": { id: "rocket-launcher", name: "Lança-Foguetes", icon: "bullet", mode: "rocket", group: "Explosiva",
    damage: 2, fireInterval: 2.2, targetRange: 360, projectileRange: 420, projectileSpeed: 300, maxSpeed: 720, projectileRadius: 6, area: 75, splash: 0.6,
    description: "Foguete que acelera e segue o alvo de leve; explode na hora do impacto e fere quem estiver em volta." },
  "sniper-rifle": { id: "sniper-rifle", name: "Rifle de Precisão", icon: "scope", mode: "sniper", group: "Longa distância",
    damage: 4, fireInterval: 2, targetRange: 560, pierce: 2,
    description: "Mira laser no inimigo mais forte à vista e dispara um tiro instantâneo que atravessa até 2 inimigos." },
  "flamethrower": { id: "flamethrower", name: "Lança-Chamas", icon: "bullet", mode: "flame", group: "Curta distância",
    damage: 0.13, fireInterval: 0.12, targetRange: 150, arc: 40, burn: 0.25, procEvery: 5,
    description: "Jato de fogo contínuo em cone: fere todos à frente e deixa os inimigos queimando." },
  "disc-launcher": { id: "disc-launcher", name: "Lançador de Discos", icon: "bullet", mode: "disc", group: "Ricochete",
    damage: 0.9, fireInterval: 1.4, targetRange: 300, projectileRange: 330, projectileSpeed: 520, projectileRadius: 9, bounces: 3,
    description: "Serra giratória que ricocheteia entre 3 inimigos e volta para a sua mão, cortando de novo no caminho." },
  "twin-pistols": { id: "twin-pistols", name: "Pistolas Gêmeas", icon: "bullet", mode: "dual", group: "Cadência",
    damage: 0.4, fireInterval: 0.3, targetRange: 280, projectileRange: 310, projectileSpeed: 780, projectileRadius: 3, pierce: 1,
    description: "Uma pistola em cada mão, atirando alternado: a segunda mira em outro inimigo quando há mais de um por perto." },
  "cryo-cannon": { id: "cryo-cannon", name: "Canhão Criogênico", icon: "bullet", mode: "cryo", group: "Controle",
    damage: 1.3, fireInterval: 1.5, targetRange: 320, projectileRange: 360, projectileSpeed: 380, projectileRadius: 8, shards: 5, shardDamage: 0.3, chill: 0.4,
    description: "Esfera de gelo lenta que deixa o alvo 40% mais lento e se estilhaça em 5 lascas que acertam quem está perto." },
  "pulse-crossbow": { id: "pulse-crossbow", name: "Besta de Pulso", icon: "bullet", mode: "bolt", group: "Explosiva",
    damage: 0.6, fireInterval: 1.4, targetRange: 330, projectileRange: 360, projectileSpeed: 940, projectileRadius: 3, area: 62, blastDamage: 1, fuse: 0.9,
    description: "Virote que crava no inimigo (ou no chão) e explode logo depois, ferindo todos em volta." },
  "mag-harpoon": { id: "mag-harpoon", name: "Arpão Magnético", icon: "bullet", mode: "harpoon", group: "Controle",
    damage: 1.5, fireInterval: 1.6, targetRange: 320, projectileRange: 330, projectileSpeed: 720, projectileRadius: 6, pierce: 3, pull: 110,
    description: "Arpão que atravessa até 3 inimigos e, ao recolher a corrente, arrasta todos para perto de você (chefes resistem)." },
});

// Arma inicial de cada operador.
export const DEFAULT_WEAPON = Object.freeze({
  "operator-01": "pulse-rifle", "operator-02": "shock-cannon", "operator-03": "gauss-rifle", "operator-04": "arc-emitter", "operator-05": "nano-lance",
});

// As dez armas novas (as que aparecem na escolha depois de um chefe).
export const NEW_WEAPONS = Object.freeze(Object.values(WEAPONS).filter((weapon) => weapon.group).map((weapon) => weapon.id));

export function weaponById(id) { return WEAPONS[id] ?? null; }
export function defaultWeaponFor(operatorId) { return DEFAULT_WEAPON[operatorId] ?? "pulse-rifle"; }

// Resumo curto para a carta da escolha de arma.
const decimal = (value) => String(Math.round(value * 10) / 10).replace(".", ",");
export function weaponSummary(weapon) {
  if (!weapon) return "";
  const percent = (value) => `${decimal(value * 10)}% do Dano`;
  switch (weapon.mode) {
    case "spread": return `${weapon.pellets} × ${percent(weapon.damage)} a cada ${decimal(weapon.fireInterval)} s`;
    case "minigun": return `${percent(weapon.damage)} por tiro, até ${decimal(1 / weapon.minInterval)} tiros/s`;
    case "rocket": return `${percent(weapon.damage)} + explosão de ${percent(weapon.damage * weapon.splash)} a cada ${decimal(weapon.fireInterval)} s`;
    case "flame": return `${percent(weapon.damage / weapon.fireInterval)} por segundo + queimadura`;
    case "disc": return `${percent(weapon.damage)} por corte, ${weapon.bounces} ricochetes, a cada ${decimal(weapon.fireInterval)} s`;
    case "cryo": return `${percent(weapon.damage)} + ${weapon.shards} lascas de ${percent(weapon.shardDamage)} a cada ${decimal(weapon.fireInterval)} s`;
    case "bolt": return `${percent(weapon.damage)} + explosão de ${percent(weapon.blastDamage)} a cada ${decimal(weapon.fireInterval)} s`;
    default: return `${percent(weapon.damage)} a cada ${decimal(weapon.fireInterval)} s`;
  }
}

// Dano de cada acerto.
export function weaponHitDamage(weapon) {
  return weapon.damage;
}
