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
  // Granada de Gravidade: poço que puxa e fere.
  "gravity-grenade": {
    names: ["Granada de Gravidade", "Granada de Singularidade", "Colapso Estelar"],
    levels: [
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "Poço 20% maior.", apply: add("area", 0.2) },
      { text: "Puxão 30% mais forte.", apply: add("pull", 0.3) },
      { text: "EVOLUÇÃO: Granada de Singularidade. Lança 2 granadas de uma vez.", apply: add("count", 1), evolve: true },
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "O poço dura 40% mais.", apply: add("duration", 0.4) },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "Poço 20% maior.", apply: add("area", 0.2) },
      { text: "EVOLUÇÃO FINAL: Colapso Estelar. No fim, o poço implode com o triplo do dano.", apply: set("nova", 3), evolve: true },
    ],
  },
  // Campo de Pulso: aura em volta do operador.
  "pulse-field": {
    names: ["Campo de Pulso", "Campo de Repulsão", "Coroa de Plasma"],
    levels: [
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "Raio 20% maior.", apply: add("area", 0.2) },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "Inimigos no campo ficam 20% mais lentos.", apply: add("chill", 0.2) },
      { text: "EVOLUÇÃO: Campo de Repulsão. Raio +30% e cada pulso empurra os inimigos.", apply: all(add("area", 0.3), add("knock", 0.5)), evolve: true },
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "Raio 20% maior.", apply: add("area", 0.2) },
      { text: "+25% de dano.", apply: add("damage", 0.25) },
      { text: "EVOLUÇÃO FINAL: Coroa de Plasma. Cada pulso deixa os inimigos queimando.", apply: add("shock", 1.5), evolve: true },
    ],
  },
  // Chuva Orbital: bombardeio em marcas, com atraso.
  "orbital-rain": {
    names: ["Chuva Orbital", "Bombardeio Orbital", "Tempestade Orbital"],
    levels: [
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "Explosões 20% maiores.", apply: add("area", 0.2) },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "O bombardeio cai 30% mais rápido.", apply: add("speed", 0.3) },
      { text: "EVOLUÇÃO: Bombardeio Orbital. +2 marcas por disparo.", apply: add("count", 2), evolve: true },
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "Explosões 20% maiores.", apply: add("area", 0.2) },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "+25% de dano.", apply: add("damage", 0.25) },
      { text: "EVOLUÇÃO FINAL: Tempestade Orbital. +3 marcas e cada explosão atordoa 0,5 s.", apply: all(add("count", 3), add("stun", 0.5)), evolve: true },
    ],
  },
  // Onda de Choque: pulso circular que empurra.
  "shockwave": {
    names: ["Onda de Choque", "Onda Sísmica", "Ruptura"],
    levels: [
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "Raio 20% maior.", apply: add("area", 0.2) },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "Empurrão 50% mais forte.", apply: add("knock", 0.5) },
      { text: "EVOLUÇÃO: Onda Sísmica. Cada onda atordoa 0,4 s.", apply: add("stun", 0.4), evolve: true },
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "Raio 20% maior.", apply: add("area", 0.2) },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "+25% de dano.", apply: add("damage", 0.25) },
      { text: "EVOLUÇÃO FINAL: Ruptura. Cada disparo solta 2 ondas seguidas.", apply: set("double", 1), evolve: true },
    ],
  },
  // Laser Contínuo: feixe que fere sem parar.
  "continuous-laser": {
    names: ["Laser Contínuo", "Laser Duplo", "Feixe Solar"],
    levels: [
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "+20% de alcance.", apply: add("range", 0.2) },
      { text: "Feixe mais largo.", apply: add("size", 0.5) },
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "EVOLUÇÃO: Laser Duplo. Um segundo feixe pega outro inimigo.", apply: add("count", 1), evolve: true },
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "+20% de alcance.", apply: add("range", 0.2) },
      { text: "O feixe atravessa e fere todos na linha.", apply: add("pierce", 1) },
      { text: "+25% de dano.", apply: add("damage", 0.25) },
      { text: "EVOLUÇÃO FINAL: Feixe Solar. 3 feixes que deixam os inimigos queimando.", apply: all(add("count", 1), add("shock", 1)), evolve: true },
    ],
  },
  // Arco Elétrico: raio rápido que salta.
  "electric-arc": {
    names: ["Arco Elétrico", "Arco Voltaico", "Tempestade Voltaica"],
    levels: [
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "O raio salta +1 vez.", apply: add("jumps", 1) },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "Saltos 30% mais longos.", apply: add("jumpRange", 0.3) },
      { text: "EVOLUÇÃO: Arco Voltaico. O raio atordoa 0,15 s a cada acerto.", apply: add("stun", 0.15), evolve: true },
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "Perda de dano por salto cai para 10%.", apply: set("falloff", 0.9) },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "+2 saltos.", apply: add("jumps", 2) },
      { text: "EVOLUÇÃO FINAL: Tempestade Voltaica. Começa em 2 alvos e eletriza quem acerta.", apply: all(set("forks", 2), add("shock", 1)), evolve: true },
    ],
  },
  // Lâmina de Plasma: golpe em arco de perto.
  "plasma-blade": {
    names: ["Lâmina de Plasma", "Lâminas Gêmeas", "Ceifador de Plasma"],
    levels: [
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "Golpe 20% mais longo.", apply: add("range", 0.2) },
      { text: "Arco 30% mais largo.", apply: add("cone", 0.3) },
      { text: "EVOLUÇÃO: Lâminas Gêmeas. Golpeia na frente e atrás ao mesmo tempo.", apply: set("double", 1), evolve: true },
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "+15% de cadência.", apply: add("fireRate", 0.15) },
      { text: "+20% de chance de crítico.", apply: add("crit", 0.2) },
      { text: "+25% de dano.", apply: add("damage", 0.25) },
      { text: "EVOLUÇÃO FINAL: Ceifador de Plasma. Giro completo de 360° em volta do operador.", apply: set("cone", 3), evolve: true },
    ],
  },
  // Torreta Portátil: torretas temporárias.
  "portable-turret": {
    names: ["Torreta Portátil", "Torretas em Par", "Bateria Automática"],
    levels: [
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "Torretas duram 30% mais.", apply: add("duration", 0.3) },
      { text: "+20% de alcance.", apply: add("range", 0.2) },
      { text: "Monta 15% mais rápido.", apply: add("fireRate", 0.15) },
      { text: "EVOLUÇÃO: Torretas em Par. Até 3 torretas ao mesmo tempo.", apply: add("count", 1), evolve: true },
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "Torretas duram 30% mais.", apply: add("duration", 0.3) },
      { text: "Monta 15% mais rápido.", apply: add("fireRate", 0.15) },
      { text: "+25% de dano.", apply: add("damage", 0.25) },
      { text: "EVOLUÇÃO FINAL: Bateria Automática. Cada torreta atira em 2 alvos.", apply: set("double", 1), evolve: true },
    ],
  },
  // Mina de Proximidade: minas pelo caminho.
  "proximity-mine": {
    names: ["Mina de Proximidade", "Minas de Fragmentação", "Campo Minado"],
    levels: [
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "Explosão 20% maior.", apply: add("area", 0.2) },
      { text: "Solta minas 15% mais rápido.", apply: add("fireRate", 0.15) },
      { text: "+3 minas no máximo.", apply: add("count", 3) },
      { text: "EVOLUÇÃO: Minas de Fragmentação. A explosão solta estilhaços que ferem mais longe.", apply: set("nova", 0.5), evolve: true },
      { text: "+20% de dano.", apply: add("damage", 0.2) },
      { text: "Explosão 20% maior.", apply: add("area", 0.2) },
      { text: "Solta minas 15% mais rápido.", apply: add("fireRate", 0.15) },
      { text: "+25% de dano.", apply: add("damage", 0.25) },
      { text: "EVOLUÇÃO FINAL: Campo Minado. Explosões atordoam 0,6 s e o limite sobe para 16 minas.", apply: all(add("stun", 0.6), add("count", 5)), evolve: true },
    ],
  },
  // Drone de Reparo: cura periódica, sem ataque.
  "repair-drone": {
    names: ["Drone de Reparo", "Drone Restaurador", "Enxame de Reparo"],
    levels: [
      { text: "+25% de cura.", apply: add("heal", 0.25) },
      { text: "Cura 15% mais rápido.", apply: add("fireRate", 0.15) },
      { text: "+30% de alcance.", apply: add("range", 0.3) },
      { text: "+25% de cura.", apply: add("heal", 0.25) },
      { text: "EVOLUÇÃO: Drone Restaurador. Cada reparo também dá 3 de escudo.", apply: add("shield", 3), evolve: true },
      { text: "+25% de cura.", apply: add("heal", 0.25) },
      { text: "Cura 15% mais rápido.", apply: add("fireRate", 0.15) },
      { text: "+30% de alcance.", apply: add("range", 0.3) },
      { text: "+25% de cura.", apply: add("heal", 0.25) },
      { text: "EVOLUÇÃO FINAL: Enxame de Reparo. Cura todos os aliados por perto de uma vez.", apply: set("double", 1), evolve: true },
    ],
  },
});

const BASE = Object.freeze({
  damage: 1, fireRate: 1, range: 1, size: 1, speed: 1, pierce: 0, projectiles: 1, parallel: false, ricochet: 0, charged: 0,
  cone: 1, knock: 1, stun: 0, chill: 0, nova: 0, crit: 0, critMultiplier: 0, killRefund: 0, mark: 0,
  jumps: 0, falloff: 0.75, forks: 1, jumpRange: 0, shock: 0, heal: 1,
  // Armas novas: área, quantidade extra, duração, puxão, segunda onda/golpe e escudo.
  area: 1, count: 0, duration: 1, pull: 1, double: 0, shield: 0,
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
