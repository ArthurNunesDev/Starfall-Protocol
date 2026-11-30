// M3A3 Bradley: veículo de combate blindado estacionado em cada mapa.
// Só dirige quem tem o aprimoramento prata "Motorista de Tanque": chegue perto
// e aperte F para entrar (F de novo para sair). Dentro dele o operador não leva
// dano: quem apanha é a blindagem do tanque. A blindagem NÃO se recupera sozinha:
// só quem tem o aprimoramento ouro "Reparador de Máquinas" conserta (a pé, perto
// do tanque, ou com o Reparo de Campo no C). Se ela zerar, o Bradley explode, o
// motorista é ejetado e um tanque novo chega à garagem 90 s depois.
//
// Armas (no lugar da arma e das habilidades do operador enquanto dirige):
//   canhão 25 mm automático · Q míssil TOW · Z fumaça · X investida blindada
//   C reparo de campo · V salva de TOW. Passar por cima de inimigos atropela.
//
// O anfitrião simula tudo; o convidado só desenha o estado recebido.
import { slotKeyLabel } from "./keybinds.js";
import { additive, glow, ring, sparks, easeOut, TAU } from "./fx.js";
import { indexOfOwner, ownerOf } from "../data/squad.js";

export const VEHICLE_RADIUS = 34;
const ART_SCALE = 1.12;
const ENTER_DISTANCE = 92;
const MAX_SPEED = 210;
const ACCELERATION = 520;
const TURN_RATE = 3.4;
const TURRET_RATE = 7;
const ARMOR = 0.75;
const HIT_COOLDOWN = 0.15;
const RESPAWN_TIME = 90;
// Blindagem: base + por wave (bem menos que antes; não se cura sozinha).
const ARMOR_BASE = 220;
const ARMOR_PER_WAVE = 30;
// Reparador de Máquinas: conserto a pé, encostado no tanque (% da blindagem por segundo).
const WELD_RATE = 0.04;
export const WELD_DISTANCE = 80;
const CANNON = { damage: 4, interval: 0.28, range: 460, speed: 950, splash: 30 };
const CRUSH = { damage: 12, interval: 0.6, minSpeed: 70 };
const TOW = { damage: 55, splash: 25, radius: 95, range: 620, cooldown: 7 };
const SMOKE = { radius: 170, duration: 6, cooldown: 18 };
const DASH = { duration: 2.5, speed: 1.75, cooldown: 14 };
const REPAIR = { share: 0.25, duration: 3, cooldown: 35 };
const SALVO = { missiles: 6, damage: 40, splash: 20, radius: 80, range: 650, cooldown: 45 };

// Ficha mostrada no tooltip do HUD (mesmo formato da ficha dos operadores).
const stat = (label, value) => ({ label, value });
export const BRADLEY_INFO = Object.freeze({
  id: "bradley", name: "M3A3 Bradley", className: "Veículo blindado",
  weapon: { name: "Canhão 25 mm", description: "Canhão automático na torre. Mira sozinho no inimigo mais perto (ou no cursor, com a mira pelo cursor) e cada tiro explode um pouco.", damage: CANNON.damage, interval: CANNON.interval, targetRange: CANNON.range },
  abilities: [
    { key: "Q", name: "Míssil TOW", category: "ofensiva", description: "Míssil guiado no inimigo mais forte à vista (ou no que está sob o cursor). Explode no impacto.", stats: [stat("Dano", String(TOW.damage)), stat("Dano em área", `${TOW.splash} (raio ${TOW.radius})`), stat("Alcance", String(TOW.range)), stat("Recarga", `${TOW.cooldown} s`)] },
    { key: "Z", name: "Fumaça", category: "defensiva", description: "Lança granadas de fumaça em volta do tanque. Projéteis inimigos somem na fumaça e o tanque recebe metade do dano dentro dela.", stats: [stat("Raio", String(SMOKE.radius)), stat("Duração", `${SMOKE.duration} s`), stat("Proteção", "metade do dano dentro dela"), stat("Recarga", `${SMOKE.cooldown} s`)] },
    { key: "X", name: "Investida Blindada", category: "mobilidade", description: "Motor no máximo: muito mais velocidade e o atropelamento causa o triplo de dano e empurra.", stats: [stat("Velocidade", `+${Math.round((DASH.speed - 1) * 100)}%`), stat("Dano de atropelamento", `${CRUSH.damage * 3} por inimigo`), stat("Duração", `${String(DASH.duration).replace(".", ",")} s`), stat("Recarga", `${DASH.cooldown} s`)] },
    { key: "C", name: "Reparo de Campo", category: "defensiva", description: "Só com o aprimoramento ouro Reparador de Máquinas: o motorista conserta a blindagem durante alguns segundos. Sem ele, o tanque não se recupera.", stats: [stat("Reparo", `${Math.round(REPAIR.share * 100)}% da blindagem`), stat("Duração", `${REPAIR.duration} s`), stat("Recarga", `${REPAIR.cooldown} s`), stat("Requer", "Reparador de Máquinas")] },
  ],
  ultimate: { key: "V", name: "Salva de TOW", description: "Dispara uma salva de mísseis guiados, um em cada inimigo diferente à vista.", stats: [stat("Mísseis", String(SALVO.missiles)), stat("Dano por míssil", String(SALVO.damage)), stat("Dano em área", `${SALVO.splash} (raio ${SALVO.radius})`), stat("Alcance", String(SALVO.range)), stat("Recarga", `${SALVO.cooldown} s`)] },
  armor: [stat("Blindagem", `${ARMOR_BASE} + ${ARMOR_PER_WAVE} por wave`), stat("Dano recebido", `−${Math.round((1 - ARMOR) * 100)}%`), stat("Conserto", "Só com Reparador de Máquinas"), stat("Atropelar", `${CRUSH.damage} por inimigo`), stat("Tanque novo após destruído", `${RESPAWN_TIME} s`)],
});

const SLOT_INFO = [
  { key: "Q", label: "TOW", cooldown: "tow", max: TOW.cooldown },
  { key: "Z", label: "Fumaça", cooldown: "smoke", max: SMOKE.cooldown },
  { key: "X", label: "Investida", cooldown: "dash", max: DASH.cooldown },
  { key: "C", label: "Reparo", cooldown: "repair", max: REPAIR.cooldown },
  { key: "V", label: "Salva", cooldown: "salvo", max: SALVO.cooldown },
];

const waveScale = (wave) => 1 + 0.1 * (Math.max(1, wave) - 1);
// Multiplicador de dano do tanque pela wave (tooltip do HUD usa o mesmo).
export const vehicleDamageScale = waveScale;
const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const turnTowards = (current, target, maxStep) => {
  const diff = angleDiff(target, current);
  return current + Math.max(-maxStep, Math.min(maxStep, diff));
};
const round = (value, decimals = 0) => { const f = 10 ** decimals; return Math.round((Number(value) || 0) * f) / f; };

// Ponto livre para estacionar: perto do centro e com espaço em volta para
// sair dirigindo (procura primeiro uma clareira grande, depois menores).
export function vehicleSpot(world, obstacles) {
  const cx = world.width / 2; const cy = world.height / 2;
  const clear = (x, y, radius) => {
    if (!obstacles) return true;
    if (obstacles.pointBlocked(x, y)) return false;
    for (const distance of [VEHICLE_RADIUS + 6, radius]) {
      for (let a = 0; a < 12; a += 1) {
        if (obstacles.pointBlocked(x + Math.cos(a / 12 * TAU) * distance, y + Math.sin(a / 12 * TAU) * distance)) return false;
      }
    }
    return true;
  };
  for (const room of [120, 90, 60, VEHICLE_RADIUS + 6]) {
    for (let ring = 0; ring < 14; ring += 1) {
      const distance = 260 + ring * 60;
      for (let step = 0; step < 16; step += 1) {
        const angle = (step / 16) * TAU + ring * 0.37;
        const x = cx + Math.cos(angle) * distance; const y = cy + Math.sin(angle) * distance * 0.75;
        if (x < 140 || y < 140 || x > world.width - 140 || y > world.height - 140) continue;
        if (clear(x, y, room)) return { x: Math.round(x), y: Math.round(y) };
      }
    }
  }
  return { x: cx + 300, y: cy };
}

export class Vehicle {
  radius = VEHICLE_RADIUS;
  // Dono de quem dirige ("host", "g1"…"g4") ou null.
  driver = null;
  hull = -Math.PI / 2;
  turret = -Math.PI / 2;
  hp = ARMOR_BASE + ARMOR_PER_WAVE;
  maxHp = ARMOR_BASE + ARMOR_PER_WAVE;
  // Alguém com Reparador de Máquinas soldando a blindagem (faíscas).
  welding = 0;
  destroyedTimer = 0;
  vx = 0;
  vy = 0;
  track = 0;
  cooldowns = { tow: 0, smoke: 0, dash: 0, repair: 0, salvo: 0 };
  dashTimer = 0;
  repairTimer = 0;
  flash = 0;
  projectiles = [];
  missiles = [];
  explosions = [];
  smokes = [];
  // Contadores para os sons (e para o convidado saber o que tocar).
  shots = 0;
  launches = 0;
  blasts = 0;
  hits = 0;
  entries = 0;
  #hurt = false;
  #fireTimer = 0;
  #hitCooldown = 0;
  #crushed = new WeakMap();
  #netTarget = null;
  #netAge = 0;
  #puffs = [];
  // Faíscas da solda (Reparador de Máquinas).
  #weldSparks = [];

  constructor(spot) {
    this.baseX = spot.x; this.baseY = spot.y;
    this.x = spot.x; this.y = spot.y;
  }

  get destroyed() { return this.destroyedTimer > 0; }
  get speed() { return Math.hypot(this.vx, this.vy); }
  get inSmoke() { return this.smokes.some((smoke) => Math.hypot(smoke.x - this.x, smoke.y - this.y) <= smoke.radius); }

  canEnter(player) {
    return !this.destroyed && !this.driver && player.health > 0 && Math.hypot(player.x - this.x, player.y - this.y) <= ENTER_DISTANCE;
  }

  near(player, distance = ENTER_DISTANCE) { return Math.hypot(player.x - this.x, player.y - this.y) <= distance; }

  // A blindagem máxima cresce com a wave, mas a atual não sobe junto (não é cura).
  scaleArmor(wave) {
    this.maxHp = Math.max(this.maxHp, ARMOR_BASE + ARMOR_PER_WAVE * Math.max(1, wave));
    this.hp = Math.min(this.hp, this.maxHp);
  }

  // Reparador de Máquinas a pé, encostado no tanque: solda a blindagem.
  weld(deltaTime) {
    if (this.destroyed || this.hp >= this.maxHp) return false;
    this.hp = Math.min(this.maxHp, this.hp + this.maxHp * WELD_RATE * deltaTime);
    this.welding = 0.25;
    return true;
  }

  // Dano vindo de inimigos (o Player repassa enquanto dirige). Devolve se acertou.
  takeHit(amount) {
    if (this.destroyed || this.#hitCooldown > 0 || !(amount > 0)) return false;
    this.hp = Math.max(0, this.hp - amount * ARMOR * (this.inSmoke ? 0.5 : 1));
    this.#hitCooldown = HIT_COOLDOWN;
    this.#hurt = true;
    this.hits += 1;
    return true;
  }

  // Levou dano desde a última consulta? (tremor de câmera para o motorista)
  consumeHurt() { const hurt = this.#hurt; this.#hurt = false; return hurt; }

  // ---------- Simulação (anfitrião) ----------

  // ctx: { input, wave, enemyManager, obstacles, world, mouse, aimMode, owner, damage }
  // Devolve "destroyed" no quadro em que o tanque explode.
  update(deltaTime, ctx) {
    const dt = Math.min(0.1, Math.max(0, deltaTime));
    // Lista de inimigos vivos montada uma vez por quadro.
    ctx.targets = ctx.enemyManager?.targets ?? [];
    this.scaleArmor(ctx.wave);
    this.#hitCooldown = Math.max(0, this.#hitCooldown - dt);
    this.flash = Math.max(0, this.flash - dt);
    for (const key of Object.keys(this.cooldowns)) this.cooldowns[key] = Math.max(0, this.cooldowns[key] - dt);
    this.#updateEffects(dt, ctx);
    if (this.destroyed) {
      this.destroyedTimer -= dt;
      if (this.destroyedTimer <= 0) {
        this.destroyedTimer = 0;
        this.x = this.baseX; this.y = this.baseY;
        this.vx = 0; this.vy = 0;
        this.hp = this.maxHp;
      }
      return null;
    }
    if (!this.driver) {
      // Estacionado: só freia (sem conserto automático).
      this.vx *= Math.exp(-6 * dt); this.vy *= Math.exp(-6 * dt);
      this.dashTimer = 0;
      return null;
    }
    const scale = waveScale(ctx.wave) * (ctx.damage ?? 1);
    this.#drive(dt, ctx);
    this.#crush(dt, ctx, scale);
    this.#aimAndFire(dt, ctx, scale);
    this.#abilities(ctx, scale);
    if (this.repairTimer > 0) {
      this.repairTimer = Math.max(0, this.repairTimer - dt);
      this.hp = Math.min(this.maxHp, this.hp + (this.maxHp * REPAIR.share / REPAIR.duration) * dt);
    }
    if (this.hp <= 0) return this.#explode(ctx, scale);
    return null;
  }

  #drive(dt, { input, obstacles, world }) {
    const dx = Number(input.isPressed("KeyD") || input.isPressed("ArrowRight")) - Number(input.isPressed("KeyA") || input.isPressed("ArrowLeft"));
    const dy = Number(input.isPressed("KeyS") || input.isPressed("ArrowDown")) - Number(input.isPressed("KeyW") || input.isPressed("ArrowUp"));
    const mx = dx; const my = dy;
    const length = Math.hypot(mx, my);
    this.dashTimer = Math.max(0, this.dashTimer - dt);
    const top = MAX_SPEED * (this.dashTimer > 0 ? DASH.speed : 1);
    if (length > 0.1) {
      const desired = Math.atan2(my, mx);
      // Dar ré: se o comando aponta para trás do casco, anda de ré sem girar.
      const backwards = Math.abs(angleDiff(desired, this.hull)) > Math.PI * 0.72 && this.speed < top * 0.6;
      const heading = backwards ? desired + Math.PI : desired;
      this.hull = turnTowards(this.hull, heading, TURN_RATE * dt);
      const forward = Math.cos(angleDiff(desired, this.hull)) * (backwards ? -1 : 1);
      const power = Math.max(0.15, Math.abs(forward)) * Math.min(1, length);
      const dir = backwards ? this.hull + Math.PI : this.hull;
      const target = top * power * (backwards ? 0.55 : 1);
      this.vx += (Math.cos(dir) * target - this.vx) * Math.min(1, ACCELERATION * dt / Math.max(target, 1));
      this.vy += (Math.sin(dir) * target - this.vy) * Math.min(1, ACCELERATION * dt / Math.max(target, 1));
    } else {
      this.vx *= Math.exp(-5 * dt); this.vy *= Math.exp(-5 * dt);
    }
    const before = { x: this.x, y: this.y };
    this.x = Math.max(this.radius, Math.min(world.width - this.radius, this.x + this.vx * dt));
    this.y = Math.max(this.radius, Math.min(world.height - this.radius, this.y + this.vy * dt));
    obstacles?.resolveCircle(this, this.radius);
    // Bateu numa parede: perde a velocidade nessa direção.
    const moved = Math.hypot(this.x - before.x, this.y - before.y);
    if (moved < this.speed * dt * 0.5) { this.vx *= 0.5; this.vy *= 0.5; }
    this.track = (this.track + moved * (Math.cos(angleDiff(Math.atan2(this.vy, this.vx), this.hull)) >= 0 ? 1 : -1)) % 1000;
  }

  #crush(dt, { targets, owner }, scale) {
    if (this.speed < CRUSH.minSpeed) return;
    const now = performance.now() / 1000;
    const dashing = this.dashTimer > 0;
    for (const enemy of targets) {
      const distance = Math.hypot(enemy.x - this.x, enemy.y - this.y);
      if (distance > this.radius + enemy.radius + 4) continue;
      const last = this.#crushed.get(enemy) ?? -10;
      if (now - last < CRUSH.interval) continue;
      this.#crushed.set(enemy, now);
      enemy.takeDamage(CRUSH.damage * scale * (dashing ? 3 : 1), { owner });
      if (enemy.type !== "boss" && distance > 0.01) {
        const push = dashing ? 70 : 28;
        enemy.x += ((enemy.x - this.x) / distance) * push; enemy.y += ((enemy.y - this.y) / distance) * push;
      }
    }
  }

  #visibleTargets(range, { targets, obstacles }) {
    return targets.filter((enemy) => !enemy.exploding
      && Math.hypot(enemy.x - this.x, enemy.y - this.y) <= range
      && (!obstacles || obstacles.lineClear(this, enemy, 2)));
  }

  #aimAndFire(dt, ctx, scale) {
    const visible = this.#visibleTargets(CANNON.range, ctx);
    let target = null;
    if (ctx.aimMode === "mouse" && ctx.mouse) {
      // Mira pelo cursor: a torre segue o mouse e atira no inimigo mais perto da linha de mira.
      const aim = Math.atan2(ctx.mouse.y - this.y, ctx.mouse.x - this.x);
      this.turret = turnTowards(this.turret, aim, TURRET_RATE * dt);
      let best = Infinity;
      for (const enemy of visible) {
        const off = Math.abs(angleDiff(Math.atan2(enemy.y - this.y, enemy.x - this.x), this.turret));
        if (off < 0.35 && off < best) { best = off; target = enemy; }
      }
    } else {
      let best = Infinity;
      for (const enemy of visible) {
        const distance = Math.hypot(enemy.x - this.x, enemy.y - this.y);
        if (distance < best) { best = distance; target = enemy; }
      }
      if (target) this.turret = turnTowards(this.turret, Math.atan2(target.y - this.y, target.x - this.x), TURRET_RATE * dt);
    }
    this.#fireTimer = Math.max(0, this.#fireTimer - dt);
    if (!target || this.#fireTimer > 0) return;
    if (Math.abs(angleDiff(Math.atan2(target.y - this.y, target.x - this.x), this.turret)) > 0.3) return;
    this.#fireTimer = CANNON.interval;
    const tip = this.#barrelTip();
    this.projectiles.push({ x: tip.x, y: tip.y, angle: this.turret, distance: 0, damage: CANNON.damage * scale, owner: ctx.owner });
    this.flash = 0.06;
    this.shots += 1;
  }

  #barrelTip(extra = 0) {
    const tx = this.x + Math.cos(this.hull) * -2 * ART_SCALE; const ty = this.y + Math.sin(this.hull) * -2 * ART_SCALE;
    return { x: tx + Math.cos(this.turret) * (37 * ART_SCALE + extra), y: ty + Math.sin(this.turret) * (37 * ART_SCALE + extra) };
  }

  #abilities(ctx, scale) {
    const { input } = ctx;
    const pressed = (key) => input.consumePressed(key);
    if (pressed("KeyQ") && this.cooldowns.tow <= 0) {
      const visible = this.#visibleTargets(TOW.range, ctx);
      let target = null;
      if (ctx.mouse) target = visible.find((enemy) => Math.hypot(enemy.x - ctx.mouse.x, enemy.y - ctx.mouse.y) <= Math.max(enemy.radius, 24)) ?? null;
      if (!target) for (const enemy of visible) if (!target || enemy.maxHealth > target.maxHealth) target = enemy;
      if (target) {
        this.#launch(target, TOW.damage * scale, TOW.splash * scale, TOW.radius, ctx.owner, 0);
        this.cooldowns.tow = TOW.cooldown;
      }
    }
    if (pressed("KeyZ") && this.cooldowns.smoke <= 0) {
      this.smokes.push({ x: this.x, y: this.y, radius: SMOKE.radius, age: 0, duration: SMOKE.duration, seed: Math.random() * 100 });
      this.cooldowns.smoke = SMOKE.cooldown;
      this.launches += 1;
    }
    if (pressed("KeyX") && this.cooldowns.dash <= 0) {
      this.dashTimer = DASH.duration;
      this.cooldowns.dash = DASH.cooldown;
    }
    // Reparo de Campo: só para quem dirige com o Reparador de Máquinas.
    if (pressed("KeyC") && ctx.canRepair && this.cooldowns.repair <= 0 && this.hp < this.maxHp) {
      this.repairTimer = REPAIR.duration;
      this.cooldowns.repair = REPAIR.cooldown;
    }
    if (pressed("KeyV") && this.cooldowns.salvo <= 0) {
      const visible = this.#visibleTargets(SALVO.range, ctx)
        .sort((a, b) => b.maxHealth - a.maxHealth || Math.hypot(a.x - this.x, a.y - this.y) - Math.hypot(b.x - this.x, b.y - this.y))
        .slice(0, SALVO.missiles);
      if (visible.length) {
        for (let i = 0; i < SALVO.missiles; i += 1) {
          this.#launch(visible[i % visible.length], SALVO.damage * scale, SALVO.splash * scale, SALVO.radius, ctx.owner, i * 0.09);
        }
        this.cooldowns.salvo = SALVO.cooldown;
      }
    }
    input.consumeReleased?.("KeyV");
  }

  #launch(target, damage, splash, radius, owner, delay) {
    // O lançador fica do lado esquerdo da torre.
    const side = this.turret - Math.PI / 2;
    this.missiles.push({
      x: this.x + Math.cos(side) * 12, y: this.y + Math.sin(side) * 12, angle: this.turret, speed: 260,
      target, tx: target.x, ty: target.y, damage, splash, radius, owner, delay, life: 4, trail: [],
    });
    this.launches += 1;
  }

  #explode(ctx, scale) {
    this.destroyedTimer = RESPAWN_TIME;
    this.vx = 0; this.vy = 0;
    this.dashTimer = 0; this.repairTimer = 0;
    this.#blast(this.x, this.y, 150, 60 * scale, ctx, true);
    return "destroyed";
  }

  #blast(x, y, radius, damage, ctx, big = false) {
    for (const enemy of ctx.targets) {
      if (Math.hypot(enemy.x - x, enemy.y - y) <= radius + enemy.radius) enemy.takeDamage(damage, { owner: ctx.owner });
    }
    this.explosions.push({ x, y, radius, age: 0, duration: big ? 0.8 : 0.45, seed: Math.random() * 100 });
    if (this.explosions.length > 24) this.explosions.shift();
    this.blasts += 1;
  }

  #updateEffects(dt, ctx) {
    const host = Boolean(ctx?.targets);
    // Projéteis do canhão.
    for (const shot of this.projectiles) {
      const step = CANNON.speed * dt;
      shot.x += Math.cos(shot.angle) * step; shot.y += Math.sin(shot.angle) * step; shot.distance += step;
      if (!host) continue;
      if (ctx.obstacles?.pointBlocked(shot.x, shot.y)) { shot.dead = true; continue; }
      const hit = ctx.targets.find((enemy) => Math.hypot(enemy.x - shot.x, enemy.y - shot.y) <= enemy.radius + 4);
      if (hit) {
        hit.takeDamage(shot.damage, { owner: shot.owner });
        for (const other of ctx.targets) {
          if (other !== hit && Math.hypot(other.x - shot.x, other.y - shot.y) <= CANNON.splash + other.radius) other.takeDamage(shot.damage * 0.5, { owner: shot.owner });
        }
        this.explosions.push({ x: shot.x, y: shot.y, radius: CANNON.splash, age: 0, duration: 0.22, seed: Math.random() * 100, small: true });
        shot.dead = true;
      }
    }
    this.projectiles = this.projectiles.filter((shot) => !shot.dead && shot.distance < CANNON.range + 40);
    // Mísseis TOW: sobem devagar e aceleram atrás do alvo, deixando rastro.
    for (const missile of this.missiles) {
      if (missile.delay > 0) { missile.delay -= dt; continue; }
      missile.life -= dt;
      if (host && missile.target && !missile.target.dead && !missile.target.removed) { missile.tx = missile.target.x; missile.ty = missile.target.y; }
      const desired = Math.atan2(missile.ty - missile.y, missile.tx - missile.x);
      missile.angle = turnTowards(missile.angle, desired, 7 * dt);
      missile.speed = Math.min(720, missile.speed + 900 * dt);
      missile.x += Math.cos(missile.angle) * missile.speed * dt; missile.y += Math.sin(missile.angle) * missile.speed * dt;
      missile.trail.push({ x: missile.x, y: missile.y, age: 0 });
      if (missile.trail.length > 14) missile.trail.shift();
      if (!host) continue;
      const arrived = Math.hypot(missile.tx - missile.x, missile.ty - missile.y) <= 18;
      if (arrived || missile.life <= 0 || ctx.obstacles?.pointBlocked(missile.x, missile.y)) {
        if (arrived && missile.target && !missile.target.dead) missile.target.takeDamage(missile.damage, { owner: missile.owner });
        for (const enemy of ctx.targets) {
          if (enemy !== missile.target && Math.hypot(enemy.x - missile.x, enemy.y - missile.y) <= missile.radius + enemy.radius) enemy.takeDamage(missile.splash, { owner: missile.owner });
        }
        this.explosions.push({ x: missile.x, y: missile.y, radius: missile.radius, age: 0, duration: 0.5, seed: Math.random() * 100 });
        this.blasts += 1;
        missile.dead = true;
      }
    }
    for (const missile of this.missiles) for (const point of missile.trail) point.age += dt;
    this.missiles = this.missiles.filter((missile) => !missile.dead);
    for (const explosion of this.explosions) explosion.age += dt;
    this.explosions = this.explosions.filter((explosion) => explosion.age < explosion.duration);
    // Fumaça: some com o tempo; projéteis inimigos dentro dela desaparecem.
    for (const smoke of this.smokes) {
      smoke.age += dt;
      if (host) ctx.enemyManager?.clearProjectilesIn?.(smoke.x, smoke.y, smoke.radius);
    }
    this.smokes = this.smokes.filter((smoke) => smoke.age < smoke.duration);
    // Fumaça de dano saindo do motor quando a blindagem está baixa.
    const ratio = this.hp / Math.max(1, this.maxHp);
    if ((ratio < 0.5 && !this.destroyed) || this.destroyed) {
      if (Math.random() < dt * (this.destroyed ? 14 : ratio < 0.25 ? 10 : 5)) {
        this.#puffs.push({ x: this.x + (Math.random() - 0.5) * 20, y: this.y + (Math.random() - 0.5) * 14, age: 0, life: 1.4 + Math.random(), fire: this.destroyed || ratio < 0.25 });
      }
    }
    for (const puff of this.#puffs) { puff.age += dt; puff.y -= 22 * dt; puff.x += 6 * dt; }
    this.#puffs = this.#puffs.filter((puff) => puff.age < puff.life).slice(-40);
    // Solda: faíscas saltando da lateral do casco.
    this.welding = Math.max(0, this.welding - dt);
    if (this.welding > 0 && !this.destroyed) {
      for (let i = 0; i < 2; i += 1) {
        const side = Math.random() < 0.5 ? -1 : 1;
        const along = (Math.random() - 0.5) * 60;
        const px = this.x + Math.cos(this.hull) * along - Math.sin(this.hull) * 20 * side;
        const py = this.y + Math.sin(this.hull) * along + Math.cos(this.hull) * 20 * side;
        const angle = Math.random() * TAU;
        this.#weldSparks.push({ x: px, y: py, vx: Math.cos(angle) * 90, vy: Math.sin(angle) * 90 - 40, age: 0, life: 0.25 + Math.random() * 0.25 });
      }
    }
    for (const spark of this.#weldSparks) { spark.age += dt; spark.x += spark.vx * dt; spark.y += spark.vy * dt; spark.vy += 260 * dt; }
    this.#weldSparks = this.#weldSparks.filter((spark) => spark.age < spark.life).slice(-60);
  }

  // ---------- HUD ----------

  // canRepair: o motorista tem o Reparador de Máquinas (libera o C).
  hudFor(canRepair = false) {
    return {
      operatorId: "bradley",
      slots: SLOT_INFO.map((slot) => {
        const cooldown = this.cooldowns[slot.cooldown];
        const active = slot.key === "X" ? this.dashTimer : slot.key === "C" ? this.repairTimer : 0;
        const locked = slot.key === "C" && !canRepair;
        return {
          key: slot.key, label: slot.label, ready: cooldown <= 0 && !this.destroyed && !locked, cooldown, maxCooldown: slot.max,
          active, activeMax: slot.key === "X" ? DASH.duration : slot.key === "C" ? REPAIR.duration : 0,
          status: locked ? "BLOQUEADO" : undefined,
        };
      }),
    };
  }

  // ---------- Rede ----------

  get netState() {
    return {
      p: [round(this.x), round(this.y), round(this.hull, 3), round(this.turret, 3), round(this.hp), round(this.maxHp),
        // Motorista: 0 ninguém; senão a vaga dele + 1.
        this.driver ? indexOfOwner(this.driver) + 1 : 0, round(this.destroyedTimer, 1), round(this.track, 1),
        round(this.dashTimer, 1), round(this.repairTimer, 1), round(this.vx), round(this.vy), this.welding > 0 ? 1 : 0],
      c: SLOT_INFO.map((slot) => round(this.cooldowns[slot.cooldown], 1)),
      pr: this.projectiles.map((shot) => [round(shot.x), round(shot.y), round(shot.angle, 3), round(shot.distance)]),
      m: this.missiles.filter((missile) => missile.delay <= 0).map((missile) => [round(missile.x), round(missile.y), round(missile.angle, 3), round(missile.speed), round(missile.tx), round(missile.ty)]),
      ex: this.explosions.map((explosion) => [round(explosion.x), round(explosion.y), round(explosion.radius), round(explosion.age, 2), explosion.duration, explosion.small ? 1 : 0]),
      sm: this.smokes.map((smoke) => [round(smoke.x), round(smoke.y), smoke.radius, round(smoke.age, 1), smoke.duration]),
      n: [this.shots, this.launches, this.blasts, this.hits, this.entries],
    };
  }

  applyNetState(state) {
    if (!state?.p) return;
    const [x, y, hull, turret, hp, maxHp, driver, destroyed, track, dash, repair, vx, vy, weld] = state.p;
    if (weld === 1) this.welding = 0.25;
    this.#netTarget = { x, y };
    this.#netAge = 0;
    if (Math.hypot(x - this.x, y - this.y) > 160) { this.x = x; this.y = y; }
    this.hull = hull; this.turret = turret; this.hp = hp; this.maxHp = maxHp;
    this.driver = driver > 0 ? ownerOf(driver - 1) : null;
    this.destroyedTimer = destroyed; this.track = track; this.dashTimer = dash; this.repairTimer = repair;
    this.vx = vx; this.vy = vy;
    if (Array.isArray(state.c)) SLOT_INFO.forEach((slot, index) => { this.cooldowns[slot.cooldown] = state.c[index] ?? 0; });
    if (Array.isArray(state.pr)) this.projectiles = state.pr.map(([px, py, angle, distance]) => ({ x: px, y: py, angle, distance }));
    if (Array.isArray(state.m)) {
      const trails = this.missiles;
      this.missiles = state.m.map(([mx, my, angle, speed, tx, ty], index) => ({ x: mx, y: my, angle, speed, tx, ty, delay: 0, life: 4, trail: trails[index]?.trail ?? [] }));
    }
    if (Array.isArray(state.ex)) this.explosions = state.ex.map(([ex, ey, radius, age, duration, small]) => ({ x: ex, y: ey, radius, age, duration, small: small === 1, seed: ex * 0.37 + ey }));
    if (Array.isArray(state.sm)) this.smokes = state.sm.map(([sx, sy, radius, age, duration]) => ({ x: sx, y: sy, radius, age, duration, seed: sx + sy }));
    if (Array.isArray(state.n)) {
      if (state.n[0] > this.shots) this.flash = 0.06;
      if ((state.n[3] ?? 0) > this.hits) this.#hurt = true;
      [this.shots, this.launches, this.blasts] = state.n;
      this.hits = state.n[3] ?? this.hits;
      this.entries = state.n[4] ?? this.entries;
    }
  }

  // Convidado: anda até a posição recebida e move os efeitos entre os snapshots.
  advanceNet(deltaTime) {
    const dt = Math.min(0.1, Math.max(0, deltaTime));
    if (this.#netTarget) {
      // Projeta a posição recebida pela velocidade (menos atraso ao dirigir pela rede).
      if (this.#netAge < 0.15) { this.#netTarget.x += this.vx * dt; this.#netTarget.y += this.vy * dt; }
      this.#netAge += dt;
      const k = 1 - Math.exp(-14 * dt);
      this.x += (this.#netTarget.x - this.x) * k; this.y += (this.#netTarget.y - this.y) * k;
    }
    this.flash = Math.max(0, this.flash - dt);
    this.#updateEffects(dt, null);
  }

  // ---------- Desenho ----------

  // Atrás de tudo que estiver acima dele na tela (ordem por y no Renderer).
  render(ctx, time = performance.now() / 1000) {
    const destroyed = this.destroyed;
    ctx.save();
    // Fumaça das granadas fica embaixo do tanque.
    for (const smoke of this.smokes) this.#renderSmoke(ctx, smoke, time);
    // Sombra (acompanha o casco).
    ctx.save();
    ctx.translate(this.x + 3, this.y + 6);
    ctx.rotate(this.hull);
    ctx.fillStyle = "rgba(0, 0, 0, .32)";
    ctx.beginPath(); ctx.ellipse(0, 0, 48, 32, 0, 0, TAU); ctx.fill();
    ctx.restore();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.hull);
    // Um pouco maior que o círculo de colisão: o casco é comprido.
    ctx.scale(ART_SCALE, ART_SCALE);
    drawHull(ctx, this.track, destroyed, this.dashTimer > 0, time);
    ctx.rotate(this.turret - this.hull);
    drawTurret(ctx, destroyed, this.flash > 0);
    ctx.restore();
    // Fumaça/fogo de dano por cima.
    ctx.save();
    for (const puff of this.#puffs) {
      const t = puff.age / puff.life;
      ctx.fillStyle = puff.fire && t < 0.3 ? `rgba(255, ${150 - t * 200}, 60, ${0.8 * (1 - t / 0.3)})` : `rgba(60, 60, 64, ${0.45 * (1 - t)})`;
      ctx.beginPath(); ctx.arc(puff.x, puff.y, 5 + t * 12, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  // Tiros, mísseis e explosões: por cima de tudo.
  renderEffects(ctx) {
    if (this.#weldSparks.length) {
      additive(ctx, () => {
        for (const spark of this.#weldSparks) {
          const t = spark.age / spark.life;
          ctx.fillStyle = `rgba(255, ${Math.round(240 - 120 * t)}, ${Math.round(160 - 140 * t)}, ${1 - t})`;
          ctx.fillRect(spark.x - 1, spark.y - 1, 2.5, 2.5);
        }
        if (this.welding > 0) glow(ctx, this.#weldSparks.at(-1)?.x ?? this.x, this.#weldSparks.at(-1)?.y ?? this.y, 14, "190,230,255", 0.8);
      });
    }
    additive(ctx, () => {
      for (const shot of this.projectiles) {
        const tail = 22;
        ctx.strokeStyle = "rgba(255, 214, 120, .9)";
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(shot.x - Math.cos(shot.angle) * tail, shot.y - Math.sin(shot.angle) * tail); ctx.lineTo(shot.x, shot.y); ctx.stroke();
        glow(ctx, shot.x, shot.y, 8, "255,200,110", 0.8);
      }
      if (this.flash > 0) {
        const tip = this.#barrelTip(4);
        glow(ctx, tip.x, tip.y, 20, "255,210,120", 1);
      }
    });
    for (const missile of this.missiles) {
      if (missile.delay > 0) continue;
      ctx.save();
      for (const point of missile.trail) {
        const t = Math.min(1, point.age / 0.6);
        ctx.fillStyle = `rgba(200, 200, 205, ${0.4 * (1 - t)})`;
        ctx.beginPath(); ctx.arc(point.x, point.y, 3 + t * 6, 0, TAU); ctx.fill();
      }
      ctx.translate(missile.x, missile.y);
      ctx.rotate(missile.angle);
      ctx.fillStyle = "#d9dccb"; ctx.fillRect(-7, -2, 12, 4);
      ctx.fillStyle = "#59613d"; ctx.fillRect(-8, -3, 3, 6);
      ctx.restore();
      additive(ctx, () => glow(ctx, missile.x - Math.cos(missile.angle) * 9, missile.y - Math.sin(missile.angle) * 9, 9, "255,170,80", 0.9));
    }
    for (const explosion of this.explosions) {
      const t = Math.min(1, explosion.age / explosion.duration);
      additive(ctx, () => {
        glow(ctx, explosion.x, explosion.y, explosion.radius * (0.6 + 0.6 * t), "255,150,60", (explosion.small ? 0.6 : 0.9) * (1 - t));
        ring(ctx, explosion.x, explosion.y, explosion.radius * easeOut(t), explosion.small ? 2 : 4, "255,190,110", 1 - t);
        if (!explosion.small) sparks(ctx, explosion.x, explosion.y, explosion.seed, 14, t, explosion.radius, "255,220,170", 2.5);
      });
    }
  }

  #renderSmoke(ctx, smoke, time) {
    const fadeIn = Math.min(1, smoke.age / 0.5); const fadeOut = Math.min(1, (smoke.duration - smoke.age) / 1);
    const alpha = Math.max(0, Math.min(fadeIn, fadeOut));
    for (let i = 0; i < 14; i += 1) {
      const angle = smoke.seed + i * 2.4 + time * 0.15;
      const distance = smoke.radius * (0.25 + ((i * 37) % 10) / 13) * (0.6 + 0.4 * fadeIn);
      const size = 26 + ((i * 13) % 7) * 4;
      ctx.fillStyle = `rgba(190, 196, 204, ${0.32 * alpha})`;
      ctx.beginPath(); ctx.arc(smoke.x + Math.cos(angle) * distance, smoke.y + Math.sin(angle) * distance * 0.8, size, 0, TAU); ctx.fill();
    }
  }

  // Barra de blindagem e aviso de entrar (só para quem está olhando).
  renderOverlay(ctx, { viewer = null, canDrive = false, canRepair = false, time = performance.now() / 1000 } = {}) {
    const y = this.y - 60;
    ctx.save();
    ctx.textAlign = "center";
    ctx.shadowColor = "rgba(3, 8, 16, .95)";
    ctx.shadowBlur = 4;
    if (this.destroyed) {
      // Embaixo da carcaça: em cima fica quem acabou de ser ejetado.
      ctx.font = "700 10px Rajdhani, sans-serif";
      ctx.fillStyle = "#ff8a80";
      ctx.fillText(`BRADLEY DESTRUÍDO · TANQUE NOVO EM ${Math.ceil(this.destroyedTimer)} s`, this.x, this.y + 58);
      ctx.restore();
      return;
    }
    const damaged = this.hp < this.maxHp - 0.5;
    if (this.driver || damaged) {
      const width = 70; const ratio = Math.max(0, Math.min(1, this.hp / Math.max(1, this.maxHp)));
      ctx.shadowBlur = 0;
      ctx.fillStyle = "rgba(4, 10, 20, .9)"; ctx.fillRect(this.x - width / 2, y - 4, width, 6);
      ctx.fillStyle = ratio > 0.5 ? "#c9b27a" : ratio > 0.25 ? "#f2b45c" : "#f2626e";
      ctx.fillRect(this.x - width / 2 + 1, y - 3, (width - 2) * ratio, 4);
      ctx.shadowBlur = 4;
    }
    // Conserto: só com o Reparador de Máquinas, encostado no tanque.
    if (this.welding > 0) {
      ctx.font = "700 10px Rajdhani, sans-serif";
      ctx.fillStyle = "#bfe6ff";
      ctx.fillText(`CONSERTANDO · ${Math.round((this.hp / Math.max(1, this.maxHp)) * 100)}%`, this.x, y + 12);
    } else if (canRepair && damaged && viewer && !viewer.inVehicle && viewer.health > 0 && this.near(viewer, 220)) {
      ctx.font = "700 10px Rajdhani, sans-serif";
      ctx.fillStyle = "#9fc8e0";
      ctx.fillText("ENCOSTE NO TANQUE PARA CONSERTAR", this.x, y + 12);
    }
    if (viewer && !this.driver && viewer.health > 0 && this.near(viewer, ENTER_DISTANCE + 40)) {
      const inReach = this.near(viewer);
      ctx.font = "700 11px Rajdhani, sans-serif";
      if (canDrive) {
        ctx.fillStyle = inReach ? (Math.floor(time * 3) % 2 ? "#9af3ff" : "#e8fbff") : "#9fb6c8";
        ctx.fillText(inReach ? `[${slotKeyLabel("F")}] DIRIGIR M3A3 BRADLEY` : "M3A3 BRADLEY", this.x, y - 10);
      } else {
        ctx.fillStyle = "#ffcf7a";
        ctx.fillText("M3A3 BRADLEY · REQUER MOTORISTA DE TANQUE", this.x, y - 10);
      }
    }
    ctx.restore();
  }
}

// ---------- Arte (pixel, vista de cima; frente do casco = +x) ----------
const TAN = "#b89c6a"; const TAN_LIGHT = "#d4bb86"; const TAN_DARK = "#8d7550"; const LINE = "#5c4a31";
const TRACK = "#262626"; const TREAD = "#4a4a48";

function drawHull(ctx, track, destroyed, dashing, time) {
  ctx.save();
  if (destroyed) ctx.filter = "brightness(.35) saturate(.4)";
  // Esteiras (aparecem dos dois lados), com as sapatas andando.
  for (const side of [-1, 1]) {
    const y0 = side < 0 ? -26 : 17;
    ctx.fillStyle = TRACK; ctx.fillRect(-40, y0, 80, 9);
    ctx.fillStyle = TREAD;
    const offset = ((track % 6) + 6) % 6;
    for (let x = -40 + offset; x < 40; x += 6) ctx.fillRect(Math.round(x), y0 + 1, 2, 7);
  }
  // Saias de blindagem sobre as esteiras.
  ctx.fillStyle = TAN_DARK; ctx.fillRect(-36, -22, 72, 5); ctx.fillRect(-36, 17, 72, 5);
  ctx.fillStyle = LINE;
  for (let x = -36; x < 36; x += 12) { ctx.fillRect(x, -22, 1, 5); ctx.fillRect(x, 17, 1, 5); }
  // Casco.
  ctx.fillStyle = TAN; ctx.fillRect(-38, -17, 72, 34);
  // Frente inclinada (glacis) e motor à direita da frente.
  ctx.fillStyle = TAN_LIGHT; ctx.fillRect(22, -17, 14, 34);
  ctx.fillStyle = TAN_DARK; ctx.fillRect(24, 2, 10, 13);
  ctx.fillStyle = LINE; for (let y = 4; y < 14; y += 3) ctx.fillRect(25, y, 8, 1);
  // Escotilha do motorista (frente esquerda) e faróis.
  ctx.fillStyle = TAN_DARK; ctx.fillRect(24, -13, 8, 8);
  ctx.fillStyle = "#3a3026"; ctx.fillRect(26, -11, 4, 4);
  ctx.fillStyle = dashing && Math.floor(time * 10) % 2 ? "#fff4c0" : "#ffe08a"; ctx.fillRect(35, -15, 2, 3); ctx.fillRect(35, 12, 2, 3);
  // Traseira: rampa de desembarque e escape.
  ctx.fillStyle = TAN_DARK; ctx.fillRect(-38, -12, 6, 24);
  ctx.fillStyle = LINE; ctx.fillRect(-38, -12, 6, 1); ctx.fillRect(-38, 11, 6, 1);
  ctx.fillStyle = "#3b3b3b"; ctx.fillRect(-30, 9, 5, 5);
  // Contorno.
  ctx.strokeStyle = LINE; ctx.lineWidth = 1;
  ctx.strokeRect(-37.5, -16.5, 71, 33);
  ctx.restore();
}

function drawTurret(ctx, destroyed, flash) {
  ctx.save();
  if (destroyed) ctx.filter = "brightness(.35) saturate(.4)";
  ctx.translate(-2, 0);
  // Canhão 25 mm (fino e comprido) e a metralhadora coaxial.
  ctx.fillStyle = "#3d3d3a"; ctx.fillRect(10, -2, 26, 4);
  ctx.fillStyle = "#2b2b29"; ctx.fillRect(33, -3, 4, 6);
  ctx.fillStyle = "#4a4a46"; ctx.fillRect(10, 3, 10, 2);
  if (flash) { ctx.fillStyle = "#fff2c0"; ctx.fillRect(37, -3, 4, 6); }
  // Lançador de TOW (caixa dupla do lado esquerdo).
  ctx.fillStyle = "#7a6646"; ctx.fillRect(-10, -20, 18, 8);
  ctx.fillStyle = LINE; ctx.fillRect(-10, -16, 18, 1);
  ctx.fillStyle = "#2f2a22"; ctx.fillRect(7, -19, 2, 3); ctx.fillRect(7, -15, 2, 3);
  // Torre.
  ctx.fillStyle = TAN_DARK; ctx.fillRect(-12, -12, 24, 24);
  ctx.fillStyle = TAN; ctx.fillRect(-11, -11, 22, 22);
  ctx.fillStyle = TAN_LIGHT; ctx.fillRect(6, -11, 5, 22);
  // Escotilha do comandante e periscópio.
  ctx.fillStyle = TAN_DARK; ctx.beginPath(); ctx.arc(-3, 4, 5, 0, TAU); ctx.fill();
  ctx.fillStyle = "#3a3026"; ctx.beginPath(); ctx.arc(-3, 4, 2.5, 0, TAU); ctx.fill();
  ctx.fillStyle = "#6fd3e6"; ctx.fillRect(4, -7, 3, 3);
  ctx.strokeStyle = LINE; ctx.lineWidth = 1; ctx.strokeRect(-11.5, -11.5, 23, 23);
  ctx.restore();
}

// Ícone do minimapa / barra de vida: usado pelo Renderer.
export function vehicleMinimapColor(vehicle) {
  if (vehicle.destroyed) return "#6b6b6b";
  return vehicle.driver ? "#9af3ff" : "#d4bb86";
}

