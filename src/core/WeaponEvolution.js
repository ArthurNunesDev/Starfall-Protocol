// Evolução da arma: cada arma melhora em até 10 níveis (o nível fica quando você troca de arma).
// Os níveis 5 e 10 são evoluções que mudam o nome, o visual e o jeito de atirar.
// Cada arma ganha bônus diferentes porque funciona de um jeito diferente.

export const MAX_WEAPON_LEVEL = 10;

const add = (key, amount) => (stats) => { stats[key] += amount; };
const set = (key, value) => (stats) => { stats[key] = value; };
const all = (...steps) => (stats) => { for (const step of steps) step(stats); };

const EVOLUTIONS = Object.freeze({
  // Fuzil de Pulso: projéteis rápidos de alvo único.
  "pulse-rifle": {
    names: ["Fuzil de Pulso", "Fuzil de Pulso Duplo", "Canhão Estelar"],
    levels: [
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "Projéteis maiores que atravessam +1 inimigo.", apply: all(add("size", 0.4), add("pierce", 1)) },
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "EVOLUÇÃO: Fuzil de Pulso Duplo. Dispara 2 projéteis em leque.", apply: set("projectiles", 2), evolve: true },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "+25% de alcance e projéteis mais rápidos.", apply: all(add("range", 0.25), add("speed", 0.3)) },
      { text: "+25% de dano.", apply: add("damage", 0.25) },
      { text: "Projéteis ricocheteiam para mais 1 inimigo próximo.", apply: add("ricochet", 1) },
      { text: "EVOLUÇÃO FINAL: Canhão Estelar. 3 projéteis, e a cada 4 disparos sai uma estrela que explode em área.", apply: all(set("projectiles", 3), set("charged", 4)), evolve: true },
    ],
  },
  // Canhão de Choque: cone curto que empurra.
  "shock-cannon": {
    names: ["Canhão de Choque", "Canhão Sísmico", "Martelo Tectônico"],
    levels: [
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "+20% de alcance do cone.", apply: add("range", 0.2) },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "Empurrão mais forte e atordoa por 0,3 s.", apply: all(add("knock", 0.6), add("stun", 0.3)) },
      { text: "EVOLUÇÃO: Canhão Sísmico. Cone de 90° e +20% de dano.", apply: all(set("cone", 1.5), add("damage", 0.2)), evolve: true },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "Inimigos atingidos ficam 30% mais lentos por 2 s.", apply: add("chill", 0.3) },
      { text: "+25% de alcance do cone.", apply: add("range", 0.25) },
      { text: "EVOLUÇÃO FINAL: Martelo Tectônico. Cada disparo solta também uma onda ao redor com metade do dano.", apply: set("nova", 0.5), evolve: true },
    ],
  },
  // Rifle Gauss: tiro lento, longo e perfurante.
  "gauss-rifle": {
    names: ["Rifle Gauss", "Rifle de Trilho", "Lança do Vazio"],
    levels: [
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "Atravessa +1 inimigo.", apply: add("pierce", 1) },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "+20% de chance de crítico.", apply: add("crit", 0.2) },
      { text: "EVOLUÇÃO: Rifle de Trilho. Atravessa todos os inimigos e o projétil fica 50% mais rápido.", apply: all(add("pierce", 99), add("speed", 0.5)), evolve: true },
      { text: "+25% de dano.", apply: add("damage", 0.25) },
      { text: "Cada abate reduz 0,6 s da recarga da arma.", apply: add("killRefund", 0.6) },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "Críticos causam 3× de dano.", apply: set("critMultiplier", 3) },
      { text: "EVOLUÇÃO FINAL: Lança do Vazio. Dispara 2 trilhos paralelos e marca os alvos: eles recebem +30% de dano por 3 s.", apply: all(set("projectiles", 2), set("parallel", true), set("mark", 0.3)), evolve: true },
    ],
  },
  // Emissor de Arco: raio que salta entre inimigos.
  "arc-emitter": {
    names: ["Emissor de Arco", "Arco Bifurcado", "Tempestade de Arco"],
    levels: [
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "O raio salta +1 vez.", apply: add("jumps", 1) },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "Perda de dano por salto cai de 25% para 10%.", apply: set("falloff", 0.9) },
      { text: "EVOLUÇÃO: Arco Bifurcado. O raio começa em 2 alvos ao mesmo tempo.", apply: set("forks", 2), evolve: true },
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "+1 salto e saltos 30% mais longos.", apply: all(add("jumps", 1), add("jumpRange", 0.3)) },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "Inimigos atingidos ficam eletrizados: 1 de dano por segundo por 3 s.", apply: add("shock", 1) },
      { text: "EVOLUÇÃO FINAL: Tempestade de Arco. Começa em 3 alvos e salta sem perder dano.", apply: all(set("forks", 3), set("falloff", 1)), evolve: true },
    ],
  },
  // Lança-Nanitos (Égide): dardos que curam quem está mais ferido por perto.
  "nano-lance": {
    names: ["Lança-Nanitos", "Lança-Nanitos Duplo", "Enxame Restaurador"],
    levels: [
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "Cura por acerto +50%.", apply: add("heal", 0.5) },
      { text: "Atravessa +1 inimigo.", apply: add("pierce", 1) },
      { text: "EVOLUÇÃO: Lança-Nanitos Duplo. Dispara 2 dardos lado a lado.", apply: all(set("projectiles", 2), set("parallel", true)), evolve: true },
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "+25% de alcance e dardos mais rápidos.", apply: all(add("range", 0.25), add("speed", 0.25)) },
      { text: "Os dardos ricocheteiam em mais 1 inimigo.", apply: add("ricochet", 1) },
      { text: "EVOLUÇÃO FINAL: Enxame Restaurador. 3 dardos em leque e a cura por acerto dobra.", apply: all(set("projectiles", 3), set("parallel", false), add("heal", 1)), evolve: true },
    ],
  },
  // ===== Armas novas (escolha depois de um chefe) =====
  // Escopeta de Plasma: leque de bolas de plasma que empurram.
  "plasma-shotgun": {
    names: ["Escopeta de Plasma", "Escopeta Trovão", "Aniquiladora"],
    levels: [
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "+2 bolas de plasma por disparo.", apply: add("count", 2) },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "Empurrão mais forte e +15% de alcance.", apply: all(add("knock", 0.6), add("range", 0.15)) },
      { text: "EVOLUÇÃO: Escopeta Trovão. +2 bolas, e cada uma atravessa mais 1 inimigo.", apply: all(add("count", 2), add("pierce", 1)), evolve: true },
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "Cada bola atordoa por 0,15 s.", apply: add("stun", 0.15) },
      { text: "+25% de dano.", apply: add("damage", 0.25) },
      { text: "EVOLUÇÃO FINAL: Aniquiladora. Cada bola explode ao acertar (40% do dano em volta).", apply: set("nova", 0.4), evolve: true },
    ],
  },
  // Metralhadora Rotativa: canos que aceleram enquanto atira.
  "rotary-minigun": {
    names: ["Metralhadora Rotativa", "Ceifadora Dupla", "Tempestade de Aço"],
    levels: [
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "Os canos aceleram 40% mais rápido.", apply: add("spin", 0.4) },
      { text: "Balas atravessam +1 inimigo.", apply: add("pierce", 1) },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "EVOLUÇÃO: Ceifadora Dupla. Dois blocos de canos: 2 balas por tiro.", apply: all(set("projectiles", 2), set("parallel", true)), evolve: true },
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "Balas incendiárias: o alvo queima.", apply: add("shock", 0.4) },
      { text: "+20% de alcance.", apply: add("range", 0.2) },
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "EVOLUÇÃO FINAL: Tempestade de Aço. Gira no máximo na hora e as balas ricocheteiam em mais 1 inimigo.", apply: all(add("spin", 50), add("ricochet", 1)), evolve: true },
    ],
  },
  // Lança-Foguetes: foguete teleguiado que explode em área.
  "rocket-launcher": {
    names: ["Lança-Foguetes", "Lança-Foguetes Duplo", "Enxame de Mísseis"],
    levels: [
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "Explosão 20% maior.", apply: add("area", 0.2) },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "Foguetes viram mais para seguir o alvo.", apply: add("homing", 1) },
      { text: "EVOLUÇÃO: Lança-Foguetes Duplo. Dispara 2 foguetes.", apply: add("count", 1), evolve: true },
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "A explosão deixa os inimigos queimando.", apply: add("shock", 0.5) },
      { text: "Explosão 20% maior.", apply: add("area", 0.2) },
      { text: "+20% de cadência.", apply: add("fireRate", 0.2) },
      { text: "EVOLUÇÃO FINAL: Enxame de Mísseis. 4 foguetes que procuram alvos diferentes.", apply: all(add("count", 2), add("homing", 1)), evolve: true },
    ],
  },
  // Rifle de Precisão: tiro instantâneo no inimigo mais forte.
  "sniper-rifle": {
    names: ["Rifle de Precisão", "Rifle Antimaterial", "Olho do Falcão"],
    levels: [
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "+15% de chance de crítico.", apply: add("crit", 0.15) },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "Atravessa +1 inimigo.", apply: add("pierce", 1) },
      { text: "EVOLUÇÃO: Rifle Antimaterial. Críticos causam 3× o dano.", apply: all(set("critMultiplier", 3), add("damage", 0.2)), evolve: true },
      { text: "+20% de alcance.", apply: add("range", 0.2) },
      { text: "+15% de chance de crítico.", apply: add("crit", 0.15) },
      { text: "Abater um inimigo recarrega 50% do próximo tiro.", apply: add("killRefund", 1) },
      { text: "+25% de dano.", apply: add("damage", 0.25) },
      { text: "EVOLUÇÃO FINAL: Olho do Falcão. Atravessa todos na linha e marca os atingidos (+30% de dano recebido).", apply: all(add("pierce", 99), set("mark", 0.3)), evolve: true },
    ],
  },
  // Lança-Chamas: cone contínuo que queima.
  "flamethrower": {
    names: ["Lança-Chamas", "Chama Azul", "Inferno"],
    levels: [
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "+20% de alcance do jato.", apply: add("range", 0.2) },
      { text: "Queimadura 50% mais forte.", apply: add("shock", 0.5) },
      { text: "Jato 30% mais largo.", apply: add("cone", 0.3) },
      { text: "EVOLUÇÃO: Chama Azul. Fogo mais quente: +30% de dano e queimadura dobrada.", apply: all(add("damage", 0.3), add("shock", 1)), evolve: true },
      { text: "+20% de alcance do jato.", apply: add("range", 0.2) },
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "Inimigos em chamas ficam 25% mais lentos.", apply: add("chill", 0.25) },
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "EVOLUÇÃO FINAL: Inferno. O jato deixa poças de fogo no chão.", apply: add("count", 1), evolve: true },
    ],
  },
  // Lançador de Discos: serra que ricocheteia e volta.
  "disc-launcher": {
    names: ["Lançador de Discos", "Discos Gêmeos", "Tempestade de Lâminas"],
    levels: [
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "+1 ricochete.", apply: add("ricochet", 1) },
      { text: "Disco 25% maior.", apply: add("size", 0.25) },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "EVOLUÇÃO: Discos Gêmeos. Lança 2 discos.", apply: set("projectiles", 2), evolve: true },
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "Discos 30% mais rápidos.", apply: add("speed", 0.3) },
      { text: "+1 ricochete.", apply: add("ricochet", 1) },
      { text: "+25% de dano.", apply: add("damage", 0.25) },
      { text: "EVOLUÇÃO FINAL: Tempestade de Lâminas. 3 discos, maiores e que deixam os inimigos sangrando.", apply: all(set("projectiles", 3), add("size", 0.25), add("shock", 0.5)), evolve: true },
    ],
  },
  // Pistolas Gêmeas: tiros alternados em dois alvos.
  "twin-pistols": {
    names: ["Pistolas Gêmeas", "Pistolas Fantasmas", "Duelista Estelar"],
    levels: [
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "+10% de chance de crítico.", apply: add("crit", 0.1) },
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "EVOLUÇÃO: Pistolas Fantasmas. As duas pistolas atiram juntas.", apply: set("double", 1), evolve: true },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "Balas atravessam +1 inimigo.", apply: add("pierce", 1) },
      { text: "+10% de chance de crítico.", apply: add("crit", 0.1) },
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "EVOLUÇÃO FINAL: Duelista Estelar. A cada 8 tiros, solta uma roda de 8 balas em volta.", apply: set("charged", 8), evolve: true },
    ],
  },
  // Canhão Criogênico: esfera lenta que se estilhaça e deixa lento.
  "cryo-cannon": {
    names: ["Canhão Criogênico", "Canhão Glacial", "Zero Absoluto"],
    levels: [
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "+2 lascas de gelo.", apply: add("count", 2) },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "Esfera 25% maior e mais rápida.", apply: all(add("size", 0.25), add("speed", 0.25)) },
      { text: "EVOLUÇÃO: Canhão Glacial. A esfera congela o alvo por 0,6 s.", apply: add("stun", 0.6), evolve: true },
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "Lentidão mais forte (+15%).", apply: add("chill", 0.15) },
      { text: "+2 lascas de gelo.", apply: add("count", 2) },
      { text: "+25% de dano.", apply: add("damage", 0.25) },
      { text: "EVOLUÇÃO FINAL: Zero Absoluto. A esfera atravessa os inimigos e as lascas também congelam.", apply: all(add("pierce", 3), set("double", 1)), evolve: true },
    ],
  },
  // Besta de Pulso: virote que crava e explode.
  "pulse-crossbow": {
    names: ["Besta de Pulso", "Besta de Repetição", "Besta Supernova"],
    levels: [
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "Explosão 20% maior.", apply: add("area", 0.2) },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "O virote explode 40% mais rápido.", apply: add("speed", 0.4) },
      { text: "EVOLUÇÃO: Besta de Repetição. Dispara 3 virotes em leque.", apply: set("projectiles", 3), evolve: true },
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "A explosão atordoa por 0,3 s.", apply: add("stun", 0.3) },
      { text: "Explosão 20% maior.", apply: add("area", 0.2) },
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "EVOLUÇÃO FINAL: Besta Supernova. Cada explosão solta mais 3 explosões menores em volta.", apply: set("nova", 3), evolve: true },
    ],
  },
  // Arpão Magnético: atravessa e arrasta para perto.
  "mag-harpoon": {
    names: ["Arpão Magnético", "Arpão Duplo", "Ímã Colossal"],
    levels: [
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "Atravessa +1 inimigo.", apply: add("pierce", 1) },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "Puxão 40% mais forte.", apply: add("pull", 0.4) },
      { text: "EVOLUÇÃO: Arpão Duplo. Dispara 2 arpões.", apply: set("projectiles", 2), evolve: true },
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "Os inimigos arrastados ficam atordoados por 0,5 s.", apply: add("stun", 0.5) },
      { text: "+20% de alcance.", apply: add("range", 0.2) },
      { text: "+25% de dano.", apply: add("damage", 0.25) },
      { text: "EVOLUÇÃO FINAL: Ímã Colossal. Ao recolher, solta um pulso magnético em volta de você.", apply: set("nova", 1.5), evolve: true },
    ],
  },
});

const BASE = Object.freeze({
  damage: 1, fireRate: 1, range: 1, size: 1, speed: 1, pierce: 0, projectiles: 1, parallel: false, ricochet: 0, charged: 0,
  cone: 1, knock: 1, stun: 0, chill: 0, nova: 0, crit: 0, critMultiplier: 0, killRefund: 0, mark: 0,
  jumps: 0, falloff: 0.75, forks: 1, jumpRange: 0, shock: 0, heal: 1,
  // Armas novas: área, quantidade extra, puxão, tiro duplo, aceleração dos canos e perseguição.
  area: 1, count: 0, pull: 1, double: 0, spin: 1, homing: 0,
});

const cache = new Map();

// Soma dos bônus até o nível informado (0 = arma original).
export function weaponEvolution(weaponId, level = 0) {
  const key = `${weaponId}:${level}`;
  if (cache.has(key)) return cache.get(key);
  const table = EVOLUTIONS[weaponId] ?? EVOLUTIONS["pulse-rifle"];
  const stats = { ...BASE };
  const clamped = Math.max(0, Math.min(MAX_WEAPON_LEVEL, Math.floor(level) || 0));
  for (let i = 0; i < clamped; i += 1) table.levels[i].apply(stats);
  stats.level = clamped;
  stats.tier = clamped >= 10 ? 2 : clamped >= 5 ? 1 : 0;
  stats.name = table.names[stats.tier];
  cache.set(key, Object.freeze(stats));
  return cache.get(key);
}

// Texto do próximo nível, para a carta de evolução.
export function nextEvolution(weaponId, currentLevel) {
  const table = EVOLUTIONS[weaponId] ?? EVOLUTIONS["pulse-rifle"];
  const step = table.levels[currentLevel];
  if (!step) return null;
  return { level: currentLevel + 1, text: step.text, evolve: step.evolve === true, name: table.names[currentLevel + 1 >= 10 ? 2 : currentLevel + 1 >= 5 ? 1 : 0], baseName: table.names[0] };
}
