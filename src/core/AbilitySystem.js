import { toWire } from "../net/wire.js";
import { additive, beam, bolt, brackets, easeIn, easeOut, glow, hexPath, rgba, ring, rng, seedFrom, sparks, TAU } from "./fx.js";
import { abilityWaveScale, shakeRequest } from "./abilityScale.js";
const MAX_RIFT_CHARGES = 2;
const RIFT_RECHARGE = 5;
const RIFT_DISTANCE = 250;
const PULSE_RADIUS = 160;
const PULSE_DAMAGE = 8;
const PULSE_STUN = 0.4;
const RIFT_TRAIL_DPS = 5;
const RIFT_ARRIVAL_DAMAGE = 4;
const RIFT_ARRIVAL_RADIUS = 70;
const OVERLOAD_SPEED = 1.2;
const PULSE_PUSH = 120;
const OVERLOAD_DURATION = 8;
const OVERLOAD_COOLDOWN = 20;
const DRONE_DURATION = 10;
const DRONE_COOLDOWN = 4;
const DRONE_MAX = 3;
const DRONE_DAMAGE = 4;
const DRONE_INTERVAL = 1;
const ULTIMATE_MAX_CHARGE = 10;
const ULTIMATE_COOLDOWN = 50;
const ULTIMATE_BUFF_DURATION = 30;
const NUCLEUS_CHANCE = 0.1;
const NUCLEUS_RADIUS = 80;
const NUCLEUS_DAMAGE = 6;
const EMERGENCY_HEALTH_THRESHOLD = 1;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

// Linha de visão entre dois pontos; sem obstáculos no mapa, sempre livre.
// Só o Q (Salto de Fenda) ignora paredes; as demais habilidades param nelas.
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

export class AbilitySystem {
  #onEnemyDefeated;
  #cooldowns = { pulse: 0, overload: 0, drone: 0, ultimate: 0 };
  #riftCharges = MAX_RIFT_CHARGES;
  #riftRechargeTimer = 0;
  #overloadTimer = 0;
  #ultimateBuffTimer = 0;
  #ultimateBuffTier = null;
  #ultimateCharging = false;
  #ultimateCharge = 0;
  #lastWave = 0;
  #lastResourceWave = 0;
  #drones = [];
  #droneOrbitAngle = 0;
  #effects = [];
  #reportedDefeats = new WeakSet();
  #nucleusProcessed = new WeakSet();

  // Aprimoramentos: velocidade de recarga, dano das habilidades e dono dos acertos.
  cooldownRate = 1;
  damageMultiplier = 1;
  owner;
  // Tremor de tela da última habilidade forte (o Game/GuestGame aplica na câmera).
  shake = { seq: 0, strength: 0, duration: 0 };
  #waveScale = 1;

  constructor({ onEnemyDefeated = null, owner = "host" } = {}) {
    this.#onEnemyDefeated = onEnemyDefeated;
    this.owner = owner;
  }

  update(input, player, enemyManager, deltaTime, world, mouseWorldPosition = null) {
    const dt = Math.max(0, Math.min(deltaTime, 0.1));
    const wave = enemyManager?.wave ?? 1;
    this.#waveScale = abilityWaveScale(wave);

    for (const key of Object.keys(this.#cooldowns)) {
      this.#cooldowns[key] = Math.max(0, this.#cooldowns[key] - dt * this.cooldownRate);
    }
    this.#overloadTimer = Math.max(0, this.#overloadTimer - dt);
    this.#ultimateBuffTimer = Math.max(0, this.#ultimateBuffTimer - dt);
    if (this.#ultimateBuffTimer <= 0) this.#ultimateBuffTier = null;
    this.#updateRiftRecharge(dt);
    this.#updateEffects(dt);

    if (wave !== this.#lastWave) {
      const wavesToGrant = this.#lastWave === 0 ? wave : Math.max(0, wave - this.#lastWave);
      this.#lastWave = wave;
      if (wavesToGrant > 0) player.addShield(25 * wavesToGrant);
    }

    if (player.health > 0 && player.health < EMERGENCY_HEALTH_THRESHOLD
      && this.#lastResourceWave !== wave) {
      player.addEmergencyShield(50, 5);
      this.#lastResourceWave = wave;
    }

    if (input.consumePressed("KeyQ")) this.#activateRift(player, world, mouseWorldPosition, enemyManager);
    if (input.consumePressed("KeyZ")) this.#activatePulse(player, enemyManager, world);
    if (input.consumePressed("KeyX")) this.#activateOverload();
    if (input.consumePressed("KeyC")) this.#activateDrone();

    if (input.consumePressed("KeyV") && this.#cooldowns.ultimate <= 0) {
      this.#ultimateCharging = true;
      this.#ultimateCharge = 0;
      // Soltar o V é o que dispara o laser. Um "soltou" antigo (de quando o V foi
      // apertado na recarga) disparava a ultimate na hora, sem carregar. Se a
      // tecla ainda está apertada, esse "soltou" é velho e é descartado.
      if (input.isPressed("KeyV")) input.consumeReleased("KeyV");
    }

    if (this.#ultimateCharging && input.isPressed("KeyV")) {
      this.#ultimateCharge = Math.min(ULTIMATE_MAX_CHARGE, this.#ultimateCharge + dt);
      if (this.#ultimateCharge >= ULTIMATE_MAX_CHARGE) {
        this.#fireUltimate(player, enemyManager, mouseWorldPosition);
      }
    }

    if (this.#ultimateCharging && input.consumeReleased("KeyV")) {
      this.#fireUltimate(player, enemyManager, mouseWorldPosition);
    }
    // Fora da carga, nenhum "soltou" do V fica guardado para a próxima vez.
    if (!this.#ultimateCharging) input.consumeReleased("KeyV");

    this.#updateDrones(player, enemyManager, dt);
    this.#updateRiftTrails(enemyManager, dt);
    // Sobrecarga também deixa o operador 20% mais rápido.
    player.setMovementModifier?.(this.#overloadTimer > 0 ? OVERLOAD_SPEED : 1);
  }

  #updateRiftRecharge(deltaTime) {
    if (this.#riftCharges >= MAX_RIFT_CHARGES) {
      this.#riftRechargeTimer = 0;
      return;
    }
    this.#riftRechargeTimer += deltaTime * this.cooldownRate;
    while (this.#riftRechargeTimer >= RIFT_RECHARGE && this.#riftCharges < MAX_RIFT_CHARGES) {
      this.#riftRechargeTimer -= RIFT_RECHARGE;
      this.#riftCharges += 1;
    }
  }

  #activateRift(player, world, mouseWorldPosition, enemyManager = null) {
    if (this.#riftCharges <= 0) return;
    const targetX = mouseWorldPosition?.x ?? player.x + Math.cos(player.facingAngle) * RIFT_DISTANCE;
    const targetY = mouseWorldPosition?.y ?? player.y + Math.sin(player.facingAngle) * RIFT_DISTANCE;
    const dx = targetX - player.x;
    const dy = targetY - player.y;
    const distance = Math.hypot(dx, dy);
    if (distance <= 0.001) return;

    const travel = Math.min(RIFT_DISTANCE, distance);
    const startX = player.x;
    const startY = player.y;
    const endX = clamp(startX + (dx / distance) * travel, player.radius, world.width - player.radius);
    const endY = clamp(startY + (dy / distance) * travel, player.radius, world.height - player.radius);

    player.x = endX;
    player.y = endY;
    const empowered = this.#ultimateBuffTimer > 0;
    const damageMultiplier = this.#getBuffDamageMultiplier();
    // Chegada: um estalo que fere quem estiver em volta.
    for (const enemy of enemyManager?.targets ?? []) {
      if (enemy.exploding || Math.hypot(enemy.x - endX, enemy.y - endY) > RIFT_ARRIVAL_RADIUS + enemy.radius) continue;
      this.#damageEnemy(enemy, RIFT_ARRIVAL_DAMAGE * damageMultiplier, enemyManager);
    }
    this.#requestShake(2, 0.12);
    this.#effects.push({
      type: "trail",
      startX,
      startY,
      endX,
      endY,
      age: 0,
      duration: 2,
      empowered,
      buffTier: this.#ultimateBuffTier,
      damageMultiplier,
    });
    this.#riftCharges -= 1;
    if (this.#riftCharges < MAX_RIFT_CHARGES && this.#riftRechargeTimer <= 0) {
      this.#riftRechargeTimer = 0;
    }
  }

  #activatePulse(player, enemyManager, world) {
    if (this.#cooldowns.pulse > 0) return;
    this.#cooldowns.pulse = 8;
    const empowered = this.#ultimateBuffTimer > 0;
    const damageMultiplier = this.#getBuffDamageMultiplier();
    this.#effects.push({
      type: "pulse",
      x: player.x,
      y: player.y,
      age: 0,
      duration: 0.42,
      radius: PULSE_RADIUS,
      color: this.#ultimateBuffTier === "green" ? "#39ff88" : empowered ? "#ff3158" : "#65eaff",
      empowered,
      buffTier: this.#ultimateBuffTier,
    });

    for (const enemy of enemyManager?.targets ?? []) {
      if (enemy.exploding) continue;
      const dx = enemy.x - player.x;
      const dy = enemy.y - player.y;
      const distance = Math.hypot(dx, dy);
      if (distance > PULSE_RADIUS + enemy.radius || !sees(enemyManager, player, enemy)) continue;
      this.#damageEnemy(enemy, PULSE_DAMAGE * damageMultiplier, enemyManager);
      enemy.applyStun?.(PULSE_STUN);
      const angle = distance > 0.001 ? Math.atan2(dy, dx) : 0;
      enemy.x = clamp(enemy.x + Math.cos(angle) * PULSE_PUSH, enemy.radius, world.width - enemy.radius);
      enemy.y = clamp(enemy.y + Math.sin(angle) * PULSE_PUSH, enemy.radius, world.height - enemy.radius);
    }
    this.#requestShake(5, 0.25);
  }

  #activateOverload() {
    if (this.#cooldowns.overload > 0) return;
    this.#cooldowns.overload = OVERLOAD_COOLDOWN;
    this.#overloadTimer = OVERLOAD_DURATION;
    this.#requestShake(2, 0.15);
  }

  #activateDrone() {
    if (this.#cooldowns.drone > 0 || this.#drones.length >= DRONE_MAX) return;
    this.#cooldowns.drone = DRONE_COOLDOWN;
    const occupiedSlots = new Set(this.#drones.map((drone) => drone.slot));
    let slot = 0;
    while (occupiedSlots.has(slot) && slot < DRONE_MAX) slot += 1;
    if (slot >= DRONE_MAX) return;

    this.#drones.push({
      slot,
      angle: this.#droneOrbitAngle + (slot / DRONE_MAX) * Math.PI * 2,
      age: 0,
      shotTimer: DRONE_INTERVAL,
      x: 0,
      y: 0,
    });
  }

  #updateDrones(player, enemyManager, deltaTime) {
    const targets = enemyManager?.targets ?? [];
    this.#droneOrbitAngle = (this.#droneOrbitAngle + deltaTime * 1.8) % (Math.PI * 2);
    for (const drone of this.#drones) {
      drone.age += deltaTime;
      drone.angle = this.#droneOrbitAngle + (drone.slot / DRONE_MAX) * Math.PI * 2;
      drone.x = player.x + Math.cos(drone.angle) * 48;
      drone.y = player.y + Math.sin(drone.angle) * 30 - 24;
      drone.shotTimer -= deltaTime;

      if (drone.shotTimer <= 0) {
        drone.shotTimer += DRONE_INTERVAL;
        let target = null;
        let nearest = Infinity;
        for (const enemy of targets) {
          if (enemy.dead || enemy.removed || enemy.exploding) continue;
          if (!sees(enemyManager, player, enemy)) continue;
          const distance = Math.hypot(enemy.x - drone.x, enemy.y - drone.y);
          if (distance < nearest) {
            nearest = distance;
            target = enemy;
          }
        }
        if (target) {
          const empowered = this.#ultimateBuffTimer > 0;
          const buffTier = this.#ultimateBuffTier;
          this.#effects.push({
            type: "drone-shot",
            x1: drone.x,
            y1: drone.y,
            x2: target.x,
            y2: target.y,
            age: 0,
            duration: 0.12,
            empowered,
            buffTier,
          });
          this.#damageEnemy(target, DRONE_DAMAGE * this.#getBuffDamageMultiplier(), enemyManager);
        }
      }
    }
    this.#drones = this.#drones.filter((drone) => drone.age < DRONE_DURATION);
  }

  #fireUltimate(player, enemyManager, mouseWorldPosition) {
    if (!this.#ultimateCharging) return;
    const charge = this.#ultimateCharge;
    const fullyCharged = charge >= ULTIMATE_MAX_CHARGE;
    const buffTier = fullyCharged ? "green" : charge > 5 ? "red" : null;
    const damage = (20 + 10 * charge) * (fullyCharged ? 1.45 : 1);
    const targets = (enemyManager?.targets ?? []).filter((enemy) => !enemy.exploding && sees(enemyManager, player, enemy));
    let target = null;

    if (mouseWorldPosition) {
      let hoveredDistance = Infinity;
      for (const enemy of targets) {
        const cursorDistance = Math.hypot(enemy.x - mouseWorldPosition.x, enemy.y - mouseWorldPosition.y);
        if (cursorDistance <= Math.max(enemy.radius, 20) && cursorDistance < hoveredDistance) {
          hoveredDistance = cursorDistance;
          target = enemy;
        }
      }
    }

    if (!target) {
      for (const enemy of targets) {
        if (!target || enemy.health > target.health) target = enemy;
      }
    }

    if (target) {
      this.#effects.push({
        type: "laser",
        x1: player.x,
        y1: player.y,
        x2: target.x,
        y2: target.y,
        age: 0,
        duration: 0.32,
        red: buffTier === "red",
        green: buffTier === "green",
        chargeRatio: clamp(charge / ULTIMATE_MAX_CHARGE, 0, 1),
      });
      this.#damageEnemy(target, damage, enemyManager);
    }
    // Quanto mais carregado, mais o laser sacode a tela.
    this.#requestShake(5 + charge * 0.7, 0.3 + charge * 0.03);

    if (buffTier) {
      this.#ultimateBuffTimer = ULTIMATE_BUFF_DURATION;
      this.#ultimateBuffTier = buffTier;
    }
    this.#cooldowns.ultimate = ULTIMATE_COOLDOWN;
    this.#ultimateCharging = false;
    this.#ultimateCharge = 0;
  }

  #updateRiftTrails(enemyManager, deltaTime) {
    const targets = enemyManager?.targets ?? [];
    for (const effect of this.#effects) {
      if (effect.type !== "trail") continue;
      for (const enemy of targets) {
        if (enemy.exploding || enemy.dead) continue;
        if (distanceToSegment(enemy.x, enemy.y, effect.startX, effect.startY, effect.endX, effect.endY)
          <= enemy.radius + 10) {
          this.#damageEnemy(enemy, RIFT_TRAIL_DPS * deltaTime * (effect.damageMultiplier ?? 1), enemyManager);
        }
      }
    }
  }

  #damageEnemy(enemy, amount, enemyManager, defeatedQueue = null) {
    if (!enemy || enemy.dead || enemy.removed || enemy.exploding) return false;
    const wasAlive = !enemy.dead;
    const applied = enemy.takeDamage(amount * this.damageMultiplier * this.#waveScale, { owner: this.owner });
    if (applied && wasAlive && enemy.dead) {
      if (defeatedQueue) defeatedQueue.push(enemy);
      else this.onEnemyDefeated(enemy, enemyManager);
    }
    return applied;
  }

  onEnemyDefeated(enemy, enemyManager) {
    if (!enemy || this.#reportedDefeats.has(enemy)) return;
    const queue = [enemy];
    const targets = enemyManager?.targets ?? [];
    for (let queueIndex = 0; queueIndex < queue.length; queueIndex += 1) {
      const defeated = queue[queueIndex];
      if (!defeated || this.#reportedDefeats.has(defeated)) continue;
      this.#reportedDefeats.add(defeated);
      this.#onEnemyDefeated?.({
        id: defeated.type,
        name: defeated.name,
        description: "Ameaça neutralizada: " + defeated.name + ".",
      });

      if (this.#nucleusProcessed.has(defeated)) continue;
      this.#nucleusProcessed.add(defeated);
      if (Math.random() >= NUCLEUS_CHANCE) continue;

      this.#effects.push({
        type: "pulse",
        x: defeated.x,
        y: defeated.y,
        age: 0,
        duration: 0.35,
        radius: NUCLEUS_RADIUS,
        color: "#ffbd65",
      });

      for (const nearby of targets) {
        if (nearby === defeated || nearby.dead || nearby.exploding) continue;
        if (Math.hypot(nearby.x - defeated.x, nearby.y - defeated.y) > NUCLEUS_RADIUS + nearby.radius) continue;
        if (!sees(enemyManager, defeated, nearby)) continue;
        this.#damageEnemy(nearby, NUCLEUS_DAMAGE, enemyManager, queue);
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
    const chargingTier = this.#ultimateCharging && this.#ultimateCharge >= ULTIMATE_MAX_CHARGE
      ? "green"
      : this.#ultimateCharging && this.#ultimateCharge > 5 ? "red" : null;
    const tier = chargingTier ?? (this.#ultimateBuffTimer > 0 ? this.#ultimateBuffTier : null);
    return { ultimateRed: tier === "red", ultimateGreen: tier === "green" };
  }

  get weaponModifiers() {
    const buffActive = this.#ultimateBuffTimer > 0;
    return {
      damage: this.#getBuffDamageMultiplier(),
      fireRate: (this.#overloadTimer > 0 ? 2 : 1) * (buffActive ? 1.25 : 1),
      paused: this.#ultimateCharging,
      ultimateTier: buffActive ? this.#ultimateBuffTier : null,
    };
  }

  get hudState() {
    return {
      riftCharges: this.#riftCharges,
      riftMaxCharges: MAX_RIFT_CHARGES,
      riftRecharge: this.#riftCharges < MAX_RIFT_CHARGES ? Math.max(0, RIFT_RECHARGE - this.#riftRechargeTimer) : 0,
      pulseCooldown: this.#cooldowns.pulse,
      overloadCooldown: this.#cooldowns.overload,
      overloadRemaining: this.#overloadTimer,
      droneCooldown: this.#cooldowns.drone,
      droneCount: this.#drones.length,
      ultimateCooldown: this.#cooldowns.ultimate,
      ultimateCharging: this.#ultimateCharging,
      ultimateCharge: this.#ultimateCharge,
      ultimateBuffRemaining: this.#ultimateBuffTimer,
      ultimateBuffTier: this.#ultimateBuffTier,
      // Recargas e durações máximas, para o HUD desenhar o progresso.
      maxCooldowns: { rift: RIFT_RECHARGE, pulse: 8, overload: OVERLOAD_COOLDOWN, drone: DRONE_COOLDOWN, ultimate: ULTIMATE_COOLDOWN },
      overloadDuration: OVERLOAD_DURATION,
      droneMax: DRONE_MAX,
      ultimateMaxCharge: ULTIMATE_MAX_CHARGE,
      ultimateBuffDuration: ULTIMATE_BUFF_DURATION,
    };
  }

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
    for (const effect of this.#effects) {
      const progress = Math.min(1, effect.age / effect.duration);
      if (effect.type === "trail") this.#renderRift(ctx, effect, progress, time);
      else if (effect.type === "pulse") this.#renderPulse(ctx, effect, progress);
      else if (effect.type === "laser") this.#renderLaser(ctx, effect, progress, time);
      else if (effect.type === "drone-shot") this.#renderDroneShot(ctx, effect, progress);
    }
    for (const drone of this.#drones) this.#renderDrone(ctx, drone, time);
    ctx.restore();
  }

  #renderAuras(ctx, owner, time) {
    const { x, y } = owner;
    if (this.#overloadTimer > 0) {
      // Sobrecarga: arcos elétricos estalando ao redor do operador.
      const rgb = this.#tierColor(this.#ultimateBuffTier, this.#ultimateBuffTimer > 0);
      const flicker = Math.floor(time * 14);
      additive(ctx, () => {
        glow(ctx, x, y, 46, rgb, 0.22);
        ring(ctx, x, y, 30 + Math.sin(time * 9) * 2, 1.6, rgb, 0.5);
        const random = rng(flicker * 7919);
        for (let i = 0; i < 4; i += 1) {
          const a1 = random() * TAU; const a2 = a1 + 0.5 + random() * 0.9;
          bolt(ctx, x + Math.cos(a1) * 30, y + Math.sin(a1) * 30, x + Math.cos(a2) * 34, y + Math.sin(a2) * 34,
            flicker * 31 + i, rgb, 0.85, 1.6, 6);
        }
      });
    }
    if (this.#ultimateCharging) {
      // Carga do laser: partículas sendo sugadas e um núcleo que cresce com a carga.
      const ratio = clamp(this.#ultimateCharge / ULTIMATE_MAX_CHARGE, 0, 1);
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
      // Fenda: faixa escura com bordas de energia irregulares.
      ctx.lineCap = "round";
      ctx.lineWidth = 26 * (1 - progress * 0.5);
      ctx.strokeStyle = rgba(rgb, 0.12 * fade);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      const shimmer = Math.floor(time * 10);
      bolt(ctx, x1, y1, x2, y2, seed + shimmer, rgb, 0.9 * fade, 3.2 * (1 - progress * 0.4), 9);
      bolt(ctx, x1, y1, x2, y2, seed * 3 + shimmer, rgb, 0.45 * fade, 1.6, 15);
      // Partículas flutuando ao longo do rasgo.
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
      // Portais nas duas pontas, girando e encolhendo.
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

  // Onda de Pulso (e a explosão do Núcleo Instável, em laranja).
  #renderPulse(ctx, effect, progress) {
    const nucleus = effect.color === "#ffbd65";
    const rgb = nucleus ? "255,170,80" : this.#tierColor(effect.buffTier, effect.empowered);
    const radius = effect.radius * easeOut(progress);
    const fade = 1 - progress;
    const seed = seedFrom(effect.x, effect.y, effect.radius);
    additive(ctx, () => {
      glow(ctx, effect.x, effect.y, effect.radius * (0.35 + progress * 0.4), rgb, 0.7 * fade * fade);
      ring(ctx, effect.x, effect.y, radius, 7 * fade + 1, rgb, fade);
      ring(ctx, effect.x, effect.y, radius * 0.72, 2.5 * fade + 0.5, rgb, 0.6 * fade);
      // Estrias radiais da onda de choque.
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
      // Dupla espiral ao redor do feixe.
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
    const rgb = this.#tierColor(effect.buffTier, effect.empowered);
    const fade = 1 - progress;
    additive(ctx, () => {
      beam(ctx, effect.x1, effect.y1, effect.x2, effect.y2, effect.empowered ? 3 : 2, rgb, fade);
      glow(ctx, effect.x2, effect.y2, 16, rgb, fade);
      glow(ctx, effect.x1, effect.y1, 10, rgb, 0.8 * fade);
    });
  }

  // Drone Sentinela: casco hexagonal, rotores girando e propulsor.
  #renderDrone(ctx, drone, time) {
    const rgb = this.#tierColor(this.#ultimateBuffTier, this.#ultimateBuffTimer > 0);
    const bob = Math.sin(drone.age * 5 + drone.slot) * 2;
    const x = drone.x; const y = drone.y + bob;
    const life = drone.age > DRONE_DURATION - 1 ? Math.max(0.25, (Math.sin(time * 30) + 1) / 2) : 1;
    // Sombra no chão.
    ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
    ctx.beginPath(); ctx.ellipse(x, y + 26, 11, 4, 0, 0, TAU); ctx.fill();
    additive(ctx, () => {
      glow(ctx, x, y + 9, 14, rgb, 0.5 * life);
      glow(ctx, x, y, 22, rgb, 0.22 * life);
    });
    ctx.save();
    ctx.globalAlpha = life;
    // Rotores nos quatro cantos.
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

  // Multijogador: estado visual e da HUD enviado ao convidado.
  get netState() {
    return toWire({
      cooldowns: this.#cooldowns, riftCharges: this.#riftCharges, riftRechargeTimer: this.#riftRechargeTimer,
      overloadTimer: this.#overloadTimer, ultimateBuffTimer: this.#ultimateBuffTimer, ultimateBuffTier: this.#ultimateBuffTier,
      ultimateCharging: this.#ultimateCharging, ultimateCharge: this.#ultimateCharge,
      drones: this.#drones.map((drone) => ({ slot: drone.slot, angle: drone.angle, age: drone.age, x: drone.x, y: drone.y })),
      effects: this.#effects,
      sk: [this.shake.seq, this.shake.strength, this.shake.duration],
      dm: this.damageMultiplier,
    });
  }

  applyNetState(state) {
    if (!state) return;
    this.#cooldowns = { pulse: 0, overload: 0, drone: 0, ultimate: 0, ...(state.cooldowns ?? {}) };
    this.#riftCharges = Number(state.riftCharges) || 0;
    this.#riftRechargeTimer = Number(state.riftRechargeTimer) || 0;
    this.#overloadTimer = Number(state.overloadTimer) || 0;
    this.#ultimateBuffTimer = Number(state.ultimateBuffTimer) || 0;
    this.#ultimateBuffTier = state.ultimateBuffTier ?? null;
    this.#ultimateCharging = state.ultimateCharging === true;
    this.#ultimateCharge = Number(state.ultimateCharge) || 0;
    this.#drones = Array.isArray(state.drones) ? state.drones : [];
    this.#effects = Array.isArray(state.effects) ? state.effects : [];
    if (Number.isFinite(state.dm)) this.damageMultiplier = state.dm;
    if (Array.isArray(state.sk)) this.shake = { seq: Number(state.sk[0]) || 0, strength: Number(state.sk[1]) || 0, duration: Number(state.sk[2]) || 0 };
  }

  advanceNet(deltaTime) {
    this.#updateEffects(deltaTime);
    for (const drone of this.#drones) drone.age += deltaTime;
  }

  cancelCharge() {
    this.#ultimateCharging = false;
    this.#ultimateCharge = 0;
  }

  reset() {
    this.#cooldowns = { pulse: 0, overload: 0, drone: 0, ultimate: 0 };
    this.#riftCharges = MAX_RIFT_CHARGES;
    this.#riftRechargeTimer = 0;
    this.#overloadTimer = 0;
    this.#ultimateBuffTimer = 0;
    this.#ultimateBuffTier = null;
    this.#ultimateCharging = false;
    this.#ultimateCharge = 0;
    this.#lastWave = 0;
    this.#lastResourceWave = 0;
    this.#drones = [];
    this.#droneOrbitAngle = 0;
    this.#effects = [];
    this.#reportedDefeats = new WeakSet();
    this.#nucleusProcessed = new WeakSet();
  }
}
