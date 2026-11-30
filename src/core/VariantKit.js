// Variações de habilidade dos especialistas (Vanguarda, Espectro, Arquiteto e
// Égide). A habilidade padrão de cada tecla continua no SpecialistAbilitySystem;
// quando o loadout escolhe outra variação, a tecla passa a ser tratada aqui.
// O dano segue o estilo LoL (base + X% do Dano), vezes o Poder de habilidade.
import { toWire } from "../net/wire.js";
import { additive, beam, bolt, brackets, easeIn, easeOut, glow, hexPath, rgba, ring, rng, seedFrom, sparks, TAU } from "./fx.js";
import { abilityFor, normalizeLoadout, variantsFor } from "../data/loadouts.js";

const SLOT_KEYS = ["Q", "Z", "X", "C", "V"];
const COLORS = Object.freeze({ "operator-02": "255,177,77", "operator-03": "167,139,250", "operator-04": "101,234,216", "operator-05": "163,240,92" });
const LIGHT = Object.freeze({ "operator-02": "255,225,170", "operator-03": "225,215,255", "operator-04": "200,255,245", "operator-05": "225,255,195" });

// Recarga (s) de cada variação.
const COOLDOWN = Object.freeze({
  "salto-sismico": 8, "gancho-de-corrente": 7, "domo-protetor": 12, "fissura-sismica": 10, "grito-de-guerra": 16, "correntes": 15,
  "placas-de-titanio": 18, "bandeira-de-comando": 20, "terremoto": 60, "colosso": 70,
  "rolamento": 4, "veu-de-sombra": 12, "tiro-perfurante": 9, "cerca-de-laser": 12, "rajada-tripla": 18, "olho-de-aguia": 18,
  "ninho-de-atirador": 16, "fumaca-prismatica": 14, "chuva-de-precisao": 60, "bala-fantasma": 70,
  "baliza-de-retorno": 9, "arrasto-magnetico": 7, "campo-de-contencao": 13, "descarga-em-cadeia": 8, "gerador-de-escudo": 18, "overclock": 20,
  "torre-tesla": 12, "lanca-chamas": 12, "fortaleza-automatica": 60, "pulso-global": 70,
  "corrida-de-resgate": 6, "passo-protetor": 8, "dardo-curativo": 6, "escudo-bolha": 14, "raio-de-vida": 14, "santuario": 18,
  "drone-medico": 18, "capsulas-de-cura": 16, "avatar-da-egide": 70, "julgamento-solar": 60,
});

// Efeitos que duram (para o HUD mostrar a barra de "em uso"): nome do timer e duração.
const TIMED = Object.freeze({
  "placas-de-titanio": ["plates", 6], "colosso": ["colossus", 10], "veu-de-sombra": ["veil", 3], "rajada-tripla": ["triple", 6],
  "olho-de-aguia": ["eagle", 8], "overclock": ["overclock", 8], "raio-de-vida": ["lifebeam", 4], "avatar-da-egide": ["avatar", 10],
  "correntes": ["chains", 3], "chuva-de-precisao": ["volley", 1],
});

function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
function distance(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
function alive(enemy) { return enemy && !enemy.dead && !enemy.removed && !enemy.exploding && !enemy.isAlly; }
function sees(enemyManager, from, to) {
  const obstacles = enemyManager?.obstacles;
  return !obstacles || obstacles.lineClear(from, to, 0);
}
function segmentDistance(point, a, b) {
  const dx = b.x - a.x; const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared <= 0.0001) return distance(point, a);
  const t = clamp(((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared, 0, 1);
  return Math.hypot(point.x - (a.x + t * dx), point.y - (a.y + t * dy));
}
function along(point, a, b) {
  const dx = b.x - a.x; const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy || 1;
  return ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared;
}

export class VariantKit {
  #operatorId;
  #loadout;
  #defaults = {};
  #cd = { Q: 0, Z: 0, X: 0, C: 0, V: 0 };
  #max = { Q: 0, Z: 0, X: 0, C: 0, V: 0 };
  #timers = { guard: 0, plates: 0, colossus: 0, veil: 0, ambush: 0, roll: 0, triple: 0, eagle: 0, overclock: 0, lifebeam: 0, avatar: 0, chains: 0, volley: 0 };
  #zones = [];
  #units = [];
  #bolts = [];
  #tethers = [];
  #effects = [];
  #volley = null;
  #ghost = null;
  #beam = null;
  #resetRequested = false;
  #rgb;
  #light;

  constructor(operatorId, loadout = null) {
    this.#operatorId = operatorId;
    this.#rgb = COLORS[operatorId] ?? "140,230,255";
    this.#light = LIGHT[operatorId] ?? "230,250,255";
    for (const key of SLOT_KEYS) this.#defaults[key] = variantsFor(operatorId, key)[0]?.id ?? null;
    this.setLoadout(loadout);
  }

  setLoadout(loadout) { this.#loadout = normalizeLoadout(this.#operatorId, loadout); }
  get loadout() { return this.#loadout; }

  // A tecla usa uma variação (e não a habilidade padrão do operador)?
  handles(key) { return this.#loadout[key] !== this.#defaults[key]; }

  // ---------- Modificadores lidos pelo sistema do operador ----------

  get speedMultiplier() { return (this.#timers.plates > 0 ? 1.15 : 1) * (this.#timers.veil > 0 ? 1.3 : 1); }
  get invulnerable() { return this.#timers.guard > 0; }
  get knockbackImmune() { return this.#timers.plates > 0 || this.#timers.colossus > 0; }
  get cooldownBoost() { return this.#timers.overclock > 0 ? 1.5 : 1; }
  get weaponHealMultiplier() { return this.#timers.avatar > 0 ? 2 : 1; }
  get veiled() { return this.#timers.veil > 0; }

  weaponModifiers(player) {
    const nest = player && this.#units.some((unit) => unit.kind === "nest" && distance(unit, player) <= unit.radius);
    return {
      damage: (this.#timers.colossus > 0 ? 2 : 1) * (this.#timers.ambush > 0 ? 2 : 1) * (this.#timers.roll > 0 ? 1.5 : 1)
        * (this.#timers.overclock > 0 ? 1.5 : 1) * (nest ? 1.6 : 1),
      critChance: (this.#timers.roll > 0 ? 1 : 0) + (this.#timers.eagle > 0 ? 0.4 : 0),
      range: (this.#timers.eagle > 0 ? 1.4 : 1) * (nest ? 1.3 : 1),
      multishot: this.#timers.triple > 0 ? 2 : 0,
    };
  }

  // Pulso Global zera as recargas das habilidades padrão também (o operador lê isto).
  takeResetRequest() {
    const requested = this.#resetRequested;
    this.#resetRequested = false;
    return requested;
  }

  // ---------- Uso ----------

  // c: { player, enemyManager, world, mouse, squad, damage(enemy, amount), heal(target, amount, popup), ad(base, ratio), shake(strength, duration) }
  cast(key, c) {
    if (!this.handles(key)) return false;
    const variant = this.#loadout[key];
    const recall = variant === "baliza-de-retorno";
    if (this.#cd[key] > 0 && !(recall && this.#units.some((unit) => unit.kind === "recall"))) return false;
    const action = this.#actions[variant];
    if (!action) return false;
    const result = action(c, key);
    if (result === false) return false;
    if (result !== "no-cooldown") this.#startCooldown(key, COOLDOWN[variant] ?? 10);
    return true;
  }

  #startCooldown(key, seconds) {
    this.#cd[key] = seconds;
    this.#max[key] = seconds;
  }

  #aim(player, mouse) {
    if (mouse) {
      const dx = mouse.x - player.x; const dy = mouse.y - player.y;
      if (Math.hypot(dx, dy) > 0.001) return Math.atan2(dy, dx);
    }
    return player.facingAngle ?? 0;
  }

  #reach(player, mouse, max) {
    return mouse ? Math.min(max, Math.hypot(mouse.x - player.x, mouse.y - player.y)) : max;
  }

  // Ponto na direção da mira, parando na primeira parede.
  #pointAt(c, max, from = c.player) {
    const angle = this.#aim(c.player, c.mouse);
    const length = this.#reach(c.player, c.mouse, max);
    let point = {
      x: clamp(from.x + Math.cos(angle) * length, 10, c.world.width - 10),
      y: clamp(from.y + Math.sin(angle) * length, 10, c.world.height - 10),
    };
    if (c.enemyManager?.obstacles) point = c.enemyManager.obstacles.lastClearPoint(from, point, 8);
    return point;
  }

  #travel(c, angle, length, throughWalls = false) {
    const { player, world, enemyManager } = c;
    const start = { x: player.x, y: player.y };
    let end = {
      x: clamp(start.x + Math.cos(angle) * length, player.radius, world.width - player.radius),
      y: clamp(start.y + Math.sin(angle) * length, player.radius, world.height - player.radius),
    };
    const obstacles = enemyManager?.obstacles;
    if (obstacles && !throughWalls) {
      end = obstacles.lastClearPoint(start, end, 8);
      obstacles.resolveCircle(end, player.radius);
    }
    player.x = end.x;
    player.y = end.y;
    return { start, end };
  }

  #enemies(c) { return (c.enemyManager?.targets ?? []).filter(alive); }

  #allies(c) {
    const players = (c.squad ?? []).map((member) => member.player ?? member).filter(Boolean);
    if (!players.includes(c.player)) players.push(c.player);
    return players.filter((player) => player.health > 0);
  }

  // Dano em área com efeitos opcionais. Devolve quantos inimigos acertou.
  #area(c, x, y, radius, amount, { stun = 0, chill = null, push = 0, burn = 0 } = {}) {
    let hits = 0;
    for (const enemy of this.#enemies(c)) {
      const d = Math.hypot(enemy.x - x, enemy.y - y);
      if (d > radius + enemy.radius || !sees(c.enemyManager, { x, y }, enemy)) continue;
      if (amount > 0) c.damage(enemy, amount);
      if (stun > 0) enemy.applyStun?.(stun);
      if (chill) enemy.applyChill?.(chill[0], chill[1]);
      if (burn > 0) enemy.applyBurn?.(burn, 2, c.owner, "fire");
      if (push > 0) this.#push(c, enemy, d > 0.001 ? Math.atan2(enemy.y - y, enemy.x - x) : Math.random() * TAU, push);
      hits += 1;
    }
    return hits;
  }

  #line(c, a, b, width, amount, { stun = 0, chill = null } = {}) {
    const hit = [];
    for (const enemy of this.#enemies(c)) {
      if (segmentDistance(enemy, a, b) > width / 2 + enemy.radius) continue;
      if (amount > 0) c.damage(enemy, amount);
      if (stun > 0) enemy.applyStun?.(stun);
      if (chill) enemy.applyChill?.(chill[0], chill[1]);
      hit.push(enemy);
    }
    return hit;
  }

  #push(c, enemy, angle, amount) {
    if (enemy.type === "boss") amount *= 0.25;
    enemy.x = clamp(enemy.x + Math.cos(angle) * amount, enemy.radius, c.world.width - enemy.radius);
    enemy.y = clamp(enemy.y + Math.sin(angle) * amount, enemy.radius, c.world.height - enemy.radius);
    c.enemyManager?.obstacles?.resolveCircle(enemy, enemy.radius);
  }

  #nearest(c, from, range, exclude = null) {
    let best = null; let bestDistance = range;
    for (const enemy of this.#enemies(c)) {
      if (exclude?.has(enemy)) continue;
      const d = distance(enemy, from);
      if (d < bestDistance && sees(c.enemyManager, from, enemy)) { best = enemy; bestDistance = d; }
    }
    return best;
  }

  #mostInjured(c, from, range, { includeSelf = true } = {}) {
    let best = null; let lowest = 1;
    for (const ally of this.#allies(c)) {
      if (!includeSelf && ally === c.player) continue;
      if (distance(ally, from) > range) continue;
      const ratio = ally.health / Math.max(1, ally.maxHealth);
      if (ratio < lowest) { lowest = ratio; best = ally; }
    }
    return best;
  }

  #fx(effect) {
    if (this.#effects.length < 140) this.#effects.push({ age: 0, ...effect });
  }

  // ---------- As variações ----------

  #actions = {
    // ===== Vanguarda =====
    "salto-sismico": (c) => {
      const angle = this.#aim(c.player, c.mouse);
      const { start, end } = this.#travel(c, angle, this.#reach(c.player, c.mouse, 240));
      this.#area(c, end.x, end.y, 120, c.ad(4, 0.5), { stun: 0.6, push: 60 });
      this.#fx({ type: "leap", x1: start.x, y1: start.y, x2: end.x, y2: end.y, duration: 0.35 });
      this.#fx({ type: "slam", x: end.x, y: end.y, radius: 120, duration: 0.55 });
      c.shake(6, 0.28);
    },
    "gancho-de-corrente": (c) => {
      const { player } = c;
      const angle = this.#aim(player, c.mouse);
      const dir = { x: Math.cos(angle), y: Math.sin(angle) };
      const tip = this.#pointAt(c, 320);
      let target = null; let best = Infinity;
      for (const enemy of this.#enemies(c)) {
        if (segmentDistance(enemy, player, tip) > enemy.radius + 18) continue;
        const t = along(enemy, player, tip);
        if (t >= 0 && t < best) { best = t; target = enemy; }
      }
      const hook = target ? { x: target.x, y: target.y } : tip;
      const pull = Math.max(0, distance(player, hook) - (target ? target.radius + player.radius + 6 : 0));
      this.#travel(c, angle, pull);
      if (target) { c.damage(target, c.ad(5, 0.6)); target.applyStun?.(1); }
      this.#fx({ type: "chain", x1: hook.x, y1: hook.y, x2: player.x, y2: player.y, hit: Boolean(target), duration: 0.4 });
      void dir;
      c.shake(target ? 4 : 2, 0.16);
    },
    "domo-protetor": (c, key) => {
      this.#zones.push({ kind: "dome", slot: key, x: c.player.x, y: c.player.y, radius: 120, age: 0, duration: 4, blockShots: true, guard: 0.6 });
      c.shake(2, 0.12);
    },
    "fissura-sismica": (c, key) => {
      const a = { x: c.player.x, y: c.player.y };
      const b = this.#pointAt(c, 360);
      this.#line(c, a, b, 50, c.ad(4, 0.6), { stun: 1 });
      this.#zones.push({ kind: "crack", slot: key, line: { x1: a.x, y1: a.y, x2: b.x, y2: b.y }, width: 50, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, radius: 0, age: 0, duration: 3, slow: 0.5 });
      c.shake(5, 0.25);
    },
    "grito-de-guerra": (c) => {
      let taunted = 0;
      for (const enemy of this.#enemies(c)) {
        if (distance(enemy, c.player) > 300 + enemy.radius) continue;
        enemy.setTaunt?.(c.player, 3);
        taunted += 1;
      }
      if (taunted) c.player.addShield?.(c.ad(2, 0.2) * Math.min(8, taunted));
      this.#fx({ type: "shout", x: c.player.x, y: c.player.y, radius: 300, duration: 0.6 });
      c.shake(3, 0.2);
    },
    "correntes": (c) => {
      const picked = this.#enemies(c)
        .filter((enemy) => distance(enemy, c.player) <= 260 + enemy.radius && sees(c.enemyManager, c.player, enemy))
        .sort((a, b) => distance(a, c.player) - distance(b, c.player)).slice(0, 4);
      if (!picked.length) return false;
      this.#tethers = picked.map((enemy) => ({ enemy, x: enemy.x, y: enemy.y }));
      this.#timers.chains = 3;
      c.shake(2, 0.12);
    },
    "placas-de-titanio": (c) => {
      c.player.addShield?.(c.ad(10, 1));
      this.#timers.plates = 6;
      this.#fx({ type: "plates", x: c.player.x, y: c.player.y, duration: 0.5 });
      c.shake(2, 0.12);
    },
    "bandeira-de-comando": (c, key) => {
      this.#zones.push({ kind: "banner", slot: key, x: c.player.x, y: c.player.y, radius: 220, age: 0, duration: 10, shieldPs: 2, slow: 0.3 });
      c.shake(2, 0.12);
    },
    "terremoto": (c, key) => {
      this.#zones.push({ kind: "quake", slot: key, follow: true, x: c.player.x, y: c.player.y, radius: 280, age: 0, duration: 4, tick: 0 });
      c.shake(4, 0.2);
    },
    "colosso": (c) => {
      this.#timers.colossus = 10;
      this.#fx({ type: "slam", x: c.player.x, y: c.player.y, radius: 90, duration: 0.5 });
      c.shake(6, 0.3);
    },

    // ===== Espectro =====
    "rolamento": (c) => {
      const lead = c.player.cameraLead ?? { x: 0, y: 0 };
      const angle = Math.hypot(lead.x, lead.y) > 4 ? Math.atan2(lead.y, lead.x) : this.#aim(c.player, c.mouse) + Math.PI;
      const { start, end } = this.#travel(c, angle, 150);
      this.#timers.guard = 0.3;
      this.#timers.roll = 1.5;
      this.#fx({ type: "roll", x1: start.x, y1: start.y, x2: end.x, y2: end.y, duration: 0.35 });
      c.shake(1.5, 0.1);
    },
    "veu-de-sombra": (c) => {
      this.#timers.veil = 3;
      this.#ghost = { x: c.player.x, y: c.player.y, radius: 14 };
      this.#fx({ type: "puff", x: c.player.x, y: c.player.y, radius: 60, duration: 0.6 });
      c.shake(1.5, 0.1);
    },
    "tiro-perfurante": (c) => {
      const a = { x: c.player.x, y: c.player.y };
      const angle = this.#aim(c.player, c.mouse);
      let b = { x: a.x + Math.cos(angle) * 700, y: a.y + Math.sin(angle) * 700 };
      if (c.enemyManager?.obstacles) b = c.enemyManager.obstacles.lastClearPoint(a, b, 10);
      this.#line(c, a, b, 30, c.ad(8, 1.2), { stun: 0.3 });
      this.#fx({ type: "rail", x1: a.x, y1: a.y, x2: b.x, y2: b.y, width: 10, duration: 0.45 });
      c.shake(4, 0.18);
    },
    "cerca-de-laser": (c, key) => {
      const a = { x: c.player.x, y: c.player.y };
      const b = this.#pointAt(c, 320);
      if (distance(a, b) < 40) return false;
      this.#zones.push({ kind: "fence", slot: key, line: { x1: a.x, y1: a.y, x2: b.x, y2: b.y }, width: 26, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, radius: 0, age: 0, duration: 6, dps: [3, 0.4], slow: 0.5 });
      c.shake(1.5, 0.1);
    },
    "rajada-tripla": () => { this.#timers.triple = 6; },
    "olho-de-aguia": (c) => { this.#timers.eagle = 8; this.#fx({ type: "focus-ring", x: c.player.x, y: c.player.y, duration: 0.5 }); },
    "ninho-de-atirador": (c, key) => {
      this.#units = this.#units.filter((unit) => unit.kind !== "nest");
      this.#units.push({ kind: "nest", slot: key, x: c.player.x, y: c.player.y, radius: 70, age: 0, duration: 10 });
    },
    "fumaca-prismatica": (c, key) => {
      const point = this.#pointAt(c, 420);
      this.#zones.push({ kind: "smoke", slot: key, x: point.x, y: point.y, radius: 140, age: 0, duration: 5, slow: 0.4, dps: [1, 0.1], blockShots: true });
      c.shake(1.5, 0.1);
    },
    "chuva-de-precisao": (c) => {
      const targets = this.#enemies(c)
        .filter((enemy) => distance(enemy, c.player) <= 650 && sees(c.enemyManager, c.player, enemy))
        .sort((a, b) => b.health - a.health).slice(0, 8);
      if (!targets.length) return false;
      this.#volley = { timer: 1, targets, marks: targets.map((enemy) => ({ x: enemy.x, y: enemy.y })) };
      this.#timers.volley = 1;
    },
    "bala-fantasma": (c) => {
      const a = { x: c.player.x, y: c.player.y };
      const angle = this.#aim(c.player, c.mouse);
      const b = { x: clamp(a.x + Math.cos(angle) * 1400, 0, c.world.width), y: clamp(a.y + Math.sin(angle) * 1400, 0, c.world.height) };
      for (const enemy of this.#line(c, a, b, 60, c.ad(20, 2.5))) {
        if (alive(enemy) && enemy.type !== "boss" && enemy.health < enemy.maxHealth * 0.15) c.damage(enemy, enemy.health * 10 + 1, { raw: true });
      }
      this.#fx({ type: "rail", x1: a.x, y1: a.y, x2: b.x, y2: b.y, width: 30, big: true, duration: 0.7 });
      c.shake(9, 0.4);
    },

    // ===== Arquiteto =====
    "baliza-de-retorno": (c, key) => {
      const beacon = this.#units.find((unit) => unit.kind === "recall");
      if (!beacon) {
        this.#units.push({ kind: "recall", slot: key, x: c.player.x, y: c.player.y, age: 0, duration: 10 });
        this.#cd[key] = 0.3;
        this.#max[key] = 0.3;
        return "no-cooldown";
      }
      const from = { x: c.player.x, y: c.player.y };
      this.#area(c, from.x, from.y, 90, c.ad(3, 0.4), { stun: 0.4 });
      c.player.x = beacon.x; c.player.y = beacon.y;
      this.#units = this.#units.filter((unit) => unit !== beacon);
      this.#fx({ type: "zapburst", x: from.x, y: from.y, radius: 90, duration: 0.45 });
      this.#fx({ type: "warp", x1: from.x, y1: from.y, x2: beacon.x, y2: beacon.y, duration: 0.45 });
      c.shake(3, 0.15);
    },
    "arrasto-magnetico": (c) => {
      const angle = this.#aim(c.player, c.mouse);
      const { start, end } = this.#travel(c, angle, 200);
      const dragged = [];
      for (const enemy of this.#enemies(c)) {
        if (segmentDistance(enemy, start, end) > 70 + enemy.radius) continue;
        if (enemy.type !== "boss") {
          const spot = Math.random() * TAU; const gap = 40 + Math.random() * 30;
          dragged.push({ x: enemy.x, y: enemy.y });
          enemy.x = clamp(end.x + Math.cos(spot) * gap, enemy.radius, c.world.width - enemy.radius);
          enemy.y = clamp(end.y + Math.sin(spot) * gap, enemy.radius, c.world.height - enemy.radius);
          c.enemyManager?.obstacles?.resolveCircle(enemy, enemy.radius);
        }
        c.damage(enemy, c.ad(2, 0.3));
        enemy.applyStun?.(0.3);
      }
      this.#fx({ type: "drag", x1: start.x, y1: start.y, x2: end.x, y2: end.y, lines: dragged.slice(0, 10), duration: 0.5 });
      c.shake(4, 0.18);
    },
    "campo-de-contencao": (c, key) => {
      const point = this.#pointAt(c, 360);
      this.#zones.push({ kind: "contain", slot: key, x: point.x, y: point.y, radius: 120, age: 0, duration: 4, dps: [1, 0.2], bound: true, held: [] });
      c.shake(2, 0.12);
    },
    "descarga-em-cadeia": (c) => {
      const hit = new Set();
      const points = [{ x: c.player.x, y: c.player.y }];
      let from = c.player;
      let target = this.#nearest(c, c.player, 240);
      for (let jump = 0; target && jump < 6; jump += 1) {
        hit.add(target);
        c.damage(target, c.ad(4, 0.5) * Math.pow(0.85, jump));
        target.applyStun?.(0.4);
        points.push({ x: target.x, y: target.y });
        from = target;
        target = this.#nearest(c, from, 160, hit);
      }
      if (points.length < 2) return false;
      this.#fx({ type: "chainzap", points, duration: 0.4 });
      c.shake(3, 0.14);
    },
    "gerador-de-escudo": (c, key) => {
      this.#units = this.#units.filter((unit) => unit.kind !== "generator");
      this.#units.push({ kind: "generator", slot: key, x: c.player.x, y: c.player.y, age: 0, duration: 8, timer: 1 });
    },
    "overclock": (c) => { this.#timers.overclock = 8; this.#fx({ type: "focus-ring", x: c.player.x, y: c.player.y, duration: 0.5 }); },
    "torre-tesla": (c, key) => {
      this.#units = this.#units.filter((unit) => unit.kind !== "tesla");
      this.#units.push({ kind: "tesla", slot: key, x: c.player.x, y: c.player.y, age: 0, duration: 14, timer: 0.4 });
    },
    "lanca-chamas": (c, key) => {
      this.#units = this.#units.filter((unit) => unit.kind !== "flamer");
      this.#units.push({ kind: "flamer", slot: key, x: c.player.x, y: c.player.y, age: 0, duration: 12, timer: 0, radius: 130 });
    },
    "fortaleza-automatica": (c, key) => {
      this.#units = this.#units.filter((unit) => unit.kind !== "autoturret");
      [[-80, -50], [80, -50], [-80, 55], [80, 55]].forEach(([dx, dy], index) => {
        const spot = { x: clamp(c.player.x + dx, 20, c.world.width - 20), y: clamp(c.player.y + dy, 20, c.world.height - 20) };
        c.enemyManager?.obstacles?.resolveCircle(spot, 16);
        this.#units.push({ kind: "autoturret", slot: key, x: spot.x, y: spot.y, age: 0, duration: 12, timer: 0.1 * index, angle: 0 });
      });
      c.shake(4, 0.2);
    },
    "pulso-global": (c) => {
      for (const enemy of this.#enemies(c)) {
        if (distance(enemy, c.player) > 650) continue;
        c.damage(enemy, c.ad(6, 0.8));
        enemy.applyStun?.(2.5);
        enemy.disableRanged?.(5);
      }
      for (const key of ["Q", "Z", "X", "C"]) this.#cd[key] = 0;
      this.#resetRequested = true;
      this.#fx({ type: "global", x: c.player.x, y: c.player.y, radius: 650, duration: 0.9 });
      c.shake(10, 0.45);
    },

    // ===== Égide =====
    "corrida-de-resgate": (c) => {
      const angle = this.#aim(c.player, c.mouse);
      const { start, end } = this.#travel(c, angle, 220);
      for (const ally of this.#allies(c)) {
        if (ally !== c.player && segmentDistance(ally, start, end) > 80) continue;
        c.heal(ally, ally.maxHealth * 0.1, true);
        ally.addShield?.(8);
      }
      const side = angle + Math.PI / 2;
      for (const enemy of this.#enemies(c)) {
        if (segmentDistance(enemy, start, end) > 50 + enemy.radius) continue;
        const cross = (end.x - start.x) * (enemy.y - start.y) - (end.y - start.y) * (enemy.x - start.x);
        this.#push(c, enemy, cross >= 0 ? side : side + Math.PI, 90);
      }
      this.#fx({ type: "rescue", x1: start.x, y1: start.y, x2: end.x, y2: end.y, duration: 0.5 });
      c.shake(2, 0.12);
    },
    "passo-protetor": (c, key) => {
      const angle = this.#aim(c.player, c.mouse);
      const { start, end } = this.#travel(c, angle, this.#reach(c.player, c.mouse, 180));
      this.#zones.push({ kind: "nanocloud", slot: key, x: start.x, y: start.y, radius: 110, age: 0, duration: 4, healPct: 0.03 });
      this.#fx({ type: "leap", x1: start.x, y1: start.y, x2: end.x, y2: end.y, duration: 0.35 });
    },
    "dardo-curativo": (c) => {
      const angle = this.#aim(c.player, c.mouse);
      this.#bolts.push({ kind: "dart", x: c.player.x, y: c.player.y - 8, vx: Math.cos(angle) * 900, vy: Math.sin(angle) * 900, travel: 0, range: 520, owner: c.player });
    },
    "escudo-bolha": (c) => {
      const amount = c.ad(8, 0.6);
      for (const ally of this.#allies(c)) {
        if (distance(ally, c.player) > 260) continue;
        ally.addEmergencyShield?.(amount, 4);
        this.#fx({ type: "bubble", x: ally.x, y: ally.y, target: ally === c.player ? null : ally, duration: 0.6 });
      }
      c.shake(1.5, 0.1);
    },
    "raio-de-vida": () => { this.#timers.lifebeam = 4; },
    "santuario": (c, key) => {
      this.#zones.push({ kind: "sanctuary", slot: key, x: c.player.x, y: c.player.y, radius: 150, age: 0, duration: 5, guard: 0.5, pushOut: true });
      c.shake(2, 0.12);
    },
    "drone-medico": (c, key) => {
      this.#units = this.#units.filter((unit) => unit.kind !== "medic");
      this.#units.push({ kind: "medic", slot: key, follow: true, x: c.player.x, y: c.player.y, age: 0, duration: 12, timer: 0.5, angle: 0 });
    },
    "capsulas-de-cura": (c, key) => {
      this.#units = this.#units.filter((unit) => unit.kind !== "pod");
      for (let i = 0; i < 3; i += 1) {
        const angle = (i / 3) * TAU - Math.PI / 2;
        const spot = { x: clamp(c.player.x + Math.cos(angle) * 90, 20, c.world.width - 20), y: clamp(c.player.y + Math.sin(angle) * 90, 20, c.world.height - 20) };
        c.enemyManager?.obstacles?.resolveCircle(spot, 12);
        this.#units.push({ kind: "pod", slot: key, x: spot.x, y: spot.y, age: 0, duration: 15 });
      }
    },
    "avatar-da-egide": (c, key) => {
      this.#timers.avatar = 10;
      this.#zones.push({ kind: "avatar", slot: key, follow: true, x: c.player.x, y: c.player.y, radius: 300, age: 0, duration: 10, healPct: 0.04, guard: 0.7 });
      c.shake(5, 0.25);
    },
    "julgamento-solar": (c, key) => {
      const point = this.#pointAt(c, 450);
      this.#zones.push({ kind: "solar", slot: key, x: point.x, y: point.y, radius: 170, age: 0, duration: 3, dps: [6, 0.7], healPct: 0.08 });
      c.shake(6, 0.3);
    },
  };

  // ---------- Atualização (anfitrião) ----------

  update(c, dt) {
    const rate = (c.cooldownRate ?? 1) * this.cooldownBoost;
    for (const key of SLOT_KEYS) this.#cd[key] = Math.max(0, this.#cd[key] - dt * rate);
    const wasVeiled = this.#timers.veil > 0;
    for (const key of Object.keys(this.#timers)) this.#timers[key] = Math.max(0, this.#timers[key] - dt);
    for (const effect of this.#effects) effect.age += dt;
    this.#effects = this.#effects.filter((effect) => effect.age < effect.duration);
    const { player } = c;

    // Véu de Sombra: os inimigos vão até onde você estava; ao reaparecer, tiro forte.
    if (this.#timers.veil > 0 && this.#ghost) {
      for (const enemy of this.#enemies(c)) if (distance(enemy, player) < 800) enemy.setTaunt?.(this.#ghost, 0.3);
    } else if (wasVeiled) {
      this.#ghost = null;
      this.#timers.ambush = 1.5;
      this.#fx({ type: "puff", x: player.x, y: player.y, radius: 50, duration: 0.5 });
    }
    // Placas e Colosso: menos dano recebido enquanto duram.
    if (this.#timers.plates > 0) player.guard?.(0.8, 0.2);
    if (this.#timers.colossus > 0) {
      player.guard?.(0.5, 0.2);
      for (const enemy of this.#enemies(c)) {
        const d = distance(enemy, player);
        if (d > player.radius + enemy.radius + 30) continue;
        c.damage(enemy, c.ad(3, 0.3) * dt);
        this.#push(c, enemy, Math.atan2(enemy.y - player.y, enemy.x - player.x), 90 * dt);
      }
    }
    this.#updateZones(c, dt);
    this.#updateUnits(c, dt);
    this.#updateBolts(c, dt);
    this.#updateTethers(c, dt);
    this.#updateVolley(c, dt);
    this.#updateLifeBeam(c, dt);
  }

  #updateZones(c, dt) {
    const { player } = c;
    for (const zone of this.#zones) {
      zone.age += dt;
      if (zone.follow) { zone.x = player.x; zone.y = player.y; }
      const line = zone.line ? { a: { x: zone.line.x1, y: zone.line.y1 }, b: { x: zone.line.x2, y: zone.line.y2 } } : null;
      const inside = (entity, pad = 0) => (line ? segmentDistance(entity, line.a, line.b) <= zone.width / 2 + pad : distance(entity, zone) <= zone.radius + pad);
      if (zone.blockShots) c.enemyManager?.clearProjectilesIn?.(zone.x, zone.y, zone.radius);
      for (const enemy of this.#enemies(c)) {
        if (zone.bound) {
          if (!zone.held.includes(enemy) && distance(enemy, zone) <= zone.radius) zone.held.push(enemy);
          if (zone.held.includes(enemy)) {
            const d = distance(enemy, zone); const limit = Math.max(4, zone.radius - enemy.radius);
            if (d > limit) { const a = Math.atan2(enemy.y - zone.y, enemy.x - zone.x); enemy.x = zone.x + Math.cos(a) * limit; enemy.y = zone.y + Math.sin(a) * limit; }
          }
        }
        if (zone.pushOut && distance(enemy, zone) < zone.radius + enemy.radius) {
          const a = Math.atan2(enemy.y - zone.y, enemy.x - zone.x) || Math.random() * TAU;
          enemy.x = zone.x + Math.cos(a) * (zone.radius + enemy.radius + 2);
          enemy.y = zone.y + Math.sin(a) * (zone.radius + enemy.radius + 2);
          c.enemyManager?.obstacles?.resolveCircle(enemy, enemy.radius);
        }
        if (!inside(enemy, enemy.radius)) continue;
        if (zone.dps) c.damage(enemy, c.ad(zone.dps[0], zone.dps[1]) * dt);
        if (zone.slow) enemy.applyChill?.(zone.slow, 0.3);
      }
      for (const ally of this.#allies(c)) {
        if (!inside(ally)) continue;
        if (zone.healPct) c.heal(ally, ally.maxHealth * zone.healPct * dt, false);
        if (zone.shieldPs) ally.addShield?.(zone.shieldPs * dt);
        if (zone.guard) ally.guard?.(zone.guard, 0.2);
      }
      if (zone.kind === "quake") {
        zone.tick -= dt;
        if (zone.tick <= 0 && zone.age < zone.duration) {
          zone.tick += 0.4;
          this.#area(c, zone.x, zone.y, zone.radius, c.ad(2, 0.3), { stun: 0.3 });
          this.#fx({ type: "slam", x: zone.x, y: zone.y, radius: zone.radius * (0.55 + Math.random() * 0.45), soft: true, duration: 0.4 });
          c.shake(3, 0.14);
        }
        if (zone.age >= zone.duration) {
          this.#area(c, zone.x, zone.y, zone.radius, c.ad(10, 1), { stun: 0.6, push: 80 });
          this.#fx({ type: "slam", x: zone.x, y: zone.y, radius: zone.radius, duration: 0.7 });
          c.shake(9, 0.4);
        }
      }
    }
    this.#zones = this.#zones.filter((zone) => zone.age < zone.duration);
  }

  #updateUnits(c, dt) {
    const { player } = c;
    for (const unit of this.#units) {
      unit.age += dt;
      if (unit.follow) {
        unit.angle = (unit.angle + dt * 2.4) % TAU;
        unit.x = player.x + Math.cos(unit.angle) * 34;
        unit.y = player.y + Math.sin(unit.angle) * 20 - 34;
      }
      unit.timer = (unit.timer ?? 0) - dt;
      if (unit.kind === "generator") {
        c.enemyManager?.clearProjectilesIn?.(unit.x, unit.y, 90);
        if (unit.timer <= 0) {
          unit.timer += 1;
          for (const ally of this.#allies(c)) if (distance(ally, unit) <= 160) ally.addShield?.(3);
          this.#fx({ type: "pulse-ring", x: unit.x, y: unit.y, radius: 160, duration: 0.5 });
        }
      } else if (unit.kind === "tesla" && unit.timer <= 0) {
        unit.timer += 0.8;
        const hit = new Set();
        for (let i = 0; i < 3; i += 1) {
          const target = this.#nearest(c, unit, 200, hit);
          if (!target) break;
          hit.add(target);
          c.damage(target, c.ad(2, 0.25));
          target.applyStun?.(0.2);
          this.#fx({ type: "zap", x1: unit.x, y1: unit.y - 30, x2: target.x, y2: target.y, duration: 0.2 });
        }
      } else if (unit.kind === "flamer") {
        for (const enemy of this.#enemies(c)) {
          if (distance(enemy, unit) > unit.radius + enemy.radius) continue;
          c.damage(enemy, c.ad(2, 0.3) * dt);
          if (unit.timer <= 0) enemy.applyBurn?.(c.ad(1, 0.1) * (c.power ?? 1), 2, c.owner, "fire");
        }
        if (unit.timer <= 0) unit.timer += 0.5;
      } else if (unit.kind === "autoturret" && unit.timer <= 0) {
        unit.timer += 0.4;
        const target = this.#nearest(c, unit, 300);
        if (target) {
          unit.angle = Math.atan2(target.y - unit.y, target.x - unit.x);
          c.damage(target, c.ad(1, 0.15));
          this.#fx({ type: "tracer", x1: unit.x + Math.cos(unit.angle) * 14, y1: unit.y - 10 + Math.sin(unit.angle) * 14, x2: target.x, y2: target.y, duration: 0.12 });
        }
      } else if (unit.kind === "medic" && unit.timer <= 0) {
        unit.timer += 1;
        const target = this.#mostInjured(c, unit, 220);
        if (target && target.health < target.maxHealth) {
          c.heal(target, target.maxHealth * 0.04, true);
          this.#fx({ type: "healbeam", x1: unit.x, y1: unit.y, x2: target.x, y2: target.y - 10, duration: 0.35 });
        }
      } else if (unit.kind === "pod") {
        const taker = this.#allies(c).find((ally) => ally.health < ally.maxHealth && distance(ally, unit) <= ally.radius + 14);
        if (taker) {
          c.heal(taker, taker.maxHealth * 0.15, true);
          unit.age = unit.duration;
          this.#fx({ type: "pulse-ring", x: unit.x, y: unit.y, radius: 50, duration: 0.45 });
        }
      } else if (unit.kind === "recall" && unit.age >= unit.duration) {
        // Baliza esquecida: some e a recarga começa.
        this.#startCooldown(unit.slot, COOLDOWN["baliza-de-retorno"]);
      }
    }
    this.#units = this.#units.filter((unit) => unit.age < unit.duration);
  }

  // Dardo Curativo: cura o primeiro aliado ou fere o primeiro inimigo no caminho.
  #updateBolts(c, dt) {
    for (const dart of this.#bolts) {
      const step = Math.hypot(dart.vx, dart.vy) * dt;
      dart.x += dart.vx * dt; dart.y += dart.vy * dt; dart.travel += step;
      const ally = this.#allies(c).find((other) => other !== c.player && distance(other, dart) <= other.radius + 10);
      const enemy = ally ? null : this.#enemies(c).find((other) => distance(other, dart) <= other.radius + 6);
      const blocked = c.enemyManager?.obstacles?.pointBlocked?.(dart.x, dart.y);
      if (ally) {
        c.heal(ally, ally.maxHealth * 0.3, true);
        dart.healed = true;
      } else if (enemy) {
        c.damage(enemy, c.ad(3, 0.5));
        enemy.applyChill?.(0.4, 2);
      }
      if (ally || enemy || blocked || dart.travel >= dart.range) {
        dart.done = true;
        if (!dart.healed) c.heal(c.player, c.player.maxHealth * 0.1, true);
        this.#fx({ type: "pulse-ring", x: dart.x, y: dart.y, radius: ally ? 46 : 36, duration: 0.35 });
      }
    }
    this.#bolts = this.#bolts.filter((dart) => !dart.done);
  }

  // Correntes: os presos não se afastam mais que 130 e levam dano; no fim, choque.
  #updateTethers(c, dt) {
    if (!this.#tethers.length) return;
    const { player } = c;
    for (const tether of this.#tethers) {
      const enemy = tether.enemy;
      if (!alive(enemy)) { tether.gone = true; continue; }
      const d = distance(enemy, player);
      if (d > 130) {
        const a = Math.atan2(enemy.y - player.y, enemy.x - player.x);
        enemy.x = player.x + Math.cos(a) * 130; enemy.y = player.y + Math.sin(a) * 130;
      }
      c.damage(enemy, c.ad(2, 0.2) * dt);
      tether.x = enemy.x; tether.y = enemy.y;
    }
    if (this.#timers.chains <= 0) {
      for (const tether of this.#tethers) {
        if (!tether.gone && alive(tether.enemy)) { c.damage(tether.enemy, c.ad(4, 0.4)); tether.enemy.applyStun?.(0.5); }
        this.#fx({ type: "zapburst", x: tether.x, y: tether.y, radius: 40, duration: 0.35 });
      }
      this.#tethers = [];
      c.shake(3, 0.15);
      return;
    }
    this.#tethers = this.#tethers.filter((tether) => !tether.gone);
  }

  // Chuva de Precisão: 1 s de mira e depois os tiros.
  #updateVolley(c, dt) {
    const volley = this.#volley;
    if (!volley) return;
    volley.timer -= dt;
    volley.marks = volley.targets.map((enemy) => ({ x: enemy.x, y: enemy.y, gone: !alive(enemy) }));
    if (volley.timer > 0) return;
    for (const enemy of volley.targets) {
      if (!alive(enemy)) continue;
      c.damage(enemy, c.ad(6, 0.7));
      this.#fx({ type: "rail", x1: c.player.x, y1: c.player.y, x2: enemy.x, y2: enemy.y, width: 4, duration: 0.3 });
    }
    this.#volley = null;
    c.shake(6, 0.3);
  }

  // Raio de Vida: cura o aliado mais ferido; sem ninguém ferido, drena um inimigo.
  #updateLifeBeam(c, dt) {
    if (this.#timers.lifebeam <= 0) { this.#beam = null; return; }
    const { player } = c;
    const ally = this.#mostInjured(c, player, 300, { includeSelf: false });
    if (ally && ally.health < ally.maxHealth) {
      c.heal(ally, ally.maxHealth * 0.05 * dt, false);
      this.#beam = { x: ally.x, y: ally.y - 10, mode: "heal" };
      return;
    }
    const enemy = this.#nearest(c, player, 300);
    if (enemy) {
      const amount = c.ad(3, 0.4) * dt;
      c.damage(enemy, amount);
      c.heal(player, amount * 0.5, false);
      this.#beam = { x: enemy.x, y: enemy.y, mode: "drain" };
    } else this.#beam = null;
  }

  // ---------- HUD ----------

  slot(key) {
    const variant = this.#loadout[key];
    const data = abilityFor(this.#operatorId, key, variant);
    const cooldown = this.#cd[key];
    const result = {
      key, variant, label: data?.short ?? data?.name ?? key, ready: cooldown <= 0, cooldown,
      maxCooldown: this.#max[key] || COOLDOWN[variant] || 0, active: 0, activeMax: 0, status: null,
    };
    const timed = TIMED[variant];
    if (timed) { result.active = this.#timers[timed[0]]; result.activeMax = timed[1]; }
    const owned = [...this.#zones, ...this.#units].filter((item) => item.slot === key);
    if (owned.length) {
      const longest = owned.reduce((best, item) => (item.duration - item.age > best.duration - best.age ? item : best));
      result.active = Math.max(0, longest.duration - longest.age);
      result.activeMax = longest.duration;
    }
    if (variant === "baliza-de-retorno" && owned.length) { result.ready = true; result.cooldown = 0; result.status = "VOLTAR"; }
    if (variant === "capsulas-de-cura") {
      const pods = this.#units.filter((unit) => unit.kind === "pod").length;
      if (pods) { result.charges = pods; result.maxCharges = 3; result.chargesAreActive = true; }
    }
    return result;
  }

  // ---------- Desenho ----------

  render(ctx, owner = null) {
    const time = performance.now() / 1000;
    ctx.save();
    for (const zone of this.#zones) this.#renderZone(ctx, zone, time);
    for (const unit of this.#units) this.#renderUnit(ctx, unit, time);
    if (owner && owner.health > 0) this.#renderAuras(ctx, owner, time);
    for (const dart of this.#bolts) {
      additive(ctx, () => {
        beam(ctx, dart.x - dart.vx * 0.03, dart.y - dart.vy * 0.03, dart.x, dart.y, 4, this.#rgb, 0.9);
        glow(ctx, dart.x, dart.y, 12, this.#rgb, 0.9);
      });
    }
    if (owner && this.#tethers.length) {
      additive(ctx, () => {
        for (const tether of this.#tethers) {
          ctx.setLineDash([7, 5]); ctx.lineDashOffset = time * 40;
          ctx.strokeStyle = rgba(this.#rgb, 0.9); ctx.lineWidth = 2.6;
          ctx.beginPath(); ctx.moveTo(owner.x, owner.y - 8); ctx.lineTo(tether.x, tether.y); ctx.stroke();
          ctx.setLineDash([]);
          ring(ctx, tether.x, tether.y, 16, 2, this.#rgb, 0.7);
        }
      });
    }
    if (this.#volley) {
      const progress = clamp(1 - this.#volley.timer, 0, 1);
      additive(ctx, () => {
        for (const mark of this.#volley.marks ?? []) {
          if (mark.gone) continue;
          brackets(ctx, mark.x, mark.y, 26 - progress * 10, time * 4, "255,96,120", 0.6 + progress * 0.4, 2);
          ring(ctx, mark.x, mark.y, 4, 2, "255,96,120", 0.9);
        }
      });
    }
    if (owner && this.#beam) {
      const rgb = this.#beam.mode === "heal" ? this.#rgb : "255,110,140";
      additive(ctx, () => {
        beam(ctx, owner.x, owner.y - 10, this.#beam.x, this.#beam.y, 5 + Math.sin(time * 20), rgb, 0.85);
        glow(ctx, this.#beam.x, this.#beam.y, 20, rgb, 0.7);
      });
    }
    for (const effect of this.#effects) this.#renderEffect(ctx, effect, Math.min(1, effect.age / effect.duration), time);
    ctx.restore();
  }

  #renderAuras(ctx, owner, time) {
    const { x, y } = owner;
    if (this.#timers.plates > 0) {
      additive(ctx, () => {
        ctx.lineWidth = 3; ctx.strokeStyle = rgba(this.#rgb, 0.8);
        hexPath(ctx, x, y - 6, 30, time * 0.6); ctx.stroke();
        glow(ctx, x, y - 6, 40, this.#rgb, 0.18);
      });
    }
    if (this.#timers.colossus > 0) {
      const pulse = 1 + Math.sin(time * 6) * 0.05;
      additive(ctx, () => {
        glow(ctx, x, y - 4, 70 * pulse, this.#rgb, 0.3);
        ring(ctx, x, y + 6, 46 * pulse, 4, this.#rgb, 0.7);
        const random = rng(Math.floor(time * 10));
        for (let i = 0; i < 6; i += 1) {
          const a = random() * TAU;
          glow(ctx, x + Math.cos(a) * 40, y + Math.sin(a) * 24, 5, this.#light, 0.8);
        }
      });
    }
    if (this.#timers.veil > 0) {
      // Véu de Sombra: névoa violeta escura em volta.
      additive(ctx, () => {
        const random = rng(Math.floor(time * 8));
        for (let i = 0; i < 8; i += 1) {
          const a = random() * TAU; const r = 14 + random() * 20;
          glow(ctx, x + Math.cos(a) * r, y - 6 + Math.sin(a) * r * 0.6, 14, "90,60,170", 0.5);
        }
      });
      if (this.#ghost) {
        ctx.save(); ctx.globalAlpha = 0.45 + Math.sin(time * 8) * 0.1;
        ctx.strokeStyle = rgba(this.#light, 0.8); ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.arc(this.#ghost.x, this.#ghost.y - 10, 14, 0, TAU); ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
    }
    if (this.#timers.roll > 0 || this.#timers.ambush > 0) additive(ctx, () => brackets(ctx, x, y - 6, 24, time * 4, "255,110,140", 0.8, 2));
    if (this.#timers.triple > 0 || this.#timers.eagle > 0 || this.#timers.overclock > 0) {
      additive(ctx, () => {
        ctx.save(); ctx.translate(x, y + 8); ctx.scale(1, 0.4);
        ctx.setLineDash([8, 8]); ctx.lineDashOffset = -time * 50;
        ring(ctx, 0, 0, 30, 2, this.#rgb, 0.85);
        ctx.setLineDash([]);
        ctx.restore();
      });
    }
  }

  #renderZone(ctx, zone, time) {
    const life = Math.min(1, (zone.duration - zone.age) / 0.5, zone.age / 0.2 + 0.25);
    const rgb = zone.kind === "solar" ? "255,236,150" : this.#rgb;
    additive(ctx, () => {
      if (zone.line) {
        const { x1, y1, x2, y2 } = zone.line;
        if (zone.kind === "crack") {
          bolt(ctx, x1, y1, x2, y2, seedFrom(x1, y1, x2), "255,150,60", 0.9 * life, 4, 10);
          bolt(ctx, x1, y1, x2, y2, seedFrom(x2, y2, x1), "80,40,20", 0.6 * life, 7, 6);
        } else {
          beam(ctx, x1, y1, x2, y2, 3 + Math.sin(time * 30), "255,80,120", 0.9 * life);
          glow(ctx, x1, y1, 10, "255,80,120", life); glow(ctx, x2, y2, 10, "255,80,120", life);
        }
        return;
      }
      const { x, y, radius } = zone;
      if (zone.kind === "dome" || zone.kind === "sanctuary") {
        glow(ctx, x, y, radius, rgb, 0.12 * life);
        ctx.lineWidth = 2.5; ctx.strokeStyle = rgba(rgb, 0.75 * life);
        if (zone.kind === "dome") { hexPath(ctx, x, y, radius, time * 0.3); ctx.stroke(); }
        else ring(ctx, x, y, radius, 2.5, rgb, 0.8 * life);
        ring(ctx, x, y, radius * 0.7, 1, rgb, 0.4 * life);
      } else if (zone.kind === "banner" || zone.kind === "avatar") {
        ctx.setLineDash([10, 10]); ctx.lineDashOffset = -time * 20;
        ring(ctx, x, y, radius, 1.6, rgb, 0.5 * life);
        ctx.setLineDash([]);
        glow(ctx, x, y, radius * 0.6, rgb, 0.08 * life);
      } else if (zone.kind === "quake") {
        const random = rng(Math.floor(time * 12));
        for (let i = 0; i < 6; i += 1) {
          const a = random() * TAU; const r = random() * radius;
          bolt(ctx, x, y, x + Math.cos(a) * r, y + Math.sin(a) * r, i + Math.floor(time * 12), "255,150,60", 0.6 * life, 2, 8);
        }
        ring(ctx, x, y, radius, 2, rgb, 0.35 * life);
      } else if (zone.kind === "smoke") {
        const random = rng(seedFrom(x, y));
        for (let i = 0; i < 14; i += 1) {
          const a = random() * TAU + time * 0.2; const r = random() * radius * 0.85;
          glow(ctx, x + Math.cos(a) * r, y + Math.sin(a) * r * 0.7, 34 + random() * 20, i % 2 ? "120,100,190" : "170,140,240", 0.22 * life);
        }
      } else if (zone.kind === "contain") {
        ctx.lineWidth = 3; ctx.strokeStyle = rgba(rgb, 0.85 * life);
        hexPath(ctx, x, y, radius, -time * 0.5); ctx.stroke();
        for (let i = 0; i < 6; i += 1) {
          const a = (i / 6) * TAU - time * 0.5;
          bolt(ctx, x + Math.cos(a) * radius, y + Math.sin(a) * radius, x + Math.cos(a + TAU / 6) * radius, y + Math.sin(a + TAU / 6) * radius, i + Math.floor(time * 15), rgb, 0.5 * life, 1.4, 5);
        }
      } else if (zone.kind === "nanocloud") {
        const random = rng(seedFrom(x, y));
        for (let i = 0; i < 18; i += 1) {
          const a = random() * TAU + time * 0.6; const r = random() * radius;
          glow(ctx, x + Math.cos(a) * r, y + Math.sin(a) * r * 0.7 - ((time * 20 + i * 7) % 20), 4, this.#light, 0.7 * life);
        }
        ring(ctx, x, y, radius, 1.2, rgb, 0.4 * life);
      } else if (zone.kind === "solar") {
        glow(ctx, x, y, radius, "255,236,150", 0.25 * life);
        beam(ctx, x, y - 260, x, y, 40 + Math.sin(time * 18) * 6, "255,236,150", 0.55 * life);
        ring(ctx, x, y, radius, 3, "255,236,150", 0.8 * life);
        ring(ctx, x, y, radius * (0.4 + ((time * 1.5) % 1) * 0.6), 2, "255,250,220", 0.5 * life);
      }
    });
  }

  #renderUnit(ctx, unit, time) {
    const life = Math.min(1, (unit.duration - unit.age) / 0.6, unit.age / 0.2 + 0.3);
    const { x, y } = unit;
    const blink = unit.duration - unit.age < 1.5 ? (Math.sin(time * 26) > 0 ? 1 : 0.4) : 1;
    ctx.save();
    ctx.globalAlpha = life * blink;
    if (unit.kind !== "medic") {
      ctx.fillStyle = "rgba(0, 0, 0, .3)";
      ctx.beginPath(); ctx.ellipse(x, y + 8, 16, 5, 0, 0, TAU); ctx.fill();
    }
    if (unit.kind === "nest") {
      additive(ctx, () => { ring(ctx, x, y, unit.radius, 2, this.#rgb, 0.7); brackets(ctx, x, y, unit.radius - 8, time * 0.6, this.#rgb, 0.6, 2); });
      ctx.fillStyle = "#2a2440"; ctx.fillRect(x - 14, y - 6, 28, 10);
      ctx.fillStyle = rgba(this.#rgb, 0.9); ctx.fillRect(x - 14, y - 8, 28, 3);
    } else if (unit.kind === "recall") {
      ctx.fillStyle = "#16302c"; ctx.fillRect(x - 5, y - 26, 10, 26);
      additive(ctx, () => {
        glow(ctx, x, y - 28, 16 + Math.sin(time * 8) * 3, this.#rgb, 0.8);
        ctx.save(); ctx.translate(x, y + 2); ctx.scale(1, 0.4); ring(ctx, 0, 0, 22, 2, this.#rgb, 0.8); ctx.restore();
      });
    } else if (unit.kind === "generator") {
      ctx.fillStyle = "#183a36"; ctx.fillRect(x - 12, y - 20, 24, 22);
      ctx.fillStyle = rgba(this.#rgb, 0.9); ctx.fillRect(x - 8, y - 16, 16, 4);
      additive(ctx, () => {
        glow(ctx, x, y - 10, 26, this.#rgb, 0.4);
        ctx.lineWidth = 1.6; ctx.strokeStyle = rgba(this.#rgb, 0.5);
        hexPath(ctx, x, y - 6, 90, time * 0.4); ctx.stroke();
      });
    } else if (unit.kind === "tesla") {
      ctx.fillStyle = "#1c2f33"; ctx.fillRect(x - 7, y - 26, 14, 28);
      ctx.fillStyle = "#3d6b6a"; for (let i = 0; i < 4; i += 1) ctx.fillRect(x - 10, y - 22 + i * 6, 20, 3);
      additive(ctx, () => {
        glow(ctx, x, y - 32, 14, this.#rgb, 0.9);
        const flicker = Math.floor(time * 18);
        for (let i = 0; i < 3; i += 1) {
          const a = (flicker * 1.7 + i * 2.1) % TAU;
          bolt(ctx, x, y - 32, x + Math.cos(a) * 18, y - 32 + Math.sin(a) * 18, flicker + i, this.#light, 0.8, 1.2, 4);
        }
      });
    } else if (unit.kind === "flamer") {
      ctx.fillStyle = "#3a2a22"; ctx.fillRect(x - 10, y - 18, 20, 20);
      ctx.fillStyle = "#ff8a3d"; ctx.fillRect(x - 4, y - 22, 8, 6);
      additive(ctx, () => {
        const random = rng(Math.floor(time * 16));
        for (let i = 0; i < 16; i += 1) {
          const a = random() * TAU; const r = random() * unit.radius;
          glow(ctx, x + Math.cos(a) * r, y + Math.sin(a) * r * 0.7, 10 + random() * 10, random() > 0.5 ? "255,140,60" : "255,90,40", 0.35);
        }
        ring(ctx, x, y, unit.radius, 1.4, "255,140,60", 0.35);
      });
    } else if (unit.kind === "autoturret") {
      ctx.fillStyle = "#1d3036"; ctx.beginPath(); ctx.arc(x, y - 6, 11, 0, TAU); ctx.fill();
      ctx.strokeStyle = rgba(this.#rgb, 0.9); ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(x, y - 10); ctx.lineTo(x + Math.cos(unit.angle) * 16, y - 10 + Math.sin(unit.angle) * 16); ctx.stroke();
      additive(ctx, () => glow(ctx, x, y - 8, 14, this.#rgb, 0.4));
    } else if (unit.kind === "medic") {
      ctx.fillStyle = "#1e3320"; ctx.beginPath(); ctx.ellipse(x, y, 10, 7, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = "#e9ffe0"; ctx.fillRect(x - 1.5, y - 5, 3, 10); ctx.fillRect(x - 5, y - 1.5, 10, 3);
      additive(ctx, () => glow(ctx, x, y, 18, this.#rgb, 0.5));
    } else if (unit.kind === "pod") {
      const bob = Math.sin(time * 4 + x) * 2;
      ctx.fillStyle = "#24361e"; ctx.beginPath(); ctx.ellipse(x, y - 6 + bob, 8, 10, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = rgba(this.#rgb, 0.95); ctx.fillRect(x - 1.5, y - 11 + bob, 3, 10); ctx.fillRect(x - 5, y - 7.5 + bob, 10, 3);
      additive(ctx, () => glow(ctx, x, y - 6 + bob, 16, this.#rgb, 0.55));
    }
    ctx.restore();
  }

  #renderEffect(ctx, effect, progress, time) {
    const fade = 1 - progress;
    const rgb = this.#rgb;
    additive(ctx, () => {
      switch (effect.type) {
        case "leap":
        case "roll": {
          ctx.strokeStyle = rgba(rgb, 0.8 * fade); ctx.lineWidth = effect.type === "roll" ? 10 * fade + 2 : 3;
          ctx.beginPath(); ctx.moveTo(effect.x1, effect.y1);
          if (effect.type === "leap") ctx.quadraticCurveTo((effect.x1 + effect.x2) / 2, (effect.y1 + effect.y2) / 2 - 80, effect.x2, effect.y2);
          else ctx.lineTo(effect.x2, effect.y2);
          ctx.stroke();
          break;
        }
        case "slam": {
          const radius = effect.radius * easeOut(progress);
          ring(ctx, effect.x, effect.y, radius, (effect.soft ? 3 : 7) * fade + 1, "255,160,70", fade);
          if (!effect.soft) glow(ctx, effect.x, effect.y, effect.radius * 0.6, "255,190,110", 0.6 * fade);
          sparks(ctx, effect.x, effect.y, seedFrom(effect.x, effect.y), effect.soft ? 6 : 16, progress, effect.radius, "255,200,140", 2.4);
          break;
        }
        case "chain": {
          ctx.setLineDash([8, 5]);
          ctx.strokeStyle = rgba("230,220,200", fade); ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(effect.x2, effect.y2); ctx.lineTo(effect.x1, effect.y1); ctx.stroke();
          ctx.setLineDash([]);
          glow(ctx, effect.x1, effect.y1, effect.hit ? 26 : 14, rgb, fade);
          break;
        }
        case "shout": {
          for (let i = 0; i < 3; i += 1) ring(ctx, effect.x, effect.y, effect.radius * easeOut(Math.min(1, progress * 1.4 + i * 0.12)), 3 * fade, rgb, fade * (1 - i * 0.25));
          break;
        }
        case "plates":
        case "focus-ring": ring(ctx, effect.x, effect.y, 20 + 30 * easeOut(progress), 3 * fade, rgb, fade); break;
        case "puff": glow(ctx, effect.x, effect.y - 8, effect.radius * (0.6 + progress * 0.6), "120,90,200", 0.7 * fade); break;
        case "rail": {
          beam(ctx, effect.x1, effect.y1, effect.x2, effect.y2, effect.width * (effect.big ? 1 - progress * 0.5 : fade) + 1, effect.big ? "200,170,255" : "220,200,255", fade);
          if (effect.big) sparks(ctx, effect.x2, effect.y2, seedFrom(effect.x2, effect.y2), 18, progress, 80, "220,200,255", 2.5);
          break;
        }
        case "zapburst": ring(ctx, effect.x, effect.y, effect.radius * easeOut(progress), 3 * fade + 0.5, rgb, fade); glow(ctx, effect.x, effect.y, effect.radius * 0.5, rgb, 0.5 * fade); break;
        case "warp": {
          bolt(ctx, effect.x1, effect.y1, effect.x2, effect.y2, seedFrom(effect.x1, effect.y2) + Math.floor(time * 20), rgb, fade, 2.5, 12);
          glow(ctx, effect.x2, effect.y2, 30, rgb, fade);
          break;
        }
        case "drag": {
          beam(ctx, effect.x1, effect.y1, effect.x2, effect.y2, 10 * fade + 2, rgb, 0.7 * fade);
          for (const point of effect.lines ?? []) bolt(ctx, point.x, point.y, effect.x2, effect.y2, seedFrom(point.x, point.y) + Math.floor(time * 20), rgb, 0.6 * fade, 1.4, 6);
          break;
        }
        case "chainzap": {
          const points = effect.points ?? [];
          for (let i = 1; i < points.length; i += 1) {
            bolt(ctx, points[i - 1].x, points[i - 1].y, points[i].x, points[i].y, i * 31 + Math.floor(time * 24), this.#light, fade, 2.6, 10);
            glow(ctx, points[i].x, points[i].y, 16, rgb, fade);
          }
          break;
        }
        case "zap": bolt(ctx, effect.x1, effect.y1, effect.x2, effect.y2, seedFrom(effect.x2, effect.y2) + Math.floor(time * 30), this.#light, fade, 2, 8); glow(ctx, effect.x2, effect.y2, 14, rgb, fade); break;
        case "tracer": beam(ctx, effect.x1, effect.y1, effect.x2, effect.y2, 2, rgb, fade); glow(ctx, effect.x2, effect.y2, 10, rgb, fade); break;
        case "global": {
          ring(ctx, effect.x, effect.y, effect.radius * easeOut(progress), 6 * fade + 1, rgb, fade);
          ring(ctx, effect.x, effect.y, effect.radius * easeOut(progress) * 0.8, 2, this.#light, 0.6 * fade);
          glow(ctx, effect.x, effect.y, 120, rgb, 0.5 * fade);
          break;
        }
        case "pulse-ring": ring(ctx, effect.x, effect.y, effect.radius * easeOut(progress), 2.5 * fade + 0.5, rgb, fade); break;
        case "rescue": beam(ctx, effect.x1, effect.y1, effect.x2, effect.y2, 12 * fade + 2, rgb, 0.75 * fade); glow(ctx, effect.x2, effect.y2, 26, this.#light, fade); break;
        case "bubble": {
          const x = effect.target?.x ?? effect.x; const y = (effect.target?.y ?? effect.y) - 8;
          ring(ctx, x, y, 22 + 8 * easeOut(progress), 2.5, "190,240,255", fade);
          glow(ctx, x, y, 28, "190,240,255", 0.3 * fade);
          break;
        }
        case "healbeam": beam(ctx, effect.x1, effect.y1, effect.x2, effect.y2, 3, rgb, fade); glow(ctx, effect.x2, effect.y2, 16, this.#light, fade); break;
        default: break;
      }
    });
    void easeIn;
  }

  // ---------- Rede ----------

  get netState() {
    return toWire({
      lo: this.#loadout, cd: this.#cd, mx: this.#max, tm: this.#timers,
      zn: this.#zones.map(({ held, ...zone }) => zone),
      un: this.#units, bo: this.#bolts.map(({ owner, ...dart }) => dart),
      te: this.#tethers.map((tether) => ({ x: tether.x, y: tether.y })),
      vo: this.#volley ? { timer: this.#volley.timer, marks: this.#volley.marks } : null,
      gh: this.#ghost, bm: this.#beam, fx: this.#effects,
    });
  }

  applyNetState(state) {
    if (!state) return;
    if (state.lo) this.setLoadout(state.lo);
    this.#cd = { Q: 0, Z: 0, X: 0, C: 0, V: 0, ...(state.cd ?? {}) };
    this.#max = { Q: 0, Z: 0, X: 0, C: 0, V: 0, ...(state.mx ?? {}) };
    this.#timers = { ...this.#timers, ...(state.tm ?? {}) };
    this.#zones = Array.isArray(state.zn) ? state.zn : [];
    this.#units = Array.isArray(state.un) ? state.un : [];
    this.#bolts = Array.isArray(state.bo) ? state.bo : [];
    this.#tethers = Array.isArray(state.te) ? state.te : [];
    this.#volley = state.vo ?? null;
    this.#ghost = state.gh ?? null;
    this.#beam = state.bm ?? null;
    this.#effects = Array.isArray(state.fx) ? state.fx : [];
  }

  advanceNet(deltaTime) {
    for (const effect of this.#effects) effect.age += deltaTime;
    this.#effects = this.#effects.filter((effect) => effect.age < effect.duration);
    for (const item of [...this.#zones, ...this.#units]) item.age += deltaTime;
    for (const dart of this.#bolts) { dart.x += dart.vx * deltaTime; dart.y += dart.vy * deltaTime; }
  }

  reset() {
    this.#cd = { Q: 0, Z: 0, X: 0, C: 0, V: 0 };
    this.#max = { Q: 0, Z: 0, X: 0, C: 0, V: 0 };
    for (const key of Object.keys(this.#timers)) this.#timers[key] = 0;
    this.#zones = []; this.#units = []; this.#bolts = []; this.#tethers = []; this.#effects = [];
    this.#volley = null; this.#ghost = null; this.#beam = null; this.#resetRequested = false;
  }
}
