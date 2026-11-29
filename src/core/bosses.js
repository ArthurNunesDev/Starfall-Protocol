// Chefes: cada wave de chefe traz um Colosso diferente, com nome, cor e um
// conjunto próprio de golpes especiais. Todo golpe especial marca no chão a
// área exata antes de acertar (ver hazards.js), então dá para desviar.
// Os elites também ganham um golpe marcado, mais simples.
//
// Depois do sexto chefe a lista recomeça, com os chefes "ascendidos" (mais
// vida e dano pela regra de cada aparição).

const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];

// filter: recolore a folha do chefe uma vez (sem custo por quadro). A arte
// original é roxa (matiz ~280°): girar o matiz leva a verde, laranja, azul…
export const BOSS_ROSTER = Object.freeze([
  { id: "vorgath", name: "VORGATH", title: "O DEVORADOR DE ESTRELAS", rgb: "255,90,110", filter: null, scale: 1, speed: 1, health: 1,
    kit: [["meteorRain", "CHUVA DE ESTRELAS MORTAS"], ["charge", "INVESTIDA DO DEVORADOR"], ["novaBurst", "COLAPSO ESTELAR"]] },
  { id: "kryxis", name: "KRYXIS", title: "A RAINHA DA COLMEIA", rgb: "150,235,90", filter: "hue-rotate(-150deg) saturate(1.25)", scale: 0.95, speed: 1.12, health: 0.9,
    kit: [["summon", "CHAMADO DA COLMEIA"], ["acidPools", "CHUVA ÁCIDA"], ["coneBreath", "SOPRO CORROSIVO"], ["charge", "BOTE DA RAINHA"]] },
  { id: "magmor", name: "MAGMOR", title: "O CORAÇÃO DA FORJA", rgb: "255,140,50", filter: "hue-rotate(110deg) saturate(1.7) brightness(1.05)", scale: 1.12, speed: 0.88, health: 1.15,
    kit: [["shockRings", "ANÉIS DE MAGMA"], ["eruption", "ERUPÇÃO"], ["charge", "AVALANCHE DE BRASA"]] },
  { id: "glaciarca", name: "GLACIARCA", title: "A IMPERATRIZ DO GELO", rgb: "140,215,255", filter: "hue-rotate(-80deg) saturate(.8) brightness(1.3)", scale: 1.05, speed: 0.95, health: 1.05,
    kit: [["crossBeams", "LANÇAS DE GELO"], ["hail", "GRANIZO ETERNO"], ["frostField", "CAMPO GLACIAL"]] },
  { id: "nyxalor", name: "NYXALOR", title: "O ARAUTO DO VAZIO", rgb: "190,120,255", filter: "brightness(.62) saturate(1.9) contrast(1.25)", scale: 1.08, speed: 1.05, health: 1.1,
    kit: [["blink", "SALTO DO VAZIO"], ["laserGrid", "GRADE DO VAZIO"], ["novaBurst", "IMPLOSÃO SOMBRIA"], ["shockRings", "ECOS DO ABISMO"]] },
  { id: "omega", name: "ÔMEGA-9", title: "O EXECUTOR ORBITAL", rgb: "255,214,100", filter: "grayscale(.75) sepia(.55) brightness(1.2)", scale: 1.15, speed: 0.92, health: 1.25,
    kit: [["orbitalStrike", "BOMBARDEIO ORBITAL"], ["laserGrid", "MALHA DE LASERS"], ["crossBeams", "PROTOCOLO CRUZ"], ["summon", "REFORÇOS SINTÉTICOS"]] },
]);

export function bossIndex(wave) {
  const number = Math.max(1, Math.floor(wave / 5));
  return (number - 1) % BOSS_ROSTER.length;
}

export function bossForWave(wave) { return BOSS_ROSTER[bossIndex(wave)]; }

// "VORGATH, O DEVORADOR DE ESTRELAS" (na segunda volta: "· ASCENDIDO II").
export function bossName(wave) {
  const boss = bossForWave(wave);
  const cycle = Math.floor((Math.max(1, Math.floor(wave / 5)) - 1) / BOSS_ROSTER.length);
  return `${boss.name}, ${boss.title}${cycle > 0 ? ` · ASCENDIDO ${ROMAN[cycle + 1] ?? cycle + 1}` : ""}`;
}

const random = (min, max) => min + Math.random() * (max - min);
const angleTo = (from, to) => Math.atan2(to.y - from.y, to.x - from.x);
const clampPoint = (point, world, edge = 40) => ({
  x: Math.max(edge, Math.min(world.width - edge, point.x)),
  y: Math.max(edge, Math.min(world.height - edge, point.y)),
});
const around = (center, min, max) => {
  const angle = Math.random() * Math.PI * 2; const distance = random(min, max);
  return { x: center.x + Math.cos(angle) * distance, y: center.y + Math.sin(angle) * distance };
};

// Cada golpe recebe { boss, target, world, add, summon, phaseTwo, rgb, damage }
// e devolve quanto tempo o chefe fica parado conjurando (e a animação).
const ABILITIES = {
  meteorRain({ target, world, add, phaseTwo, rgb, damage }) {
    const count = phaseTwo ? 9 : 6;
    for (let i = 0; i < count; i += 1) {
      const point = clampPoint(i < 2 ? around(target, 0, 40) : around(target, 60, 330), world);
      add({ shape: "circle", ...point, radius: 78, warn: 1.05 + i * 0.13, damage: damage * 0.8, rgb });
    }
    return { cast: 0.9, animation: "slam" };
  },
  eruption({ boss, target, world, add, phaseTwo, rgb, damage }) {
    const count = phaseTwo ? 8 : 6;
    for (let i = 0; i < count; i += 1) {
      const point = clampPoint(i < 2 ? around(target, 0, 60) : around(boss, 120, 460), world);
      add({ shape: "circle", ...point, radius: 88, warn: 1.1 + i * 0.1, damage: damage * 0.75, rgb, persist: 3, tickDamage: damage * 0.12 });
    }
    return { cast: 1, animation: "slam" };
  },
  charge({ boss, target, world, add, rgb, damage }) {
    const angle = angleTo(boss, target);
    const length = Math.min(Math.hypot(target.x - boss.x, target.y - boss.y) + 140, 640);
    const end = clampPoint({ x: boss.x + Math.cos(angle) * length, y: boss.y + Math.sin(angle) * length }, world, 60);
    const real = Math.hypot(end.x - boss.x, end.y - boss.y);
    add({ shape: "line", x: boss.x, y: boss.y, angle, length: real, width: boss.radius * 1.7, warn: 0.9, damage: damage * 1.15, rgb, owner: boss, onStrike: "dash", endX: end.x, endY: end.y });
    return { cast: 1.25, animation: "roar" };
  },
  novaBurst({ boss, add, phaseTwo, rgb, damage }) {
    add({ shape: "circle", x: boss.x, y: boss.y, radius: phaseTwo ? 290 : 240, warn: 1.35, damage: damage * 1.2, rgb });
    return { cast: 1.35, animation: "roar" };
  },
  shockRings({ boss, add, phaseTwo, rgb, damage }) {
    const rings = phaseTwo ? 4 : 3;
    for (let i = 0; i < rings; i += 1) {
      const inner = 70 + i * 150;
      add({ shape: "ring", x: boss.x, y: boss.y, inner, radius: inner + 95, warn: 1 + i * 0.45, damage: damage * 0.85, rgb });
    }
    return { cast: 1, animation: "slam" };
  },
  crossBeams({ boss, target, add, phaseTwo, rgb, damage }) {
    const beams = phaseTwo ? 8 : 4;
    const base = angleTo(boss, target);
    for (let i = 0; i < beams; i += 1) {
      add({ shape: "line", x: boss.x, y: boss.y, angle: base + (i / beams) * Math.PI * 2, length: 950, width: 58, warn: 1.15, damage: damage * 0.9, rgb });
    }
    return { cast: 1.15, animation: "roar" };
  },
  hail({ target, world, add, phaseTwo, rgb, damage }) {
    const count = phaseTwo ? 14 : 10;
    for (let i = 0; i < count; i += 1) {
      const point = clampPoint(i % 5 === 0 ? around(target, 0, 30) : around(target, 40, 360), world);
      add({ shape: "circle", ...point, radius: 56, warn: 0.95 + (i % 2) * 0.8 + Math.random() * 0.2, damage: damage * 0.6, rgb });
    }
    return { cast: 0.7, animation: "spit" };
  },
  frostField({ target, world, add, rgb, damage }) {
    for (let i = 0; i < 3; i += 1) {
      const point = clampPoint(i === 0 ? around(target, 0, 20) : around(target, 140, 280), world);
      add({ shape: "circle", ...point, radius: 112, warn: 0.95, damage: damage * 0.5, rgb, persist: 4, tickDamage: damage * 0.14 });
    }
    return { cast: 0.7, animation: "spit" };
  },
  acidPools({ target, world, add, phaseTwo, rgb, damage }) {
    const count = phaseTwo ? 6 : 4;
    for (let i = 0; i < count; i += 1) {
      const point = clampPoint(i === 0 ? around(target, 0, 25) : around(target, 90, 300), world);
      add({ shape: "circle", ...point, radius: 82, warn: 0.85 + i * 0.12, damage: damage * 0.55, rgb, persist: 5, tickDamage: damage * 0.15 });
    }
    return { cast: 0.8, animation: "spit" };
  },
  coneBreath({ boss, target, add, phaseTwo, rgb, damage }) {
    const base = angleTo(boss, target);
    const cones = phaseTwo ? [-0.75, 0, 0.75] : [0];
    for (const offset of cones) add({ shape: "cone", x: boss.x, y: boss.y, angle: base + offset, spread: 1.15, radius: 430, warn: 0.95, damage: damage, rgb });
    return { cast: 1.2, animation: "spit" };
  },
  summon({ boss, summon, phaseTwo }) {
    const count = phaseTwo ? 7 : 5;
    for (let i = 0; i < count; i += 1) summon(Math.random() < 0.7 ? "brute" : "spitter", around(boss, 110, 260));
    return { cast: 1.1, animation: "roar" };
  },
  blink({ boss, target, world, add, rgb, damage }) {
    const point = clampPoint(around(target, 40, 130), world, 80);
    add({ shape: "circle", ...point, radius: 135, warn: 1.05, damage: damage * 1.1, rgb, owner: boss, onStrike: "blink" });
    return { cast: 1.15, animation: "roar" };
  },
  laserGrid({ target, add, phaseTwo, rgb, damage }) {
    const gap = 230; const length = 1500;
    const lines = [];
    for (const offset of [-1, 0, 1]) {
      lines.push({ x: target.x - length / 2, y: target.y + offset * gap + random(-40, 40), angle: 0 });
      lines.push({ x: target.x + offset * gap + random(-40, 40), y: target.y - length / 2, angle: Math.PI / 2 });
    }
    lines.forEach((line, index) => add({ shape: "line", ...line, length, width: 52, warn: 1.3 + (phaseTwo && index % 2 ? 0.7 : 0), damage: damage * 0.85, rgb }));
    return { cast: 0.9, animation: "roar" };
  },
  orbitalStrike({ target, add, phaseTwo, rgb, damage }) {
    // Cada tiro mira onde o alvo está no momento em que a marca aparece: corra!
    const count = phaseTwo ? 8 : 6;
    for (let i = 0; i < count; i += 1) {
      add({ shape: "circle", x: target.x, y: target.y, radius: 72, warn: 0.8, delay: i * 0.38, track: target, damage: damage * 0.75, rgb });
    }
    return { cast: 0.8, animation: "roar" };
  },
};

// Golpes marcados dos elites (um por tipo).
const ELITE_SKILLS = {
  brute(enemy, target, world, add) {
    // Salto: cai onde o alvo está.
    if (Math.hypot(target.x - enemy.x, target.y - enemy.y) > 420) return null;
    const point = clampPoint(around(target, 0, 30), world, 60);
    add({ shape: "circle", ...point, radius: 78, warn: 0.95, damage: enemy.damage * 1.2, rgb: "255,200,90", owner: enemy, onStrike: "blink" });
    return 1;
  },
  spitter(enemy, target, world, add) {
    if (Math.hypot(target.x - enemy.x, target.y - enemy.y) > 520) return null;
    for (let i = 0; i < 3; i += 1) add({ shape: "circle", ...clampPoint(around(target, i === 0 ? 0 : 50, i === 0 ? 20 : 150), world), radius: 58, warn: 1.1 + i * 0.15, damage: enemy.damage * 0.8, rgb: "255,200,90" });
    return 0.6;
  },
  crawler(enemy, target, world, add) {
    const distance = Math.hypot(target.x - enemy.x, target.y - enemy.y);
    if (distance > 460 || distance < 90) return null;
    const angle = angleTo(enemy, target);
    const length = Math.min(distance + 90, 480);
    const end = clampPoint({ x: enemy.x + Math.cos(angle) * length, y: enemy.y + Math.sin(angle) * length }, world, 60);
    add({ shape: "line", x: enemy.x, y: enemy.y, angle, length: Math.hypot(end.x - enemy.x, end.y - enemy.y), width: 52, warn: 0.8, damage: enemy.damage * 1.1, rgb: "255,200,90", owner: enemy, onStrike: "dash", endX: end.x, endY: end.y });
    return 1.1;
  },
};

// Decide e solta os golpes especiais. Devolve o nome do golpe quando um começa.
export function runSpecialSkills(enemy, deltaTime, { target, world, add, summon }) {
  if (enemy.dead || enemy.isAlly || enemy.exploding || enemy.stunTimer > 0 || enemy.trappedTimer > 0 || enemy.castLock > 0) return null;
  enemy.skillTimer = (enemy.skillTimer ?? (enemy.type === "boss" ? 3 : 3 + Math.random() * 4)) - deltaTime;
  if (enemy.skillTimer > 0) return null;
  if (enemy.type === "boss") {
    const boss = BOSS_ROSTER[enemy.variant ?? 0] ?? BOSS_ROSTER[0];
    const options = boss.kit.filter(([id]) => id !== enemy.lastSkill);
    const [id, name] = options[Math.floor(Math.random() * options.length)];
    const result = ABILITIES[id]({ boss: enemy, target, world, add, summon, phaseTwo: enemy.phaseTwo, rgb: boss.rgb, damage: enemy.damage });
    enemy.lastSkill = id;
    enemy.castLock = result.cast;
    enemy.castAnimation = result.animation;
    enemy.skillTimer = enemy.phaseTwo ? random(3.2, 4.2) : random(4.6, 6);
    return name;
  }
  if (!enemy.elite) return null;
  const skill = ELITE_SKILLS[enemy.type];
  const cast = skill ? skill(enemy, target, world, add) : null;
  if (cast === null || cast === undefined) { enemy.skillTimer = 1; return null; }
  enemy.castLock = cast;
  enemy.castAnimation = "idle";
  enemy.skillTimer = random(6, 8.5);
  return null;
}
