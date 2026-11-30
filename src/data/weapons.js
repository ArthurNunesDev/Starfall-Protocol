// Armas: as cinco originais (uma por operador) e as dez novas, que saem na
// escolha de arma depois de derrotar um chefe. "damage" é a fração do atributo
// Dano por acerto (1 = 10% do Dano). A evolução fica em src/core/WeaponEvolution.js.
//
// Modos: projectile, piercing, cone, chain (originais) e grenade, aura, orbital,
// nova, beam, slash, turret, mines, repair (novas).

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

  // ----- Novas: área e controle -----
  "gravity-grenade": { id: "gravity-grenade", name: "Granada de Gravidade", icon: "grenade", mode: "grenade", group: "Área e controle", damage: 1.5, fireInterval: 2.6, targetRange: 320, area: 110, wellTime: 1.6, pull: 240,
    description: "Lança uma granada que abre um poço: puxa os inimigos para o centro e fere quem fica dentro. Combina com armas e habilidades de área." },
  "pulse-field": { id: "pulse-field", name: "Campo de Pulso", icon: "aura", mode: "aura", group: "Área e controle", damage: 0.45, fireInterval: 0.6, targetRange: 120, area: 120,
    description: "Aura em volta do operador que fere sem parar todos os inimigos perto de você." },
  "orbital-rain": { id: "orbital-rain", name: "Chuva Orbital", icon: "orbital", mode: "orbital", group: "Área e controle", damage: 1.8, fireInterval: 2.4, targetRange: 380, area: 70, count: 3, delay: 0.8,
    description: "Marca áreas em cima dos inimigos e, logo depois, um bombardeio cai em cada marca." },
  "shockwave": { id: "shockwave", name: "Onda de Choque", icon: "wave", mode: "nova", group: "Área e controle", damage: 1.3, fireInterval: 1.6, targetRange: 150, area: 150, knock: 70,
    description: "Pulso circular em volta do operador que fere e empurra os inimigos para longe." },

  // ----- Novas: linha e energia -----
  "continuous-laser": { id: "continuous-laser", name: "Laser Contínuo", icon: "laser", mode: "beam", group: "Linha e energia", damage: 0.12, fireInterval: 0.1, targetRange: 320, width: 8,
    description: "Feixe que fica ligado no alvo (ou segue o cursor na mira manual) e fere sem parar." },
  "electric-arc": { id: "electric-arc", name: "Arco Elétrico", icon: "bolt", mode: "chain", group: "Linha e energia", damage: 0.8, fireInterval: 0.8, targetRange: 260, jumps: 5, jumpRange: 140,
    description: "Raio rápido que salta entre os inimigos próximos, perdendo um pouco de força a cada salto." },
  "plasma-blade": { id: "plasma-blade", name: "Lâmina de Plasma", icon: "blade", mode: "slash", group: "Linha e energia", damage: 1.4, fireInterval: 0.7, targetRange: 95, arc: 120, knock: 30,
    description: "Golpe em arco curto na frente do operador: forte, rápido e de perto." },

  // ----- Novas: deployáveis e utilitárias -----
  "portable-turret": { id: "portable-turret", name: "Torreta Portátil", icon: "turret", mode: "turret", group: "Deployáveis e utilitárias", damage: 0.5, fireInterval: 5, targetRange: 300, count: 2, life: 9, turretInterval: 0.7,
    description: "Monta uma torreta temporária no lugar de tempos em tempos; ela atira sozinha no inimigo mais próximo." },
  "proximity-mine": { id: "proximity-mine", name: "Mina de Proximidade", icon: "mine", mode: "mines", group: "Deployáveis e utilitárias", damage: 2.4, fireInterval: 0.8, targetRange: 40, area: 85, count: 8, life: 20,
    description: "Deixa minas pelo caminho enquanto você anda; elas explodem quando um inimigo chega perto." },
  "repair-drone": { id: "repair-drone", name: "Drone de Reparo", icon: "drone", mode: "repair", group: "Deployáveis e utilitárias", damage: 0, fireInterval: 2.5, targetRange: 220, heal: 0.04,
    description: "Drone que cura um pouco, de tempos em tempos, quem estiver mais ferido por perto (você ou um aliado). Não ataca." },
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
    case "repair": return `Cura ${Math.round(weapon.heal * 100)}% da vida a cada ${decimal(weapon.fireInterval)} s`;
    case "beam": return `${percent(weapon.damage / weapon.fireInterval)} por segundo`;
    case "grenade": return `Poço de ${decimal(weapon.wellTime)} s: ${percent(weaponHitDamage(weapon))} a cada 0,4 s`;
    case "turret": return `Torreta: ${percent(weapon.damage)} a cada ${decimal(weapon.turretInterval)} s, por ${decimal(weapon.life)} s`;
    case "mines": return `${percent(weapon.damage)} por explosão · até ${weapon.count} minas`;
    case "orbital": return `${weapon.count} bombardeios de ${percent(weapon.damage)} a cada ${decimal(weapon.fireInterval)} s`;
    case "aura": return `${percent(weapon.damage)} a cada ${decimal(weapon.fireInterval)} s em volta de você`;
    default: return `${percent(weapon.damage)} a cada ${decimal(weapon.fireInterval)} s`;
  }
}

// Dano de cada acerto (o poço da granada fere 30% a cada pulso).
export function weaponHitDamage(weapon) {
  return weapon.mode === "grenade" ? weapon.damage * 0.3 : weapon.damage;
}
