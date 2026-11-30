// Habilidades do Operador 01. Cada tecla (Q Z X C V) tem três variações e o
// jogador escolhe o loadout antes da partida (src/data/operators.js). O dano
// segue o estilo LoL: base + uma fração do atributo Dano do personagem, vezes
// o Poder de habilidade dos aprimoramentos.
import { toWire } from "../net/wire.js";
import { additive, beam, bolt, brackets, easeIn, easeOut, glow, hexPath, rgba, ring, rng, seedFrom, sparks, TAU } from "./fx.js";
import { shakeRequest } from "./abilityScale.js";
import { abilityFor, normalizeLoadout } from "../data/loadouts.js";

const OPERATOR_ID = "operator-01";
const SLOT_KEYS = ["Q", "Z", "X", "C", "V"];

// Recargas (s) de cada variação. O Salto de Fenda usa cargas.
const COOLDOWN = Object.freeze({
  "investida-de-pulso": 5, "recuo-tatico": 7,
  "onda-de-pulso": 8, "disparo-de-choque": 7, "pulso-magnetico": 10,
  "sobrecarga": 20, "barreira-de-fase": 16, "municao-explosiva": 18,
  "drone-sentinela": 4, "enxame-kamikaze": 9, "drone-guardiao": 18,
  "laser-gigante": 50, "holograma-de-combate": 60, "modo-overdrive": 70,
});

// Q
const RIFT = { charges: 2, recharge: 5, distance: 250, trail: [2, 0.3], arrival: [2, 0.2], arrivalRadius: 70 };
const DASH = { distance: 230, damage: [4, 0.4], stun: 0.3, guard: 0.25, refund: 0.5, minCooldown: 1.5 };
const HOP = { distance: 170, fuse: 0.4, damage: [5, 0.5], radius: 110, stun: 0.8, critTime: 2.5 };
// Z
const PULSE = { radius: 160, damage: [3, 0.5], stun: 0.4, push: 120 };
const SHOCK = { length: 420, width: 70, damage: [4, 0.7], push: 160, slow: 0.4, slowTime: 2 };
const MAGNET = { radius: 240, damage: [2, 0.3], mark: 1.25, markTime: 4, hold: 60 };
// X
const OVERLOAD = { duration: 8, speed: 1.2 };
const BARRIER = { shield: [8, 0.8], duration: 5, blast: [3, 0.4], radius: 130, push: 80 };
const EXPLOSIVE = { duration: 7, damage: [1, 0.15], radius: 60 };
// C
const DRONES = { duration: 10, max: 3, interval: 1, damage: [1.5, 0.25] };
const SWARM = { count: 5, range: 420, speed: 380, life: 2.6, damage: [3, 0.35], radius: 55 };
const GUARDIAN = { duration: 12, block: 90, shieldEvery: 2, shield: [1, 0.1], zapEvery: 1.5, zap: [1, 0.2], zapRange: 160 };
// V
const LASER = { maxCharge: 10, buffTime: 30, damage: [8, 1.2], perSecond: [4, 0.6] };
const HOLOGRAM = { duration: 12, reach: 220, shotEvery: 0.4, shot: [1, 0.2], shotRange: 340, lure: 380, blast: [6, 0.8], blastRadius: 160 };
const OVERDRIVE = { duration: 10, cooldownRate: 3, fireRate: 1.4, speed: 1.25, pulse: [2, 0.3], pulseRadius: 110, push: 60 };
// Passivas
const NUCLEUS = { chance: 0.1, radius: 80, damage: [2, 0.4] };
const EMERGENCY_HEALTH_THRESHOLD = 1;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

// Linha de visão entre dois pontos; sem obstáculos no mapa, sempre livre.
function sees(enemyManager, from, to) {
  const obstacles = enemyManager?.obstacles;
  return !obstacles || obstacles.lineClear(from, to, 0);
}

function distanceToSegment(pointX, pointY, startX, startY, endX, endY) {
  const dx = endX - startX;
  const dy = endY - startY;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared <= 0.0001) return Math.hypot(pointX - startX, pointY - startY);
  const projection = clamp(((pointX - startX) * dx + (pointY - startY) * dy) / lengthSquared, 0, 1);
  return Math.hypot(pointX - (startX + projection * dx), pointY - (startY + projection * dy));
}

function alive(enemy) {
  return enemy && !enemy.dead && !enemy.removed && !enemy.exploding && !enemy.isAlly;
}

export class AbilitySystem {
  #onEnemyDefeated;
  #loadout = normalizeLoadout(OPERATOR_ID);
  #cooldowns = { Q: 0, Z: 0, X: 0, C: 0, V: 0 };
  #maxCooldowns = { Q: 0, Z: 0, X: 0, C: 0, V: 0 };
  #riftCharges = RIFT.charges;
  #riftRechargeTimer = 0;
  #timers = { overload: 0, explosive: 0, overdrive: 0, crit: 0, guard: 0 };
  #barrier = null;
  #ultimateBuffTimer = 0;
  #ultimateBuffTier = null;
  #ultimateCharging = false;
  #ultimateCharge = 0;
  #lastWave = 0;
  #lastResourceWave = 0;
  #drones = [];
  #droneOrbitAngle = 0;
  #swarm = [];
  #guardian = null;
  #hologram = null;
  #bombs = [];
  #effects = [];
  #reportedDefeats = new WeakSet();
  #nucleusProcessed = new WeakSet();
  #enemyManager = null;
  #player = null;

  // Aprimoramentos: recarga, Poder de habilidade, Dano do personagem e dono dos acertos.
  cooldownRate = 1;
  damageMultiplier = 1;
  attackDamage = 10;
  owner;
  // Tremor de tela da última habilidade forte (o Game/GuestGame aplica na câmera).
  shake = { seq: 0, strength: 0, duration: 0 };

  constructor({ onEnemyDefeated = null, owner = "host", loadout = null } = {}) {
    this.#onEnemyDefeated = onEnemyDefeated;
    this.owner = owner;
    this.setLoadout(loadout);
  }

  setLoadout(loadout) { this.#loadout = normalizeLoadout(OPERATOR_ID, loadout); }
  get loadout() { return this.#loadout; }

  // Dano no estilo LoL: base + ratio × Dano.
  #ad([base, ratio]) { return base + ratio * this.attackDamage; }

  update(input, player, enemyManager, deltaTime, world, mouseWorldPosition = null) {
    const dt = Math.max(0, Math.min(deltaTime, 0.1));
    const wave = enemyManager?.wave ?? 1;
    this.#enemyManager = enemyManager;
    this.#player = player;

    // Overdrive: Q, Z, X e C recarregam 3× mais rápido.
    const slotRate = this.cooldownRate * (this.#timers.overdrive > 0 ? OVERDRIVE.cooldownRate : 1);
    for (const key of SLOT_KEYS) {
      this.#cooldowns[key] = Math.max(0, this.#cooldowns[key] - dt * (key === "V" ? this.cooldownRate : slotRate));
    }
    for (const key of Object.keys(this.#timers)) this.#timers[key] = Math.max(0, this.#timers[key] - dt);
    if (this.#timers.guard <= 0 && this.#guarding) { this.#guarding = false; player.setInvulnerable?.(false); }
    this.#ultimateBuffTimer = Math.max(0, this.#ultimateBuffTimer - dt);
    if (this.#ultimateBuffTimer <= 0) this.#ultimateBuffTier = null;
    this.#updateRiftRecharge(dt * slotRate);
    this.#updateEffects(dt);

    if (wave !== this.#lastWave) {
      const wavesToGrant = this.#lastWave === 0 ? wave : Math.max(0, wave - this.#lastWave);
      this.#lastWave = wave;
      if (wavesToGrant > 0) player.addShield(25 * wavesToGrant);
    }
    if (player.health > 0 && player.health < EMERGENCY_HEALTH_THRESHOLD && this.#lastResourceWave !== wave) {
      player.addEmergencyShield(50, 5);
      this.#lastResourceWave = wave;
    }

    const context = { player, enemyManager, world, mouse: mouseWorldPosition };
    if (input.consumePressed("KeyQ")) this.#cast("Q", context);
    if (input.consumePressed("KeyZ")) this.#cast("Z", context);
    if (input.consumePressed("KeyX")) this.#cast("X", context);
    if (input.consumePressed("KeyC")) this.#cast("C", context);
    this.#updateUltimateInput(input, context, dt);

    this.#updateDrones(player, enemyManager, dt);
    this.#updateSwarm(enemyManager, dt);
    this.#updateGuardian(player, enemyManager, dt);
    this.#updateHologram(player, enemyManager, dt);
    this.#updateBombs(enemyManager, world, dt);
    this.#updateBarrier(player, enemyManager, world, dt);
    this.#updateRiftTrails(enemyManager, dt);
    // Sobrecarga (+20%) e Overdrive (+25%) aceleram o operador.
    player.setMovementModifier?.((this.#timers.overload > 0 ? OVERLOAD.speed : 1) * (this.#timers.overdrive > 0 ? OVERDRIVE.speed : 1));
  }

  #guarding = false;

  // Usa a habilidade escolhida na tecla. No Overdrive, cada uso solta um mini-pulso.
  #cast(key, context) {
    const variant = this.#loadout[key];
    const handlers = {
      "salto-de-fenda": () => this.#rift(context),
      "investida-de-pulso": () => this.#dash(context),
      "recuo-tatico": () => this.#hop(context),
      "onda-de-pulso": () => this.#pulse(context),
      "disparo-de-choque": () => this.#shockLine(context),
      "pulso-magnetico": () => this.#magnet(context),
      "sobrecarga": () => this.#overload(),
      "barreira-de-fase": () => this.#raiseBarrier(context),
      "municao-explosiva": () => this.#explosiveRounds(),
      "drone-sentinela": () => this.#deployDrone(),
      "enxame-kamikaze": () => this.#launchSwarm(context),
      "drone-guardiao": () => this.#deployGuardian(context),
    };
    const ready = variant === "salto-de-fenda" ? this.#riftCharges > 0 : this.#cooldowns[key] <= 0;
    if (!ready || !handlers[variant]) return false;
    const cast = handlers[variant]() !== false;
    if (!cast) return false;
    if (variant !== "salto-de-fenda" && variant !== "investida-de-pulso") this.#startCooldown(key, COOLDOWN[variant]);
    if (this.#timers.overdrive > 0) this.#miniPulse(context);
    return true;
  }

  #startCooldown(key, seconds) {
    this.#cooldowns[key] = seconds;
    this.#maxCooldowns[key] = seconds;
  }

  #updateRiftRecharge(amount) {
    if (this.#riftCharges >= RIFT.charges) { this.#riftRechargeTimer = 0; return; }
    this.#riftRechargeTimer += amount;
    while (this.#riftRechargeTimer >= RIFT.recharge && this.#riftCharges < RIFT.charges) {
      this.#riftRechargeTimer -= RIFT.recharge;
      this.#riftCharges += 1;
    }
  }

  // Direção da mira (ou para onde o operador olha).
  #aim(player, mouse) {
    if (mouse) {
      const dx = mouse.x - player.x; const dy = mouse.y - player.y;
      if (Math.hypot(dx, dy) > 0.001) return Math.atan2(dy, dx);
    }
    return player.facingAngle ?? 0;
  }

  // Move o operador em linha reta. Sem atravessar paredes, para na última posição livre.
  #travel(player, world, enemyManager, angle, distance, throughWalls = false) {
    const start = { x: player.x, y: player.y };
    let end = {
      x: clamp(start.x + Math.cos(angle) * distance, player.radius, world.width - player.radius),
      y: clamp(start.y + Math.sin(angle) * distance, player.radius, world.height - player.radius),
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

  // ---------- Q ----------

  // Salto de Fenda: teletransporte até a mira (atravessa paredes), rastro e estalo.
  #rift({ player, world, mouse, enemyManager }) {
    const targetX = mouse?.x ?? player.x + Math.cos(player.facingAngle) * RIFT.distance;
    const targetY = mouse?.y ?? player.y + Math.sin(player.facingAngle) * RIFT.distance;
    const distance = Math.hypot(targetX - player.x, targetY - player.y);
    if (distance <= 0.001) return false;
    const { start, end } = this.#travel(player, world, enemyManager, Math.atan2(targetY - player.y, targetX - player.x), Math.min(RIFT.distance, distance), true);
    for (const enemy of enemyManager?.targets ?? []) {
      if (!alive(enemy) || Math.hypot(enemy.x - end.x, enemy.y - end.y) > RIFT.arrivalRadius + enemy.radius) continue;
      this.#hit(enemy, this.#ad(RIFT.arrival));
    }
    this.#requestShake(2, 0.12);
    this.#effects.push({ type: "trail", startX: start.x, startY: start.y, endX: end.x, endY: end.y, age: 0, duration: 2,
      empowered: this.#ultimateBuffTimer > 0, buffTier: this.#ultimateBuffTier });
    this.#riftCharges -= 1;
    return true;
  }

  // Investida de Pulso: dash que para nas paredes, invulnerável; fere e atordoa no caminho.
  #dash({ player, world, mouse, enemyManager }) {
    const angle = this.#aim(player, mouse);
    const { start, end } = this.#travel(player, world, enemyManager, angle, DASH.distance);
    let hits = 0;
    for (const enemy of enemyManager?.targets ?? []) {
      if (!alive(enemy) || distanceToSegment(enemy.x, enemy.y, start.x, start.y, end.x, end.y) > enemy.radius + 26) continue;
      this.#hit(enemy, this.#ad(DASH.damage));
      enemy.applyStun?.(DASH.stun);
      hits += 1;
    }
    this.#timers.guard = DASH.guard;
    this.#guarding = true;
    player.setInvulnerable?.(true);
    // Cada inimigo atravessado devolve 0,5 s da recarga.
    const cooldown = Math.max(DASH.minCooldown, COOLDOWN["investida-de-pulso"] - DASH.refund * hits);
    this.#cooldowns.Q = cooldown;
    this.#maxCooldowns.Q = COOLDOWN["investida-de-pulso"];
    this.#effects.push({ type: "dash", startX: start.x, startY: start.y, endX: end.x, endY: end.y, hits, age: 0, duration: 0.45 });
    this.#requestShake(hits ? 4 : 2.5, 0.16);
    return true;
  }

  // Recuo Tático: salta para longe da mira e deixa uma carga de choque; tiros críticos logo depois.
  #hop({ player, world, mouse, enemyManager }) {
    const angle = this.#aim(player, mouse) + Math.PI;
    const { start, end } = this.#travel(player, world, enemyManager, angle, HOP.distance);
    this.#bombs.push({ x: start.x, y: start.y, timer: HOP.fuse, total: HOP.fuse });
    this.#timers.crit = HOP.critTime;
    this.#effects.push({ type: "hop", startX: start.x, startY: start.y, endX: end.x, endY: end.y, age: 0, duration: 0.4 });
    this.#requestShake(2, 0.12);
    return true;
  }

  #updateBombs(enemyManager, world, dt) {
    for (const bomb of this.#bombs) {
      bomb.timer -= dt;
      if (bomb.timer > 0) continue;
      for (const enemy of enemyManager?.targets ?? []) {
        if (!alive(enemy) || Math.hypot(enemy.x - bomb.x, enemy.y - bomb.y) > HOP.radius + enemy.radius || !sees(enemyManager, bomb, enemy)) continue;
        this.#hit(enemy, this.#ad(HOP.damage));
        enemy.applyStun?.(HOP.stun);
      }
      this.#effects.push({ type: "blast", x: bomb.x, y: bomb.y, radius: HOP.radius, rgb: "255,196,92", age: 0, duration: 0.45 });
      this.#requestShake(4, 0.2);
    }
    this.#bombs = this.#bombs.filter((bomb) => bomb.timer > 0);
  }

  // ---------- Z ----------

  // Onda de Pulso: explosão em volta, atordoa e empurra.
  #pulse({ player, enemyManager, world }) {
    this.#effects.push({ type: "pulse", x: player.x, y: player.y, age: 0, duration: 0.42, radius: PULSE.radius,
      color: this.#ultimateBuffTier === "green" ? "#39ff88" : this.#ultimateBuffTimer > 0 ? "#ff3158" : "#65eaff",
      empowered: this.#ultimateBuffTimer > 0, buffTier: this.#ultimateBuffTier });
    for (const enemy of enemyManager?.targets ?? []) {
      if (!alive(enemy)) continue;
      const dx = enemy.x - player.x; const dy = enemy.y - player.y;
      const distance = Math.hypot(dx, dy);
      if (distance > PULSE.radius + enemy.radius || !sees(enemyManager, player, enemy)) continue;
      this.#hit(enemy, this.#ad(PULSE.damage));
      enemy.applyStun?.(PULSE.stun);
      this.#push(enemy, distance > 0.001 ? Math.atan2(dy, dx) : 0, PULSE.push, world);
    }
    this.#requestShake(5, 0.25);
    return true;
  }

  // Disparo de Choque: onda em linha até a mira; fere, empurra longe e deixa lento.
  #shockLine({ player, enemyManager, world, mouse }) {
    const angle = this.#aim(player, mouse);
    const start = { x: player.x, y: player.y };
    let end = { x: start.x + Math.cos(angle) * SHOCK.length, y: start.y + Math.sin(angle) * SHOCK.length };
    if (enemyManager?.obstacles) end = enemyManager.obstacles.lastClearPoint(start, end, 10);
    for (const enemy of enemyManager?.targets ?? []) {
      if (!alive(enemy) || distanceToSegment(enemy.x, enemy.y, start.x, start.y, end.x, end.y) > SHOCK.width / 2 + enemy.radius) continue;
      this.#hit(enemy, this.#ad(SHOCK.damage));
      enemy.applyChill?.(SHOCK.slow, SHOCK.slowTime);
      this.#push(enemy, angle, SHOCK.push, world);
    }
    this.#effects.push({ type: "shockline", startX: start.x, startY: start.y, endX: end.x, endY: end.y, age: 0, duration: 0.5 });
    this.#requestShake(4, 0.2);
    return true;
  }

  // Pulso Magnético: puxa os inimigos em volta e os marca (+25% de dano recebido).
  #magnet({ player, enemyManager, world }) {
    const pulled = [];
    for (const enemy of enemyManager?.targets ?? []) {
      if (!alive(enemy)) continue;
      const dx = enemy.x - player.x; const dy = enemy.y - player.y;
      const distance = Math.hypot(dx, dy);
      if (distance > MAGNET.radius + enemy.radius || !sees(enemyManager, player, enemy)) continue;
      // Chefes não são puxados, mas levam o dano e a marca.
      if (enemy.type !== "boss" && distance > MAGNET.hold + enemy.radius) {
        const angle = Math.atan2(dy, dx);
        const keep = MAGNET.hold + enemy.radius + Math.random() * 30;
        pulled.push({ x: enemy.x, y: enemy.y });
        enemy.x = clamp(player.x + Math.cos(angle) * keep, enemy.radius, world.width - enemy.radius);
        enemy.y = clamp(player.y + Math.sin(angle) * keep, enemy.radius, world.height - enemy.radius);
        enemyManager?.obstacles?.resolveCircle(enemy, enemy.radius);
      }
      this.#hit(enemy, this.#ad(MAGNET.damage));
      enemy.applyDamageTakenMultiplier?.(MAGNET.mark, MAGNET.markTime, "pulso-magnetico");
    }
    this.#effects.push({ type: "magnet", x: player.x, y: player.y, radius: MAGNET.radius, lines: pulled.slice(0, 14), age: 0, duration: 0.55 });
    this.#requestShake(3, 0.18);
    return true;
  }

  #push(enemy, angle, distance, world) {
    if (enemy.type === "boss") distance *= 0.25;
    enemy.x = clamp(enemy.x + Math.cos(angle) * distance, enemy.radius, world.width - enemy.radius);
    enemy.y = clamp(enemy.y + Math.sin(angle) * distance, enemy.radius, world.height - enemy.radius);
    this.#enemyManager?.obstacles?.resolveCircle(enemy, enemy.radius);
  }

  // ---------- X ----------

  #overload() {
    this.#timers.overload = OVERLOAD.duration;
    this.#requestShake(2, 0.15);
    return true;
  }

  // Barreira de Fase: escudo temporário que explode quando acaba ou quebra.
  #raiseBarrier({ player }) {
    const amount = this.#ad(BARRIER.shield);
    player.addEmergencyShield?.(amount, BARRIER.duration);
    this.#barrier = { amount, timer: BARRIER.duration };
    this.#requestShake(2, 0.12);
    return true;
  }

  #updateBarrier(player, enemyManager, world, dt) {
    if (!this.#barrier) return;
    this.#barrier.timer -= dt;
    const broken = (player.emergencyShield ?? 0) <= 0.05;
    if (this.#barrier.timer > 0 && !broken && player.health > 0) return;
    this.#barrier = null;
    for (const enemy of enemyManager?.targets ?? []) {
      if (!alive(enemy)) continue;
      const dx = enemy.x - player.x; const dy = enemy.y - player.y;
      const distance = Math.hypot(dx, dy);
      if (distance > BARRIER.radius + enemy.radius || !sees(enemyManager, player, enemy)) continue;
      this.#hit(enemy, this.#ad(BARRIER.blast));
      this.#push(enemy, distance > 0.001 ? Math.atan2(dy, dx) : 0, BARRIER.push, world);
    }
    this.#effects.push({ type: "barrier-blast", x: player.x, y: player.y, radius: BARRIER.radius, age: 0, duration: 0.5 });
    this.#requestShake(5, 0.22);
  }

  #explosiveRounds() {
    this.#timers.explosive = EXPLOSIVE.duration;
    this.#requestShake(1.5, 0.1);
    return true;
  }

  // Acerto da arma com Munição Explosiva: estoura em volta do alvo.
  #onWeaponHit = (target) => {
    if (this.#timers.explosive <= 0 || !target) return;
    const enemyManager = this.#enemyManager;
    for (const enemy of enemyManager?.targets ?? []) {
      if (enemy === target || !alive(enemy) || Math.hypot(enemy.x - target.x, enemy.y - target.y) > EXPLOSIVE.radius + enemy.radius) continue;
      this.#hit(enemy, this.#ad(EXPLOSIVE.damage));
    }
    if (this.#effects.length < 160) this.#effects.push({ type: "burst", x: target.x, y: target.y, radius: EXPLOSIVE.radius, age: 0, duration: 0.28 });
  };

  // ---------- C ----------

  #deployDrone() {
    if (this.#drones.length >= DRONES.max) return false;
    const occupied = new Set(this.#drones.map((drone) => drone.slot));
    let slot = 0;
    while (occupied.has(slot) && slot < DRONES.max) slot += 1;
    if (slot >= DRONES.max) return false;
    this.#drones.push({ slot, angle: this.#droneOrbitAngle + (slot / DRONES.max) * TAU, age: 0, shotTimer: DRONES.interval, x: 0, y: 0 });
    return true;
  }

  #updateDrones(player, enemyManager, deltaTime) {
    const targets = enemyManager?.targets ?? [];
    this.#droneOrbitAngle = (this.#droneOrbitAngle + deltaTime * 1.8) % TAU;
    for (const drone of this.#drones) {
      drone.age += deltaTime;
      drone.angle = this.#droneOrbitAngle + (drone.slot / DRONES.max) * TAU;
      drone.x = player.x + Math.cos(drone.angle) * 48;
      drone.y = player.y + Math.sin(drone.angle) * 30 - 24;
      drone.shotTimer -= deltaTime;
      if (drone.shotTimer > 0) continue;
      drone.shotTimer += DRONES.interval;
      const target = this.#nearest(targets, drone, Infinity, enemyManager, player);
      if (!target) continue;
      this.#effects.push({ type: "drone-shot", x1: drone.x, y1: drone.y, x2: target.x, y2: target.y, age: 0, duration: 0.12,
        empowered: this.#ultimateBuffTimer > 0, buffTier: this.#ultimateBuffTier });
      this.#hit(target, this.#ad(DRONES.damage));
    }
    this.#drones = this.#drones.filter((drone) => drone.age < DRONES.duration);
  }

  #nearest(targets, from, range, enemyManager, eye = from) {
    let target = null;
    let best = range;
    for (const enemy of targets) {
      if (!alive(enemy)) continue;
      const distance = Math.hypot(enemy.x - from.x, enemy.y - from.y);
      if (distance < best && sees(enemyManager, eye, enemy)) { best = distance; target = enemy; }
    }
    return target;
  }

  // Enxame Kamikaze: micro-drones que caçam os inimigos mais próximos e explodem.
  #launchSwarm({ player, enemyManager, mouse }) {
    const candidates = (enemyManager?.targets ?? [])
      .filter((enemy) => alive(enemy) && Math.hypot(enemy.x - player.x, enemy.y - player.y) <= SWARM.range && sees(enemyManager, player, enemy))
      .sort((a, b) => Math.hypot(a.x - player.x, a.y - player.y) - Math.hypot(b.x - player.x, b.y - player.y));
    const aim = this.#aim(player, mouse);
    for (let i = 0; i < SWARM.count; i += 1) {
      const target = candidates.length ? candidates[i % candidates.length] : null;
      const spread = aim + (i - (SWARM.count - 1) / 2) * 0.5;
      this.#swarm.push({
        x: player.x, y: player.y - 10, vx: Math.cos(spread) * 160, vy: Math.sin(spread) * 160, age: 0, target,
        tx: target ? target.x : player.x + Math.cos(spread) * SWARM.range * 0.6, ty: target ? target.y : player.y + Math.sin(spread) * SWARM.range * 0.6,
      });
    }
    this.#requestShake(1.5, 0.1);
    return true;
  }

  #updateSwarm(enemyManager, dt) {
    if (!this.#swarm.length) return;
    const targets = enemyManager?.targets ?? [];
    for (const bot of this.#swarm) {
      bot.age += dt;
      if (bot.target && !alive(bot.target)) bot.target = this.#nearest(targets, bot, 260, enemyManager);
      if (bot.target) { bot.tx = bot.target.x; bot.ty = bot.target.y; }
      const dx = bot.tx - bot.x; const dy = bot.ty - bot.y;
      const distance = Math.hypot(dx, dy) || 1;
      // Curva suave até o alvo, cada vez mais rápido.
      const speed = SWARM.speed * Math.min(1.6, 0.7 + bot.age);
      const steer = Math.min(1, dt * 7);
      bot.vx += ((dx / distance) * speed - bot.vx) * steer;
      bot.vy += ((dy / distance) * speed - bot.vy) * steer;
      bot.x += bot.vx * dt; bot.y += bot.vy * dt;
      const reached = distance <= 14 + (bot.target?.radius ?? 0);
      if (!reached && bot.age < SWARM.life) continue;
      bot.done = true;
      for (const enemy of targets) {
        if (!alive(enemy) || Math.hypot(enemy.x - bot.x, enemy.y - bot.y) > SWARM.radius + enemy.radius) continue;
        this.#hit(enemy, this.#ad(SWARM.damage));
      }
      this.#effects.push({ type: "blast", x: bot.x, y: bot.y, radius: SWARM.radius, rgb: "255,128,92", age: 0, duration: 0.32 });
    }
    if (this.#swarm.some((bot) => bot.done)) this.#requestShake(2, 0.1);
    this.#swarm = this.#swarm.filter((bot) => !bot.done);
  }

  // Drone Guardião: bloqueia projéteis perto de você, dá escudo e choque.
  #deployGuardian() {
    this.#guardian = { age: 0, shieldTimer: GUARDIAN.shieldEvery, zapTimer: GUARDIAN.zapEvery, angle: 0, x: 0, y: 0 };
    return true;
  }

  #updateGuardian(player, enemyManager, dt) {
    const guardian = this.#guardian;
    if (!guardian) return;
    guardian.age += dt;
    guardian.angle = (guardian.angle + dt * 3.2) % TAU;
    guardian.x = player.x + Math.cos(guardian.angle) * 30;
    guardian.y = player.y + Math.sin(guardian.angle) * 18 - 30;
    const blocked = enemyManager?.clearProjectilesIn?.(player.x, player.y, GUARDIAN.block) ?? 0;
    if (blocked > 0) this.#effects.push({ type: "intercept", x: player.x, y: player.y, radius: GUARDIAN.block, age: 0, duration: 0.3 });
    guardian.shieldTimer -= dt;
    if (guardian.shieldTimer <= 0) {
      guardian.shieldTimer += GUARDIAN.shieldEvery;
      player.addShield?.(this.#ad(GUARDIAN.shield));
    }
    guardian.zapTimer -= dt;
    if (guardian.zapTimer <= 0) {
      guardian.zapTimer += GUARDIAN.zapEvery;
      const target = this.#nearest(enemyManager?.targets ?? [], player, GUARDIAN.zapRange, enemyManager);
      if (target) {
        this.#hit(target, this.#ad(GUARDIAN.zap));
        this.#effects.push({ type: "zap", x1: guardian.x, y1: guardian.y, x2: target.x, y2: target.y, age: 0, duration: 0.16 });
      }
    }
    if (guardian.age >= GUARDIAN.duration) this.#guardian = null;
  }

  // ---------- V ----------

  #updateUltimateInput(input, context, dt) {
    const variant = this.#loadout.V;
    if (variant !== "laser-gigante") {
      input.consumeReleased?.("KeyV");
      if (!input.consumePressed("KeyV") || this.#cooldowns.V > 0) return;
      const cast = variant === "holograma-de-combate" ? this.#projectHologram(context) : this.#startOverdrive();
      if (cast) this.#startCooldown("V", COOLDOWN[variant]);
      return;
    }
    if (input.consumePressed("KeyV") && this.#cooldowns.V <= 0) {
      this.#ultimateCharging = true;
      this.#ultimateCharge = 0;
      // Soltar o V é o que dispara o laser. Um "soltou" antigo (de quando o V foi
      // apertado na recarga) disparava a ultimate na hora, sem carregar.
      if (input.isPressed("KeyV")) input.consumeReleased("KeyV");
    }
    if (this.#ultimateCharging && input.isPressed("KeyV")) {
      this.#ultimateCharge = Math.min(LASER.maxCharge, this.#ultimateCharge + dt);
      if (this.#ultimateCharge >= LASER.maxCharge) this.#fireLaser(context);
    }
    if (this.#ultimateCharging && input.consumeReleased("KeyV")) this.#fireLaser(context);
    if (!this.#ultimateCharging) input.consumeReleased("KeyV");
  }

  // Laser Gigante: quanto mais carregado, mais forte; carga alta dá o bônus vermelho/verde.
  #fireLaser({ player, enemyManager, mouse }) {
    if (!this.#ultimateCharging) return;
    const charge = this.#ultimateCharge;
    const fullyCharged = charge >= LASER.maxCharge;
    const buffTier = fullyCharged ? "green" : charge > 5 ? "red" : null;
    const damage = (this.#ad(LASER.damage) + this.#ad(LASER.perSecond) * charge) * (fullyCharged ? 1.45 : 1);
    const targets = (enemyManager?.targets ?? []).filter((enemy) => alive(enemy) && sees(enemyManager, player, enemy));
    let target = null;
    if (mouse) {
      let hovered = Infinity;
      for (const enemy of targets) {
        const distance = Math.hypot(enemy.x - mouse.x, enemy.y - mouse.y);
        if (distance <= Math.max(enemy.radius, 20) && distance < hovered) { hovered = distance; target = enemy; }
      }
    }
    if (!target) for (const enemy of targets) if (!target || enemy.health > target.health) target = enemy;
    if (target) {
      this.#effects.push({ type: "laser", x1: player.x, y1: player.y, x2: target.x, y2: target.y, age: 0, duration: 0.32,
        red: buffTier === "red", green: buffTier === "green", chargeRatio: clamp(charge / LASER.maxCharge, 0, 1) });
      this.#hit(target, damage, false);
    }
    this.#requestShake(5 + charge * 0.7, 0.3 + charge * 0.03);
    if (buffTier) { this.#ultimateBuffTimer = LASER.buffTime; this.#ultimateBuffTier = buffTier; }
    this.#startCooldown("V", COOLDOWN["laser-gigante"]);
    this.#ultimateCharging = false;
    this.#ultimateCharge = 0;
  }

  // Holograma de Combate: cópia que atira, atrai os inimigos e explode no fim.
  #projectHologram({ player, enemyManager, world, mouse }) {
    const angle = this.#aim(player, mouse);
    const reach = mouse ? Math.min(HOLOGRAM.reach, Math.hypot(mouse.x - player.x, mouse.y - player.y)) : 80;
    let spot = {
      x: clamp(player.x + Math.cos(angle) * reach, 20, world.width - 20),
      y: clamp(player.y + Math.sin(angle) * reach, 20, world.height - 20),
    };
    if (enemyManager?.obstacles) {
      spot = enemyManager.obstacles.lastClearPoint(player, spot, 8);
      enemyManager.obstacles.resolveCircle(spot, 16);
    }
    this.#hologram = { x: spot.x, y: spot.y, radius: 16, age: 0, shotTimer: 0.2, facing: angle };
    this.#effects.push({ type: "holo-in", x: spot.x, y: spot.y, age: 0, duration: 0.5 });
    this.#requestShake(3, 0.18);
    return true;
  }

  #updateHologram(player, enemyManager, dt) {
    const holo = this.#hologram;
    if (!holo) return;
    holo.age += dt;
    const targets = enemyManager?.targets ?? [];
    // Atrai: os inimigos em volta vão atrás do holograma.
    for (const enemy of targets) {
      if (alive(enemy) && Math.hypot(enemy.x - holo.x, enemy.y - holo.y) <= HOLOGRAM.lure) enemy.setTaunt?.(holo, 0.3);
    }
    holo.shotTimer -= dt;
    if (holo.shotTimer <= 0) {
      holo.shotTimer += HOLOGRAM.shotEvery;
      const target = this.#nearest(targets, holo, HOLOGRAM.shotRange, enemyManager);
      if (target) {
        holo.facing = Math.atan2(target.y - holo.y, target.x - holo.x);
        this.#hit(target, this.#ad(HOLOGRAM.shot));
        this.#effects.push({ type: "holo-shot", x1: holo.x, y1: holo.y - 14, x2: target.x, y2: target.y, age: 0, duration: 0.14 });
      }
    }
    if (holo.age < HOLOGRAM.duration) return;
    for (const enemy of targets) {
      if (!alive(enemy) || Math.hypot(enemy.x - holo.x, enemy.y - holo.y) > HOLOGRAM.blastRadius + enemy.radius) continue;
      this.#hit(enemy, this.#ad(HOLOGRAM.blast));
    }
    this.#effects.push({ type: "blast", x: holo.x, y: holo.y, radius: HOLOGRAM.blastRadius, rgb: "110,240,255", age: 0, duration: 0.55 });
    this.#requestShake(5, 0.24);
    this.#hologram = null;
  }

  // Modo Overdrive: recargas 3×, arma e corrida mais rápidas, mini-pulso a cada habilidade.
  #startOverdrive() {
    this.#timers.overdrive = OVERDRIVE.duration;
    this.#effects.push({ type: "overdrive-in", age: 0, duration: 0.6 });
    this.#requestShake(5, 0.25);
    return true;
  }

  #miniPulse({ player, enemyManager, world }) {
    for (const enemy of enemyManager?.targets ?? []) {
      if (!alive(enemy)) continue;
      const dx = enemy.x - player.x; const dy = enemy.y - player.y;
      const distance = Math.hypot(dx, dy);
      if (distance > OVERDRIVE.pulseRadius + enemy.radius || !sees(enemyManager, player, enemy)) continue;
      this.#hit(enemy, this.#ad(OVERDRIVE.pulse));
      this.#push(enemy, distance > 0.001 ? Math.atan2(dy, dx) : 0, OVERDRIVE.push, world);
    }
    this.#effects.push({ type: "pulse", x: player.x, y: player.y, age: 0, duration: 0.32, radius: OVERDRIVE.pulseRadius, color: "#ffd75a" });
  }

  // ---------- Dano e abates ----------

  #updateRiftTrails(enemyManager, deltaTime) {
    const targets = enemyManager?.targets ?? [];
    for (const effect of this.#effects) {
      if (effect.type !== "trail") continue;
      for (const enemy of targets) {
        if (!alive(enemy)) continue;
        if (distanceToSegment(enemy.x, enemy.y, effect.startX, effect.startY, effect.endX, effect.endY) <= enemy.radius + 10) {
          this.#hit(enemy, this.#ad(RIFT.trail) * deltaTime);
        }
      }
    }
  }

  // Aplica o dano com o Poder de habilidade (e o bônus do Laser, quando ativo).
  #hit(enemy, amount, withBuff = true, defeatedQueue = null) {
    if (!alive(enemy) || !(amount > 0)) return false;
    const multiplier = this.damageMultiplier * (withBuff ? this.#getBuffDamageMultiplier() : 1);
    const applied = enemy.takeDamage(amount * multiplier, { owner: this.owner });
    if (applied && enemy.dead) {
      if (defeatedQueue) defeatedQueue.push(enemy);
      else this.onEnemyDefeated(enemy, this.#enemyManager);
    }
    return applied;
  }

  onEnemyDefeated(enemy, enemyManager) {
    if (!enemy || this.#reportedDefeats.has(enemy)) return;
    const queue = [enemy];
    const targets = enemyManager?.targets ?? [];
    for (let index = 0; index < queue.length; index += 1) {
      const defeated = queue[index];
      if (!defeated || this.#reportedDefeats.has(defeated)) continue;
      this.#reportedDefeats.add(defeated);
      this.#onEnemyDefeated?.({ id: defeated.type, name: defeated.name, description: defeated.description ?? "Ameaça neutralizada: " + defeated.name + "." });
      // Núcleo Instável: às vezes o abate explode e fere quem está perto.
      if (this.#nucleusProcessed.has(defeated)) continue;
      this.#nucleusProcessed.add(defeated);
      if (Math.random() >= NUCLEUS.chance) continue;
      this.#effects.push({ type: "pulse", x: defeated.x, y: defeated.y, age: 0, duration: 0.35, radius: NUCLEUS.radius, color: "#ffbd65" });
      for (const nearby of targets) {
        if (nearby === defeated || !alive(nearby)) continue;
        if (Math.hypot(nearby.x - defeated.x, nearby.y - defeated.y) > NUCLEUS.radius + nearby.radius) continue;
        if (!sees(enemyManager, defeated, nearby)) continue;
        this.#hit(nearby, this.#ad(NUCLEUS.damage), true, queue);
      }
    }
  }

  #updateEffects(deltaTime) {
    for (const effect of this.#effects) effect.age += deltaTime;
    this.#effects = this.#effects.filter((effect) => effect.age < effect.duration);
  }

  #requestShake(strength, duration) { this.shake = shakeRequest(this.shake, strength, duration); }

  #getBuffDamageMultiplier() {
    if (this.#ultimateBuffTimer <= 0) return 1;
    return this.#ultimateBuffTier === "green" ? 1.45 : 1.25;
  }

  get weaponVisualState() {
    const chargingTier = this.#ultimateCharging && this.#ultimateCharge >= LASER.maxCharge
      ? "green"
      : this.#ultimateCharging && this.#ultimateCharge > 5 ? "red" : null;
    const tier = chargingTier ?? (this.#ultimateBuffTimer > 0 ? this.#ultimateBuffTier : null);
    return { ultimateRed: tier === "red", ultimateGreen: tier === "green" };
  }

  get weaponModifiers() {
    const buffActive = this.#ultimateBuffTimer > 0;
    return {
      damage: this.#getBuffDamageMultiplier(),
      fireRate: (this.#timers.overload > 0 ? 2 : 1) * (buffActive ? 1.25 : 1) * (this.#timers.overdrive > 0 ? OVERDRIVE.fireRate : 1),
      paused: this.#ultimateCharging,
      ultimateTier: buffActive ? this.#ultimateBuffTier : null,
      // Recuo Tático: tiros críticos por um instante.
      critChance: this.#timers.crit > 0 ? 1 : 0,
      onHit: this.#timers.explosive > 0 ? this.#onWeaponHit : undefined,
    };
  }

  // Estado de cada tecla para o HUD (formato único com os especialistas).
  get hudState() {
    const slot = (key, extra) => {
      const variant = this.#loadout[key];
      const data = abilityFor(OPERATOR_ID, key, variant);
      const cooldown = this.#cooldowns[key];
      return {
        key, variant, label: data?.short ?? data?.name ?? key,
        ready: cooldown <= 0, cooldown, maxCooldown: this.#maxCooldowns[key] || COOLDOWN[variant] || 0,
        ...extra,
      };
    };
    const q = this.#loadout.Q === "salto-de-fenda"
      ? slot("Q", { ready: this.#riftCharges > 0, cooldown: this.#riftCharges > 0 ? 0 : RIFT.recharge - this.#riftRechargeTimer, maxCooldown: RIFT.recharge,
        charges: this.#riftCharges, maxCharges: RIFT.charges, recharge: this.#riftCharges < RIFT.charges ? RIFT.recharge - this.#riftRechargeTimer : 0, rechargeMax: RIFT.recharge,
        status: `${this.#riftCharges}/${RIFT.charges}` })
      : slot("Q", {});
    const xActive = { "sobrecarga": [this.#timers.overload, OVERLOAD.duration], "barreira-de-fase": [this.#barrier?.timer ?? 0, BARRIER.duration],
      "municao-explosiva": [this.#timers.explosive, EXPLOSIVE.duration] }[this.#loadout.X] ?? [0, 0];
    const cVariant = this.#loadout.C;
    const c = cVariant === "drone-sentinela"
      ? slot("C", { ready: this.#cooldowns.C <= 0 && this.#drones.length < DRONES.max, charges: this.#drones.length, maxCharges: DRONES.max,
        chargesAreActive: true, status: `${this.#drones.length}/${DRONES.max}` })
      : cVariant === "drone-guardiao"
        ? slot("C", { active: this.#guardian ? Math.max(0, GUARDIAN.duration - this.#guardian.age) : 0, activeMax: GUARDIAN.duration })
        : slot("C", {});
    const vVariant = this.#loadout.V;
    let v;
    if (vVariant === "laser-gigante") {
      const charge = this.#ultimateCharge;
      v = slot("V", { charging: this.#ultimateCharging, chargeRatio: Math.min(1, charge / LASER.maxCharge), chargeSeconds: charge,
        chargePhase: charge >= LASER.maxCharge * 0.99 ? "green" : charge >= LASER.maxCharge / 2 ? "red" : "normal",
        active: this.#ultimateBuffTimer, activeMax: LASER.buffTime, buffTier: this.#ultimateBuffTier,
        status: this.#ultimateCharging ? charge.toFixed(1) + "/10s" : null });
    } else if (vVariant === "holograma-de-combate") {
      v = slot("V", { active: this.#hologram ? Math.max(0, HOLOGRAM.duration - this.#hologram.age) : 0, activeMax: HOLOGRAM.duration });
    } else {
      v = slot("V", { active: this.#timers.overdrive, activeMax: OVERDRIVE.duration });
    }
    return {
      operatorId: OPERATOR_ID,
      loadout: this.#loadout,
      slots: [q, slot("Z", {}), slot("X", { active: xActive[0], activeMax: xActive[1] }), c, v],
    };
  }

  // ---------- Desenho ----------

  // Cor da energia: ciano normal, vermelho ou verde com o bônus do laser.
  #tierColor(buffTier, empowered) {
    if (buffTier === "green") return "57,255,136";
    if (buffTier === "red" || empowered) return "255,49,88";
    return "85,234,255";
  }

  render(ctx, owner = null) {
    const time = performance.now() / 1000;
    ctx.save();
    if (owner && owner.health > 0) this.#renderAuras(ctx, owner, time);
    for (const bomb of this.#bombs) this.#renderBomb(ctx, bomb, time);
    if (this.#hologram) this.#renderHologram(ctx, this.#hologram, time);
    const draw = {
      trail: (effect, progress) => this.#renderRift(ctx, effect, progress, time),
      pulse: (effect, progress) => this.#renderPulse(ctx, effect, progress),
      laser: (effect, progress) => this.#renderLaser(ctx, effect, progress, time),
      "drone-shot": (effect, progress) => this.#renderDroneShot(ctx, effect, progress),
      dash: (effect, progress) => this.#renderDash(ctx, effect, progress),
      hop: (effect, progress) => this.#renderHop(ctx, effect, progress),
      blast: (effect, progress) => this.#renderBlast(ctx, effect, progress),
      shockline: (effect, progress) => this.#renderShockLine(ctx, effect, progress, time),
      magnet: (effect, progress) => this.#renderMagnet(ctx, effect, progress, time),
      "barrier-blast": (effect, progress) => this.#renderBarrierBlast(ctx, effect, progress),
      burst: (effect, progress) => this.#renderBurst(ctx, effect, progress),
      intercept: (effect, progress) => this.#renderIntercept(ctx, effect, progress),
      zap: (effect, progress) => this.#renderZap(ctx, effect, progress, time),
      "holo-shot": (effect, progress) => this.#renderHoloShot(ctx, effect, progress),
      "holo-in": (effect, progress) => this.#renderHoloIn(ctx, effect, progress),
    };
    for (const effect of this.#effects) {
      const progress = Math.min(1, effect.age / effect.duration);
      draw[effect.type]?.(effect, progress);
    }
    for (const drone of this.#drones) this.#renderDrone(ctx, drone, time);
    for (const bot of this.#swarm) this.#renderSwarmBot(ctx, bot, time);
    if (this.#guardian) this.#renderGuardian(ctx, this.#guardian, owner, time);
    ctx.restore();
  }

  #renderAuras(ctx, owner, time) {
    const { x, y } = owner;
    if (this.#timers.overload > 0) {
      // Sobrecarga: arcos elétricos estalando ao redor do operador.
      const rgb = this.#tierColor(this.#ultimateBuffTier, this.#ultimateBuffTimer > 0);
      const flicker = Math.floor(time * 14);
      additive(ctx, () => {
        glow(ctx, x, y, 46, rgb, 0.22);
        ring(ctx, x, y, 30 + Math.sin(time * 9) * 2, 1.6, rgb, 0.5);
        const random = rng(flicker * 7919);
        for (let i = 0; i < 4; i += 1) {
          const a1 = random() * TAU; const a2 = a1 + 0.5 + random() * 0.9;
          bolt(ctx, x + Math.cos(a1) * 30, y + Math.sin(a1) * 30, x + Math.cos(a2) * 34, y + Math.sin(a2) * 34, flicker * 31 + i, rgb, 0.85, 1.6, 6);
        }
      });
    }
    if (this.#barrier) {
      // Barreira de Fase: casco hexagonal girando em volta do operador.
      const fade = Math.min(1, this.#barrier.timer / 0.6);
      additive(ctx, () => {
        glow(ctx, x, y - 6, 52, "120,190,255", 0.18 * fade);
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = rgba("140,205,255", 0.75 * fade);
        hexPath(ctx, x, y - 6, 38 + Math.sin(time * 5) * 1.5, time * 0.8); ctx.stroke();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = rgba("220,240,255", 0.45 * fade);
        hexPath(ctx, x, y - 6, 31, -time * 1.1); ctx.stroke();
      });
    }
    if (this.#timers.explosive > 0) {
      // Munição Explosiva: brasas girando na ponta da arma.
      const random = rng(Math.floor(time * 12));
      additive(ctx, () => {
        glow(ctx, x, y, 34, "255,150,70", 0.16);
        for (let i = 0; i < 5; i += 1) {
          const angle = time * 4 + (i / 5) * TAU;
          glow(ctx, x + Math.cos(angle) * 22, y - 8 + Math.sin(angle) * 12, 4 + random() * 3, "255,170,90", 0.8);
        }
      });
    }
    if (this.#timers.crit > 0) {
      // Recuo Tático: mira vermelha (tiros críticos).
      additive(ctx, () => brackets(ctx, x, y - 6, 26, time * 3, "255,96,96", 0.75, 2));
    }
    if (this.#timers.overdrive > 0) {
      // Modo Overdrive: anéis dourados girando e faíscas subindo.
      const fade = Math.min(1, this.#timers.overdrive / 0.6);
      additive(ctx, () => {
        glow(ctx, x, y, 58, "255,210,90", 0.2 * fade);
        ctx.save(); ctx.translate(x, y + 6); ctx.scale(1, 0.45);
        ctx.setLineDash([10, 8]); ctx.lineDashOffset = -time * 60;
        ring(ctx, 0, 0, 40, 2.4, "255,215,90", 0.85 * fade);
        ctx.setLineDash([]);
        ring(ctx, 0, 0, 30 + Math.sin(time * 8) * 2, 1.2, "255,240,180", 0.6 * fade);
        ctx.restore();
        const random = rng(Math.floor(time * 20));
        for (let i = 0; i < 6; i += 1) {
          const px = x + (random() - 0.5) * 50; const rise = (time * 1.6 + random()) % 1;
          glow(ctx, px, y + 10 - rise * 52, 3 + random() * 2, "255,220,120", 0.8 * (1 - rise) * fade);
        }
      });
    }
    if (this.#ultimateCharging) {
      // Carga do laser: partículas sendo sugadas e um núcleo que cresce com a carga.
      const ratio = clamp(this.#ultimateCharge / LASER.maxCharge, 0, 1);
      const rgb = ratio >= 1 ? "57,255,136" : this.#ultimateCharge > 5 ? "255,49,88" : "85,234,255";
      additive(ctx, () => {
        glow(ctx, x, y, 30 + ratio * 40, rgb, 0.25 + ratio * 0.35);
        ring(ctx, x, y, 58 - ratio * 26, 1.5 + ratio * 2, rgb, 0.4 + ratio * 0.5);
        const random = rng(4242);
        for (let i = 0; i < 16; i += 1) {
          const angle = random() * TAU + time * 0.6;
          const phase = (time * (1.2 + ratio * 1.6) + random()) % 1;
          const distance = 76 * (1 - phase) + 10;
          const px = x + Math.cos(angle) * distance; const py = y + Math.sin(angle) * distance;
          ctx.strokeStyle = rgba(rgb, phase);
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + Math.cos(angle) * 9, py + Math.sin(angle) * 9); ctx.stroke();
        }
        brackets(ctx, x, y, 44 - ratio * 10, time * (2 + ratio * 6), rgb, 0.5 + ratio * 0.4, 2);
      });
    }
  }

  // Salto de Fenda: rasgo dimensional entre a origem e o destino.
  #renderRift(ctx, effect, progress, time) {
    const rgb = this.#tierColor(effect.buffTier, effect.empowered);
    const fade = 1 - easeIn(progress);
    const seed = seedFrom(effect.startX, effect.startY, effect.endX, effect.endY);
    const { startX: x1, startY: y1, endX: x2, endY: y2 } = effect;
    additive(ctx, () => {
      ctx.lineCap = "round";
      ctx.lineWidth = 26 * (1 - progress * 0.5);
      ctx.strokeStyle = rgba(rgb, 0.12 * fade);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      const shimmer = Math.floor(time * 10);
      bolt(ctx, x1, y1, x2, y2, seed + shimmer, rgb, 0.9 * fade, 3.2 * (1 - progress * 0.4), 9);
      bolt(ctx, x1, y1, x2, y2, seed * 3 + shimmer, rgb, 0.45 * fade, 1.6, 15);
      const random = rng(seed);
      for (let i = 0; i < 22; i += 1) {
        const t = random();
        const drift = Math.sin(time * 3 + i) * 10 + (random() - 0.5) * 16;
        const length = Math.hypot(x2 - x1, y2 - y1) || 1;
        const nx = -(y2 - y1) / length; const ny = (x2 - x1) / length;
        const px = x1 + (x2 - x1) * t + nx * drift;
        const py = y1 + (y2 - y1) * t + ny * drift - progress * 26 * random();
        glow(ctx, px, py, 5 + random() * 4, rgb, 0.7 * fade);
      }
      for (const [px, py, direction] of [[x1, y1, 1], [x2, y2, -1]]) {
        const radius = 22 * (1 - progress * 0.6);
        glow(ctx, px, py, radius * 1.8, rgb, 0.45 * fade);
        ctx.save();
        ctx.translate(px, py);
        ctx.scale(1, 0.55);
        ctx.setLineDash([8, 7]);
        ctx.lineDashOffset = time * 40 * direction;
        ring(ctx, 0, 0, radius, 2.4, rgb, fade);
        ctx.setLineDash([]);
        ring(ctx, 0, 0, radius * 0.55, 1.6, rgb, 0.7 * fade);
        ctx.restore();
      }
    });
  }

  // Investida de Pulso: rastro sólido com silhuetas fantasma ao longo do caminho.
  #renderDash(ctx, effect, progress) {
    const fade = 1 - easeIn(progress);
    const { startX: x1, startY: y1, endX: x2, endY: y2 } = effect;
    const length = Math.hypot(x2 - x1, y2 - y1) || 1;
    const ux = (x2 - x1) / length; const uy = (y2 - y1) / length;
    additive(ctx, () => {
      beam(ctx, x1, y1, x2, y2, 14 * fade + 2, "120,240,255", 0.8 * fade);
      for (let i = 1; i <= 5; i += 1) {
        const t = i / 6;
        const px = x1 + (x2 - x1) * t; const py = y1 + (y2 - y1) * t;
        const alpha = (0.2 + t * 0.5) * fade;
        ctx.fillStyle = rgba("150,245,255", alpha * 0.55);
        ctx.beginPath(); ctx.ellipse(px, py - 14, 10, 18, 0, 0, TAU); ctx.fill();
        glow(ctx, px, py - 14, 20, "120,240,255", alpha * 0.5);
      }
      // Linhas de velocidade dos dois lados.
      for (const side of [-1, 1]) {
        const ox = -uy * 16 * side; const oy = ux * 16 * side;
        ctx.strokeStyle = rgba("220,250,255", 0.7 * fade);
        ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(x1 + ox + ux * length * progress * 0.4, y1 + oy + uy * length * progress * 0.4); ctx.lineTo(x2 + ox, y2 + oy); ctx.stroke();
      }
      glow(ctx, x2, y2, 30 + effect.hits * 4, "120,240,255", 0.7 * fade);
      if (effect.hits) sparks(ctx, x2, y2, seedFrom(x2, y2), 10 + effect.hits * 2, progress, 60, "200,250,255", 2);
    });
  }

  // Recuo Tático: arco do salto para trás.
  #renderHop(ctx, effect, progress) {
    const fade = 1 - progress;
    const { startX: x1, startY: y1, endX: x2, endY: y2 } = effect;
    additive(ctx, () => {
      ctx.strokeStyle = rgba("255,200,110", 0.75 * fade);
      ctx.lineWidth = 3 * fade + 1;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo((x1 + x2) / 2, (y1 + y2) / 2 - 60, x2, y2);
      ctx.stroke();
      ctx.setLineDash([]);
      glow(ctx, x2, y2, 22, "255,210,130", 0.5 * fade);
    });
  }

  // Carga de choque piscando cada vez mais rápido até explodir.
  #renderBomb(ctx, bomb, time) {
    const left = clamp(bomb.timer / (bomb.total || HOP.fuse), 0, 1);
    const blink = Math.sin(time * (18 + (1 - left) * 40)) > 0;
    ctx.fillStyle = "rgba(0, 0, 0, .3)";
    ctx.beginPath(); ctx.ellipse(bomb.x, bomb.y + 6, 9, 3.5, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = "#2a2f3a";
    ctx.fillRect(bomb.x - 6, bomb.y - 6, 12, 10);
    ctx.fillStyle = blink ? "#ffd36a" : "#7a5a20";
    ctx.fillRect(bomb.x - 2, bomb.y - 4, 4, 4);
    additive(ctx, () => {
      glow(ctx, bomb.x, bomb.y - 2, 18 + (1 - left) * 10, "255,196,92", blink ? 0.7 : 0.3);
      ctx.setLineDash([5, 5]);
      ring(ctx, bomb.x, bomb.y, HOP.radius * (0.4 + (1 - left) * 0.6), 1.2, "255,196,92", 0.35);
      ctx.setLineDash([]);
    });
  }

  // Explosão genérica (carga, micro-drone, holograma), na cor do efeito.
  #renderBlast(ctx, effect, progress) {
    const rgb = effect.rgb ?? "255,196,92";
    const radius = effect.radius * easeOut(progress);
    const fade = 1 - progress;
    const seed = seedFrom(effect.x, effect.y, effect.radius);
    additive(ctx, () => {
      glow(ctx, effect.x, effect.y, effect.radius * (0.5 + progress * 0.4), rgb, 0.8 * fade * fade);
      ring(ctx, effect.x, effect.y, radius, 6 * fade + 1, rgb, fade);
      sparks(ctx, effect.x, effect.y, seed, 14, progress, effect.radius * 1.1, rgb, 2.2);
    });
  }

  // Disparo de Choque: faixa larga com arcos elétricos correndo até o fim.
  #renderShockLine(ctx, effect, progress, time) {
    const fade = 1 - easeIn(progress);
    const { startX: x1, startY: y1, endX: x2, endY: y2 } = effect;
    const reach = easeOut(Math.min(1, progress * 3));
    const ex = x1 + (x2 - x1) * reach; const ey = y1 + (y2 - y1) * reach;
    const seed = seedFrom(x1, y1, x2, y2);
    additive(ctx, () => {
      beam(ctx, x1, y1, ex, ey, SHOCK.width * 0.5 * fade + 4, "130,220,255", 0.55 * fade);
      const flicker = Math.floor(time * 16);
      for (let i = 0; i < 3; i += 1) bolt(ctx, x1, y1, ex, ey, seed + flicker + i * 13, "210,245,255", 0.85 * fade, 2, SHOCK.width * 0.35);
      glow(ctx, ex, ey, 40 * fade + 10, "160,230,255", 0.8 * fade);
    });
  }

  // Pulso Magnético: anéis fechando para o centro e linhas de quem foi puxado.
  #renderMagnet(ctx, effect, progress, time) {
    const fade = 1 - progress;
    additive(ctx, () => {
      for (let i = 0; i < 3; i += 1) {
        const phase = (progress * 1.6 + i / 3) % 1;
        ring(ctx, effect.x, effect.y, effect.radius * (1 - phase), 2.5 * fade + 0.5, "185,140,255", fade * (1 - phase * 0.4));
      }
      for (const point of effect.lines ?? []) {
        ctx.strokeStyle = rgba("200,165,255", 0.6 * fade);
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 6]); ctx.lineDashOffset = time * 50;
        ctx.beginPath(); ctx.moveTo(point.x, point.y); ctx.lineTo(effect.x, effect.y); ctx.stroke();
        ctx.setLineDash([]);
      }
      glow(ctx, effect.x, effect.y, 46, "185,140,255", 0.6 * fade);
    });
  }

  #renderBarrierBlast(ctx, effect, progress) {
    const fade = 1 - progress;
    const radius = effect.radius * easeOut(progress);
    additive(ctx, () => {
      glow(ctx, effect.x, effect.y, effect.radius * 0.7, "140,205,255", 0.6 * fade);
      ctx.lineWidth = 4 * fade + 1;
      ctx.strokeStyle = rgba("170,220,255", fade);
      hexPath(ctx, effect.x, effect.y, radius, progress * 2); ctx.stroke();
      sparks(ctx, effect.x, effect.y, seedFrom(effect.x, effect.y), 16, progress, effect.radius, "200,230,255", 2.4);
    });
  }

  #renderBurst(ctx, effect, progress) {
    const fade = 1 - progress;
    additive(ctx, () => {
      glow(ctx, effect.x, effect.y, effect.radius * (0.3 + progress * 0.7), "255,150,70", 0.75 * fade);
      ring(ctx, effect.x, effect.y, effect.radius * easeOut(progress), 2.5 * fade + 0.5, "255,190,110", fade);
    });
  }

  #renderIntercept(ctx, effect, progress) {
    const fade = 1 - progress;
    additive(ctx, () => {
      ctx.lineWidth = 2.5 * fade + 0.5;
      ctx.strokeStyle = rgba("90,255,200", fade);
      hexPath(ctx, effect.x, effect.y - 6, effect.radius * (0.8 + progress * 0.25), 0); ctx.stroke();
    });
  }

  #renderZap(ctx, effect, progress, time) {
    const fade = 1 - progress;
    additive(ctx, () => {
      bolt(ctx, effect.x1, effect.y1, effect.x2, effect.y2, seedFrom(effect.x2, effect.y2) + Math.floor(time * 30), "90,255,200", fade, 2, 8);
      glow(ctx, effect.x2, effect.y2, 16, "90,255,200", fade);
    });
  }

  #renderLaserLike(ctx, x1, y1, x2, y2, width, rgb, fade) {
    additive(ctx, () => {
      beam(ctx, x1, y1, x2, y2, width, rgb, fade);
      glow(ctx, x2, y2, 14, rgb, fade);
    });
  }

  // Onda de Pulso (e as explosões do Núcleo Instável e do Overdrive).
  #renderPulse(ctx, effect, progress) {
    const nucleus = effect.color === "#ffbd65";
    const overdrive = effect.color === "#ffd75a";
    const rgb = nucleus ? "255,170,80" : overdrive ? "255,215,90" : this.#tierColor(effect.buffTier, effect.empowered);
    const radius = effect.radius * easeOut(progress);
    const fade = 1 - progress;
    const seed = seedFrom(effect.x, effect.y, effect.radius);
    additive(ctx, () => {
      glow(ctx, effect.x, effect.y, effect.radius * (0.35 + progress * 0.4), rgb, 0.7 * fade * fade);
      ring(ctx, effect.x, effect.y, radius, 7 * fade + 1, rgb, fade);
      ring(ctx, effect.x, effect.y, radius * 0.72, 2.5 * fade + 0.5, rgb, 0.6 * fade);
      const random = rng(seed);
      ctx.lineCap = "round";
      for (let i = 0; i < 16; i += 1) {
        const angle = random() * TAU;
        const inner = radius * (0.55 + random() * 0.2); const outer = radius * (0.92 + random() * 0.12);
        ctx.lineWidth = 2;
        ctx.strokeStyle = rgba(rgb, 0.75 * fade);
        ctx.beginPath();
        ctx.moveTo(effect.x + Math.cos(angle) * inner, effect.y + Math.sin(angle) * inner);
        ctx.lineTo(effect.x + Math.cos(angle) * outer, effect.y + Math.sin(angle) * outer);
        ctx.stroke();
      }
      if (nucleus) sparks(ctx, effect.x, effect.y, seed, 14, progress, effect.radius * 1.1, "255,210,140", 2);
    });
  }

  // Laser Gigante: feixe em camadas com espiral de energia e impacto radiante.
  #renderLaser(ctx, effect, progress, time) {
    const rgb = effect.green ? "57,255,136" : effect.red ? "255,49,88" : "138,245,255";
    const charge = effect.chargeRatio ?? 0;
    const width = (10 + charge * 50) * (1 - progress * 0.35) * 0.55 + 3;
    const fade = 1 - easeIn(progress);
    const { x1, y1, x2, y2 } = effect;
    const length = Math.hypot(x2 - x1, y2 - y1) || 1;
    const ux = (x2 - x1) / length; const uy = (y2 - y1) / length;
    additive(ctx, () => {
      beam(ctx, x1, y1, x2, y2, width, rgb, fade);
      for (const phaseShift of [0, Math.PI]) {
        ctx.beginPath();
        for (let d = 0; d <= length; d += 6) {
          const wave = Math.sin(d * 0.06 - time * 26 + phaseShift) * width * 0.9;
          const px = x1 + ux * d - uy * wave; const py = y1 + uy * d + ux * wave;
          if (d === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = rgba("255,255,255", 0.55 * fade);
        ctx.stroke();
      }
      glow(ctx, x1, y1, width * 2.6, rgb, 0.8 * fade);
      glow(ctx, x2, y2, width * 3.4 + 20, rgb, fade);
      ring(ctx, x2, y2, (18 + charge * 30) * easeOut(progress) + 8, 3 * fade + 1, rgb, fade);
      sparks(ctx, x2, y2, seedFrom(x2, y2), 18, progress, 70 + charge * 60, rgb, 2.5);
    });
  }

  #renderDroneShot(ctx, effect, progress) {
    this.#renderLaserLike(ctx, effect.x1, effect.y1, effect.x2, effect.y2, effect.empowered ? 3 : 2,
      this.#tierColor(effect.buffTier, effect.empowered), 1 - progress);
  }

  #renderHoloShot(ctx, effect, progress) {
    this.#renderLaserLike(ctx, effect.x1, effect.y1, effect.x2, effect.y2, 2.4, "110,240,255", 1 - progress);
  }

  #renderHoloIn(ctx, effect, progress) {
    const fade = 1 - progress;
    additive(ctx, () => {
      beam(ctx, effect.x, effect.y - 160 * fade, effect.x, effect.y, 18 * fade + 2, "110,240,255", fade);
      ring(ctx, effect.x, effect.y, 40 * easeOut(progress), 3 * fade, "110,240,255", fade);
    });
  }

  // Holograma de Combate: silhueta translúcida com linhas de varredura.
  #renderHologram(ctx, holo, time) {
    const left = HOLOGRAM.duration - holo.age;
    const flicker = left < 2 ? (Math.sin(time * 30) > -0.3 ? 1 : 0.35) : 0.85 + Math.sin(time * 9) * 0.1;
    const { x, y } = holo;
    ctx.save();
    ctx.globalAlpha = flicker;
    // Base projetora no chão.
    additive(ctx, () => {
      ctx.save(); ctx.translate(x, y + 18); ctx.scale(1, 0.4);
      ring(ctx, 0, 0, 22, 2, "110,240,255", 0.8);
      ctx.restore();
      glow(ctx, x, y + 18, 26, "110,240,255", 0.35);
    });
    // Corpo: cabeça, tronco e arma, em ciano translúcido.
    ctx.fillStyle = "rgba(110, 240, 255, .32)";
    ctx.strokeStyle = "rgba(170, 250, 255, .85)";
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(x, y - 26, 7, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - 9, y - 17); ctx.lineTo(x + 9, y - 17); ctx.lineTo(x + 7, y + 4); ctx.lineTo(x + 4, y + 16);
    ctx.lineTo(x - 4, y + 16); ctx.lineTo(x - 7, y + 4); ctx.closePath();
    ctx.fill(); ctx.stroke();
    const gx = Math.cos(holo.facing) * 18; const gy = Math.sin(holo.facing) * 10;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x, y - 8); ctx.lineTo(x + gx, y - 8 + gy); ctx.stroke();
    // Linhas de varredura subindo.
    ctx.lineWidth = 1;
    for (let i = 0; i < 4; i += 1) {
      const line = y + 16 - (((time * 40) + i * 12) % 50);
      ctx.strokeStyle = "rgba(210, 252, 255, .55)";
      ctx.beginPath(); ctx.moveTo(x - 10, line); ctx.lineTo(x + 10, line); ctx.stroke();
    }
    ctx.restore();
    additive(ctx, () => glow(ctx, x, y - 6, 34, "110,240,255", 0.3 * flicker));
  }

  // Drone Sentinela: casco hexagonal, rotores girando e propulsor.
  #renderDrone(ctx, drone, time) {
    const rgb = this.#tierColor(this.#ultimateBuffTier, this.#ultimateBuffTimer > 0);
    const bob = Math.sin(drone.age * 5 + drone.slot) * 2;
    const x = drone.x; const y = drone.y + bob;
    const life = drone.age > DRONES.duration - 1 ? Math.max(0.25, (Math.sin(time * 30) + 1) / 2) : 1;
    ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
    ctx.beginPath(); ctx.ellipse(x, y + 26, 11, 4, 0, 0, TAU); ctx.fill();
    additive(ctx, () => {
      glow(ctx, x, y + 9, 14, rgb, 0.5 * life);
      glow(ctx, x, y, 22, rgb, 0.22 * life);
    });
    ctx.save();
    ctx.globalAlpha = life;
    for (let i = 0; i < 4; i += 1) {
      const angle = Math.PI / 4 + (i / 4) * TAU;
      const rx = x + Math.cos(angle) * 12; const ry = y + Math.sin(angle) * 8;
      ctx.fillStyle = "#14222f";
      ctx.beginPath(); ctx.arc(rx, ry, 4, 0, TAU); ctx.fill();
      ctx.strokeStyle = rgba(rgb, 0.8);
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.ellipse(rx, ry, 6, 2.2, time * 30 + i, 0, TAU); ctx.stroke();
    }
    ctx.fillStyle = "#1b3446";
    hexPath(ctx, x, y, 9, time * 0.8 + drone.slot);
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = rgba(rgb, 0.95);
    ctx.stroke();
    ctx.fillStyle = "#e9fdff";
    ctx.beginPath(); ctx.arc(x, y, 2.6 + Math.sin(time * 8) * 0.6, 0, TAU); ctx.fill();
    ctx.restore();
  }

  // Micro-drone kamikaze: triângulo com rastro alaranjado.
  #renderSwarmBot(ctx, bot, time) {
    const angle = Math.atan2(bot.vy ?? 0, bot.vx ?? 1);
    additive(ctx, () => {
      glow(ctx, bot.x - Math.cos(angle) * 8, bot.y - Math.sin(angle) * 8, 10, "255,128,92", 0.6);
    });
    ctx.save();
    ctx.translate(bot.x, bot.y);
    ctx.rotate(angle);
    ctx.fillStyle = "#2b1f24";
    ctx.strokeStyle = Math.sin(time * 40 + bot.x) > 0 ? "#ffb08a" : "#ff6b4a";
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(-5, -4.5); ctx.lineTo(-3, 0); ctx.lineTo(-5, 4.5); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  // Drone Guardião: disco com escudo hexagonal e luz verde-água.
  #renderGuardian(ctx, guardian, owner, time) {
    const life = GUARDIAN.duration - guardian.age < 1.5 ? Math.max(0.3, (Math.sin(time * 26) + 1) / 2) : 1;
    const { x, y } = guardian;
    ctx.fillStyle = "rgba(0, 0, 0, .25)";
    ctx.beginPath(); ctx.ellipse(x, y + 30, 10, 3.5, 0, 0, TAU); ctx.fill();
    additive(ctx, () => {
      glow(ctx, x, y, 24, "90,255,200", 0.35 * life);
      if (owner) {
        ctx.save(); ctx.translate(owner.x, owner.y + 6); ctx.scale(1, 0.45);
        ctx.setLineDash([6, 10]); ctx.lineDashOffset = time * 30;
        ring(ctx, 0, 0, GUARDIAN.block, 1.2, "90,255,200", 0.35 * life);
        ctx.setLineDash([]);
        ctx.restore();
      }
    });
    ctx.save();
    ctx.globalAlpha = life;
    ctx.fillStyle = "#16302e";
    ctx.beginPath(); ctx.ellipse(x, y, 11, 7, 0, 0, TAU); ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = "#5affc8";
    hexPath(ctx, x, y, 8, time * 1.5); ctx.stroke();
    ctx.fillStyle = "#e6fff6";
    ctx.beginPath(); ctx.arc(x, y, 2.4, 0, TAU); ctx.fill();
    ctx.restore();
  }

  // ---------- Rede ----------

  // Multijogador: estado visual e da HUD enviado ao convidado.
  get netState() {
    return toWire({
      lo: this.#loadout,
      cd: this.#cooldowns, mcd: this.#maxCooldowns,
      riftCharges: this.#riftCharges, riftRechargeTimer: this.#riftRechargeTimer,
      tm: this.#timers, br: this.#barrier,
      ultimateBuffTimer: this.#ultimateBuffTimer, ultimateBuffTier: this.#ultimateBuffTier,
      ultimateCharging: this.#ultimateCharging, ultimateCharge: this.#ultimateCharge,
      drones: this.#drones.map((drone) => ({ slot: drone.slot, angle: drone.angle, age: drone.age, x: drone.x, y: drone.y })),
      sw: this.#swarm.map((bot) => ({ x: bot.x, y: bot.y, vx: bot.vx, vy: bot.vy })),
      gd: this.#guardian, hg: this.#hologram && { x: this.#hologram.x, y: this.#hologram.y, age: this.#hologram.age, facing: this.#hologram.facing },
      bb: this.#bombs,
      effects: this.#effects,
      sk: [this.shake.seq, this.shake.strength, this.shake.duration],
      dm: this.damageMultiplier,
      ad: this.attackDamage,
    });
  }

  applyNetState(state) {
    if (!state) return;
    if (state.lo) this.#loadout = normalizeLoadout(OPERATOR_ID, state.lo);
    this.#cooldowns = { Q: 0, Z: 0, X: 0, C: 0, V: 0, ...(state.cd ?? {}) };
    this.#maxCooldowns = { Q: 0, Z: 0, X: 0, C: 0, V: 0, ...(state.mcd ?? {}) };
    this.#riftCharges = Number(state.riftCharges) || 0;
    this.#riftRechargeTimer = Number(state.riftRechargeTimer) || 0;
    this.#timers = { overload: 0, explosive: 0, overdrive: 0, crit: 0, guard: 0, ...(state.tm ?? {}) };
    this.#barrier = state.br ?? null;
    this.#ultimateBuffTimer = Number(state.ultimateBuffTimer) || 0;
    this.#ultimateBuffTier = state.ultimateBuffTier ?? null;
    this.#ultimateCharging = state.ultimateCharging === true;
    this.#ultimateCharge = Number(state.ultimateCharge) || 0;
    this.#drones = Array.isArray(state.drones) ? state.drones : [];
    this.#swarm = Array.isArray(state.sw) ? state.sw : [];
    this.#guardian = state.gd ?? null;
    this.#hologram = state.hg ? { ...state.hg, radius: 16 } : null;
    this.#bombs = Array.isArray(state.bb) ? state.bb : [];
    this.#effects = Array.isArray(state.effects) ? state.effects : [];
    if (Number.isFinite(state.dm)) this.damageMultiplier = state.dm;
    if (Number.isFinite(state.ad)) this.attackDamage = state.ad;
    if (Array.isArray(state.sk)) this.shake = { seq: Number(state.sk[0]) || 0, strength: Number(state.sk[1]) || 0, duration: Number(state.sk[2]) || 0 };
  }

  // Convidado: avança o visual entre um estado e outro.
  advanceNet(deltaTime) {
    this.#updateEffects(deltaTime);
    for (const drone of this.#drones) drone.age += deltaTime;
    for (const bot of this.#swarm) { bot.x += (bot.vx ?? 0) * deltaTime; bot.y += (bot.vy ?? 0) * deltaTime; }
    if (this.#hologram) this.#hologram.age += deltaTime;
    if (this.#guardian) this.#guardian.age += deltaTime;
  }

  cancelCharge() {
    this.#ultimateCharging = false;
    this.#ultimateCharge = 0;
  }

  reset() {
    this.#cooldowns = { Q: 0, Z: 0, X: 0, C: 0, V: 0 };
    this.#maxCooldowns = { Q: 0, Z: 0, X: 0, C: 0, V: 0 };
    this.#riftCharges = RIFT.charges;
    this.#riftRechargeTimer = 0;
    this.#timers = { overload: 0, explosive: 0, overdrive: 0, crit: 0, guard: 0 };
    this.#barrier = null;
    this.#ultimateBuffTimer = 0;
    this.#ultimateBuffTier = null;
    this.#ultimateCharging = false;
    this.#ultimateCharge = 0;
    this.#lastWave = 0;
    this.#lastResourceWave = 0;
    this.#drones = [];
    this.#droneOrbitAngle = 0;
    this.#swarm = [];
    this.#guardian = null;
    this.#hologram = null;
    this.#bombs = [];
    this.#effects = [];
    this.#guarding = false;
    this.#reportedDefeats = new WeakSet();
    this.#nucleusProcessed = new WeakSet();
  }
}
