import { toWire } from "../net/wire.js";
import { additive, beam, bolt, brackets, easeIn, easeOut, glow, hexPath, rgba, ring, rng, seedFrom, sparks, TAU } from "./fx.js";
import { shakeRequest } from "./abilityScale.js";
import { VariantKit } from "./VariantKit.js";
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const segmentDistance = (point, start, end) => {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = dx * dx + dy * dy;
  if (length <= 0.001) return distance(point, start);
  const t = clamp(((point.x - start.x) * dx + (point.y - start.y) * dy) / length, 0, 1);
  return Math.hypot(point.x - start.x - dx * t, point.y - start.y - dy * t);
};

// Linha de visão; só o Q de cada operador ignora paredes.
const sees = (enemyManager, from, to) => {
  const obstacles = enemyManager?.obstacles;
  return !obstacles || obstacles.lineClear(from, to, 0);
};

const SHIELD_PER_WAVE = Object.freeze({ "operator-02": 40, "operator-03": 15, "operator-04": 25, "operator-05": 20 });

// Égide (suporte): números das habilidades.
const AEGIS = Object.freeze({
  rgb: "163,240,92", light: "230,255,205", color: "#a3f05c",
  leap: 200, leapAllyRadius: 140, leapShield: 15,
  restoreRadius: 230, restoreHeal: 0.25, restorePush: 80,
  stasisRange: 360, stasisRadius: 130, stasisDuration: 5, stasisSlow: 0.6, stasisRegen: 0.03,
  adrenalRadius: 260, adrenalDuration: 6, adrenalShield: 10,
  phoenixRadius: 260, phoenixPush: 120, reviveHealth: 0.5, reviveProtection: 2,
  needleHeal: 0.015, needleRange: 260, triage: 0.35, triageBonus: 1.5, idleDelay: 4, idleRegen: 0.015,
});

// Habilidades começam prontas (como no Operador 01); estes valores são as
// recargas aplicadas depois de cada uso.
const READY = Object.freeze({ q: 0, z: 0, x: 0, c: 0, v: 0 });
const COOLDOWNS = Object.freeze({
  "operator-02": { q: 7, z: 10, x: 18, c: 16, v: 60 },
  "operator-03": { q: 6, z: 9, x: 18, c: 14, v: 75 },
  "operator-04": { q: 8, z: 12, x: 20, c: 6, v: 65 },
  "operator-05": { q: 7, z: 12, x: 16, c: 18, v: 80 },
});

export class SpecialistAbilitySystem {
  #operatorId;
  #onEnemyDefeated;
  #cooldowns;
  #effects = [];
  #structures = [];
  #history = [];
  #historyTimer = 0;
  #timers = { focus: 0, gravity: 0, anchor: 0, reservoir: 0, network: 0, rewindInvulnerability: 0, stasis: 0, adrenal: 0 };
  // Égide: tempo sem levar dano (Autorreparo), vida no quadro anterior e espera entre os "+" de cura.
  #idle = 0;
  #lastHealth = null;
  #healPopup = 0;
  #self = null;
  #reservoirDamage = 0;
  #reservoirActive = false;
  #gravityDetonationPending = false;
  #spectreCharges = 2;
  #spectreRechargeTimer = 0;
  #lastWave = 0;
  #lastEnemyDefeated = new WeakSet();
  #markedEnemy = null;
  #markedTimer = 0;
  #beacon = null;
  #ultimateUsed = false;

  // Aprimoramentos: velocidade de recarga, dano das habilidades e dono dos acertos.
  cooldownRate = 1;
  damageMultiplier = 1;
  owner;
  // Tremor de tela da última habilidade forte (o Game/GuestGame aplica na câmera).
  shake = { seq: 0, strength: 0, duration: 0 };
  // Dano do personagem (estilo LoL): as habilidades somam "base + X% do Dano".
  attackDamage = 10;
  // Esquadrão (anfitrião): [{ player, augments }] de todos, você incluído. A Égide
  // cura, protege e acelera os aliados por aqui.
  squad = null;
  #anchorPulse = 0;

  // Variações escolhidas no loadout (teclas que não usam a habilidade padrão).
  #kit;
  #lastPlayer = null;

  constructor(operatorId, { onEnemyDefeated = null, owner = "host", loadout = null } = {}) {
    if (!COOLDOWNS[operatorId]) throw new TypeError("Operador especialista inválido.");
    this.#operatorId = operatorId;
    this.#onEnemyDefeated = onEnemyDefeated;
    this.owner = owner;
    this.#cooldowns = { ...READY };
    this.#kit = new VariantKit(operatorId, loadout);
  }

  get loadout() { return this.#kit.loadout; }

  // Contexto que as variações usam para ferir, curar e tremer a tela.
  #kitContext(player, enemyManager, world, mouse) {
    return {
      player, enemyManager, world, mouse, owner: this.owner, power: this.damageMultiplier, cooldownRate: this.cooldownRate,
      squad: this.#squadMembers(player),
      damage: (enemy, amount) => this.#damage(enemy, amount, enemyManager),
      heal: (target, amount, popup = true) => this.#healPlayer(target, amount, { popup }),
      ad: (base, ratio) => this.#ad(base, ratio),
      shake: (strength, duration) => this.#requestShake(strength, duration),
    };
  }

  update(input, player, enemyManager, deltaTime, world, mouseWorldPosition = null) {
    const dt = clamp(deltaTime, 0, 0.1);
    const wave = enemyManager?.wave ?? 1;
    const kit = this.#kit;
    const rate = this.cooldownRate * kit.cooldownBoost;
    for (const key of Object.keys(this.#cooldowns)) this.#cooldowns[key] = Math.max(0, this.#cooldowns[key] - dt * rate);
    for (const key of Object.keys(this.#timers)) this.#timers[key] = Math.max(0, this.#timers[key] - dt);
    if (this.#operatorId === "operator-03" && this.#spectreCharges < 2) {
      this.#spectreRechargeTimer += dt * this.cooldownRate;
      while (this.#spectreRechargeTimer >= 6 && this.#spectreCharges < 2) { this.#spectreRechargeTimer -= 6; this.#spectreCharges += 1; }
    }
    this.#markedTimer = Math.max(0, this.#markedTimer - dt);
    if (this.#markedTimer <= 0) this.#markedEnemy = null;
    this.#effects = this.#effects.filter((effect) => (effect.age += dt) < effect.duration);
    for (const item of this.#structures) {
      item.age += dt;
      // Holograma do Passo Fantasma explode quando some.
      if (item.type === "decoy" && item.explodes && item.age >= item.duration) {
        item.explodes = false;
        for (const enemy of enemyManager?.targets ?? []) {
          if (distance(enemy, item) <= 90 + enemy.radius && sees(enemyManager, item, enemy)) this.#damage(enemy, this.#ad(3, 0.5), enemyManager);
        }
        this.#effects.push({ type: "reservoir-blast", x: item.x, y: item.y, radius: 90, age: 0, duration: 0.45, rgb: "167,139,250", light: "225,215,255" });
      }
    }
    this.#structures = this.#structures.filter((item) => item.age < item.duration);

    if (wave !== this.#lastWave) {
      const waves = this.#lastWave === 0 ? wave : Math.max(0, wave - this.#lastWave);
      this.#lastWave = wave;
      if (waves > 0) player.addShield(SHIELD_PER_WAVE[this.#operatorId] * waves);
    }

    this.#applyOperatorState(player, enemyManager, dt);
    if (this.#operatorId === "operator-03") this.#recordPosition(player, dt);

    const context = this.#kitContext(player, enemyManager, world, mouseWorldPosition);
    // Tecla com variação escolhida no loadout: quem cuida é o kit.
    const pressed = (key) => input.consumePressed("Key" + key);
    if (pressed("Q")) {
      if (kit.handles("Q")) kit.cast("Q", context);
      else if (this.#cooldowns.q <= 0 && (this.#operatorId !== "operator-03" || this.#spectreCharges > 0)) this.#activateQ(player, enemyManager, world, mouseWorldPosition);
    }
    if (pressed("Z")) {
      if (kit.handles("Z")) kit.cast("Z", context);
      else if (this.#cooldowns.z <= 0) this.#activateZ(player, enemyManager, mouseWorldPosition);
    }
    if (pressed("X")) {
      if (kit.handles("X")) kit.cast("X", context);
      else if (this.#cooldowns.x <= 0) this.#activateX(player, enemyManager, mouseWorldPosition);
    }
    if (pressed("C")) {
      if (kit.handles("C")) kit.cast("C", context);
      else if (this.#cooldowns.c <= 0) this.#activateC(player, enemyManager);
    }
    if (pressed("V")) {
      if (kit.handles("V")) kit.cast("V", context);
      else if ((this.#cooldowns.v <= 0 || (this.#operatorId === "operator-02" && this.#reservoirActive))
        && (this.#operatorId !== "operator-03" || this.#history.length >= 51)) {
        this.#activateUltimate(player, enemyManager, world, mouseWorldPosition);
      }
    }
    kit.update(context, dt);
    // Pulso Global: zera também as recargas das habilidades padrão.
    if (kit.takeResetRequest()) for (const key of ["q", "z", "x", "c"]) this.#cooldowns[key] = 0;
    this.#applyKitState(player);
    this.#lastPlayer = player;

    if (this.#operatorId === "operator-02") this.#updateVanguard(player, enemyManager, dt);
    if (this.#operatorId === "operator-03") this.#updateSpectre(player, enemyManager, dt);
    if (this.#operatorId === "operator-04") this.#updateArchitect(player, enemyManager, dt);
    if (this.#operatorId === "operator-05") this.#updateAegis(player, enemyManager, dt);
  }

  // Efeitos das variações no operador (velocidade, invulnerabilidade, empurrão).
  #applyKitState(player) {
    const kit = this.#kit;
    player.setMovementModifier?.((this.#operatorId === "operator-03" && this.#timers.focus > 0 ? 0.7 : 1) * kit.speedMultiplier);
    if (kit.invulnerable) player.setInvulnerable?.(true);
    if (kit.knockbackImmune) player.setKnockbackImmune?.(true);
  }

  #applyOperatorState(player, enemyManager, dt) {
    player.setMovementModifier?.(this.#operatorId === "operator-03" && this.#timers.focus > 0 ? 0.7 : 1);
    player.setDamageReduction?.(this.#operatorId === "operator-02" && this.#timers.anchor > 0 ? 0.5 : 1);
    player.setMovementLocked?.(this.#operatorId === "operator-02" && this.#timers.anchor > 0);
    player.setReflectProjectiles?.(this.#operatorId === "operator-02" && this.#timers.anchor > 0);
    player.setKnockbackImmune?.(this.#operatorId === "operator-02");
    player.setInvulnerable?.(this.#operatorId === "operator-03" && this.#timers.rewindInvulnerability > 0);
    player.setDamageInterceptor?.(this.#operatorId === "operator-02" && this.#timers.reservoir > 0
      ? (amount) => { this.#reservoirDamage = Math.min(100, this.#reservoirDamage + amount); return amount; }
      : null);
    player.setShieldAbsorbCallback?.(this.#operatorId === "operator-02"
      ? (x, y) => this.#repulsion(x, y, enemyManager)
      : null);
    if (this.#timers.anchor <= 0 && this.#operatorId === "operator-02") {
      player.setMovementLocked?.(false);
      player.setReflectProjectiles?.(false);
    }
    void dt;
  }

  #activateQ(player, enemyManager, world, mouse) {
    if (this.#operatorId === "operator-05") { this.#aegisLeap(player, world, mouse); return; }
    const target = mouse ?? { x: player.x + Math.cos(player.facingAngle) * 160, y: player.y + Math.sin(player.facingAngle) * 160 };
    const dx = target.x - player.x;
    const dy = target.y - player.y;
    const length = Math.max(0.001, Math.hypot(dx, dy));
    const angle = Math.atan2(dy, dx);
    if (this.#operatorId === "operator-02") {
      const start = { x: player.x, y: player.y };
      const end = { x: clamp(player.x + dx / length * 160, player.radius, world.width - player.radius),
        y: clamp(player.y + dy / length * 160, player.radius, world.height - player.radius) };
      player.x = end.x; player.y = end.y;
      let hits = 0;
      for (const enemy of enemyManager?.targets ?? []) {
        if (segmentDistance(enemy, start, end) <= enemy.radius + 24 && hits < 5) {
          this.#damage(enemy, this.#ad(3, 0.5), enemyManager);
          enemy.applyStun?.(0.6);
          player.addShield(10);
          hits += 1;
        }
      }
      this.#effects.push({ type: "ram", start, end, age: 0, duration: 0.45, color: "#ffb14d" });
      this.#requestShake(hits ? 5 : 3, 0.22);
    } else if (this.#operatorId === "operator-03") {
      const start = { x: player.x, y: player.y };
      const travel = Math.min(220, length);
      player.x = clamp(player.x + dx / length * travel, player.radius, world.width - player.radius);
      player.y = clamp(player.y + dy / length * travel, player.radius, world.height - player.radius);
      this.#structures.push({ type: "decoy", x: start.x, y: start.y, age: 0, duration: 3, explodes: true });
      this.#spectreCharges = Math.max(0, this.#spectreCharges - 1);
      this.#cooldowns.q = 0;
      for (const enemy of enemyManager?.targets ?? []) {
        if (enemy.type === "spitter") enemy.setTaunt?.(start, 3);
      }
      this.#effects.push({ type: "blink", x: player.x, y: player.y, age: 0, duration: 0.4, color: "#9a83ff" });
    } else {
      const turret = this.#nearestStructure(player, "turret");
      if (turret) {
        const old = { x: player.x, y: player.y };
        player.x = turret.x; player.y = turret.y;
        turret.x = old.x; turret.y = old.y;
      } else {
        player.x = clamp(player.x + Math.cos(angle) * 150, player.radius, world.width - player.radius);
        player.y = clamp(player.y + Math.sin(angle) * 150, player.radius, world.height - player.radius);
      }
      this.#effects.push({ type: "blink", x: player.x, y: player.y, age: 0, duration: 0.4, color: "#65ead8" });
      // Chegada: choque nos inimigos colados.
      for (const enemy of enemyManager?.targets ?? []) {
        if (distance(enemy, player) <= 80 + enemy.radius) { this.#damage(enemy, this.#ad(2, 0.2), enemyManager); enemy.applyStun?.(0.5); }
      }
      this.#effects.push({ type: "emp", x: player.x, y: player.y, radius: 80, age: 0, duration: 0.35, color: "#65ead8" });
      this.#requestShake(2, 0.12);
    }
    this.#cooldowns.q = this.#operatorId === "operator-03" ? 0 : COOLDOWNS[this.#operatorId].q;
  }

  #activateZ(player, enemyManager, mouse) {
    if (this.#operatorId === "operator-05") { this.#aegisRestore(player, enemyManager); return; }
    const targets = enemyManager?.targets ?? [];
    if (this.#operatorId === "operator-02") {
      const angle = player.facingAngle;
      const center = { x: player.x + Math.cos(angle) * 82, y: player.y + Math.sin(angle) * 82 };
      const wall = { type: "wall", x: center.x, y: center.y, angle: angle + Math.PI / 2, width: 150, age: 0, duration: 5, trappedIds: new Set() };
      this.#requestShake(3, 0.18);
      this.#structures.push(wall);
      let trapped = 0;
      for (const enemy of targets) {
        if (enemy.type !== "crawler" || distance(enemy, center) >= 85 || trapped >= 2 || !sees(enemyManager, center, enemy)) continue;
        enemy.setTrapped?.(5);
        wall.trappedIds.add(enemy);
        trapped += 1;
      }
    } else if (this.#operatorId === "operator-03") {
      let target = null;
      for (const enemy of targets) {
        if (distance(enemy, player) > 450 || !sees(enemyManager, player, enemy)) continue;
        if (!target || enemy.health > target.health) target = enemy;
      }
      if (target) {
        this.#markedEnemy = target;
        this.#markedTimer = 6;
        target.applyDamageTakenMultiplier?.(2, 6, "hunt-mark");
        target.applyChill?.(0.3, 6);
        this.#effects.push({ type: "mark", x: target.x, y: target.y, age: 0, duration: 6, color: "#a78bfa", target });
      }
    } else {
      // Lançado para trás de uma parede, o EMP explode onde bate nela.
      const aimed = mouse ?? player;
      const center = enemyManager?.obstacles ? enemyManager.obstacles.lastClearPoint(player, aimed) : aimed;
      const radius = 170;
      this.#effects.push({ type: "emp", x: center.x, y: center.y, radius, age: 0, duration: 0.55, color: "#65ead8" });
      for (const enemy of targets) {
        if (distance(enemy, center) <= radius + enemy.radius && sees(enemyManager, center, enemy)) {
          enemy.applyStun?.(2);
          if (enemy.type === "spitter") enemy.disableRanged?.(4);
          this.#damage(enemy, this.#ad(2, 0.4), enemyManager);
        }
      }
      this.#requestShake(4, 0.22);
    }
    this.#cooldowns.z = COOLDOWNS[this.#operatorId].z;
  }

  #activateX(player, enemyManager, mouse = null) {
    if (this.#operatorId === "operator-05") { this.#aegisStasis(player, enemyManager, mouse); return; }
    if (this.#operatorId === "operator-02") {
      this.#timers.gravity = 1.5;
      this.#gravityDetonationPending = true;
      this.#effects.push({ type: "gravity", x: player.x, y: player.y, radius: 220, age: 0, duration: 1.5, color: "#ffb14d" });
      this.#requestShake(2.5, 1.2);
    } else if (this.#operatorId === "operator-03") {
      this.#timers.focus = 5;
      player.setMovementModifier?.(0.7);
      this.#requestShake(2, 0.15);
      this.#effects.push({ type: "focus", x: player.x, y: player.y, age: 0, duration: 5, color: "#9a83ff" });
    } else {
      this.#timers.network = 8;
      this.#effects.push({ type: "network", age: 0, duration: 8, color: "#65ead8" });
    }
    this.#cooldowns.x = COOLDOWNS[this.#operatorId].x;
    void enemyManager;
  }

  #activateC(player, enemyManager) {
    if (this.#operatorId === "operator-05") { this.#aegisAdrenal(player); return; }
    if (this.#operatorId === "operator-02") {
      this.#timers.anchor = 6;
      player.setMovementLocked?.(true);
      player.setDamageReduction?.(0.5);
      player.setReflectProjectiles?.(true);
      this.#effects.push({ type: "anchor", x: player.x, y: player.y, age: 0, duration: 6, color: "#ffb14d" });
      this.#anchorPulse = 0;
      this.#requestShake(4, 0.2);
    } else if (this.#operatorId === "operator-03") {
      this.#beacon = { x: player.x, y: player.y, age: 0, duration: 10 };
      this.#effects.push({ type: "beacon", x: player.x, y: player.y, age: 0, duration: 10, color: "#9a83ff" });
    } else {
      const active = this.#structures.filter((item) => item.type === "turret");
      if (active.length < 2) this.#structures.push({ type: "turret", x: player.x, y: player.y, age: 0, duration: 18, shotTimer: 0, color: "#65ead8" });
      else return;
    }
    this.#cooldowns.c = COOLDOWNS[this.#operatorId].c;
    void enemyManager;
  }

  #activateUltimate(player, enemyManager, world, mouse) {
    if (this.#operatorId === "operator-05") { this.#aegisPhoenix(player, enemyManager, world); return; }
    if (this.#operatorId === "operator-02") {
      if (this.#reservoirActive) {
        this.#releaseReservoir(player, enemyManager);
      } else {
        this.#reservoirDamage = 0;
        this.#timers.reservoir = 6;
        this.#reservoirActive = true;
        player.setDamageInterceptor?.((amount) => { this.#reservoirDamage = Math.min(100, this.#reservoirDamage + amount); return amount; });
        this.#effects.push({ type: "reservoir", x: player.x, y: player.y, age: 0, duration: 6, color: "#ffb14d" });
      }
    } else if (this.#operatorId === "operator-03") {
      this.#rewind(player, enemyManager, world);
    } else {
      const target = this.#findAimedEnemy(enemyManager, mouse, player);
      if (target?.type === "boss") target.applyStun?.(4);
      else if (target) {
        target.convertToAlly?.(12);
        target.isAlly = true;
        target.allyTimer = 12;
      }
      this.#effects.push({ type: "hack", x: target?.x ?? player.x, y: target?.y ?? player.y, age: 0, duration: 1.2, color: "#65ead8" });
      this.#requestShake(5, 0.3);
    }
    this.#cooldowns.v = COOLDOWNS[this.#operatorId].v;
    this.#ultimateUsed = true;
  }

  #releaseReservoir(player, enemyManager) {
    const stored = this.#reservoirDamage;
    const radius = clamp(140 + stored * 1.8, 140, 320);
    this.#effects.push({ type: "reservoir-blast", x: player.x, y: player.y, radius, age: 0, duration: 0.6, color: "#ffb14d" });
    // Mesmo sem nada guardado a onda machuca; cada ponto guardado vale 1,5 de dano.
    for (const enemy of enemyManager?.targets ?? []) {
      if (distance(enemy, player) <= radius + enemy.radius && sees(enemyManager, player, enemy)) this.#damage(enemy, this.#ad(8, 1.2) + stored * 1.5, enemyManager);
    }
    this.#requestShake(6 + stored * 0.05, 0.4);
    this.#reservoirDamage = 0;
    this.#timers.reservoir = 0;
    this.#reservoirActive = false;
    player.setDamageInterceptor?.(null);
  }

  #rewind(player, enemyManager, world) {
    if (this.#history.length < 2) return;
    const path = [...this.#history];
    const snapshot = path[0];
    for (const enemy of enemyManager?.targets ?? []) {
      const hit = path.some((point, index) => index > 0 && segmentDistance(enemy, path[index - 1], point) <= enemy.radius + 12);
      if (hit) this.#damage(enemy, this.#ad(5, 0.7), enemyManager);
    }
    this.#requestShake(6, 0.35);
    player.x = clamp(snapshot.x, player.radius, world.width - player.radius);
    player.y = clamp(snapshot.y, player.radius, world.height - player.radius);
    player.restoreVitals?.(snapshot.health, snapshot.shield);
    this.#timers.rewindInvulnerability = 1;
    player.setInvulnerable?.(true);
    this.#history = [];
    this.#effects.push({ type: "rewind", path, age: 0, duration: 0.8, color: "#9a83ff" });
    this.#cooldowns.v = COOLDOWNS[this.#operatorId].v;
  }

  #recordPosition(player, dt) {
    this.#historyTimer += dt;
    if (this.#historyTimer < 0.1) return;
    this.#historyTimer %= 0.1;
    this.#history.push({ x: player.x, y: player.y, health: player.health, shield: player.totalShield });
    while (this.#history.length > 51) this.#history.shift();
  }

  #updateVanguard(player, enemyManager, dt) {
    if (this.#timers.gravity > 0) {
      for (const enemy of enemyManager?.targets ?? []) {
        const d = distance(enemy, player);
        if (d > 0 && d < 220 && sees(enemyManager, player, enemy)) {
          enemy.x += (player.x - enemy.x) / d * 170 * dt;
          enemy.y += (player.y - enemy.y) / d * 170 * dt;
        }
      }
    } else if (this.#gravityDetonationPending) {
      for (const enemy of enemyManager?.targets ?? []) {
        if (distance(enemy, player) < 220 && sees(enemyManager, player, enemy)) this.#damage(enemy, this.#ad(5, 0.7), enemyManager);
      }
      this.#effects.push({ type: "reservoir-blast", x: player.x, y: player.y, radius: 220, age: 0, duration: 0.45, color: "#ffb14d" });
      this.#gravityDetonationPending = false;
      this.#requestShake(6, 0.3);
    }
    if (this.#timers.reservoir <= 0 && this.#reservoirActive) this.#releaseReservoir(player, enemyManager);
    // Muralha: quem encosta leva choque (4 por segundo).
    for (const wall of this.#structures) {
      if (wall.type !== "wall") continue;
      const cos = Math.cos(wall.angle); const sin = Math.sin(wall.angle);
      for (const enemy of enemyManager?.targets ?? []) {
        const dx = enemy.x - wall.x; const dy = enemy.y - wall.y;
        if (Math.abs(dx * cos + dy * sin) <= wall.width / 2 && Math.abs(-dx * sin + dy * cos) <= enemy.radius + 12) this.#damage(enemy, this.#ad(2, 0.2) * dt, enemyManager);
      }
    }
    // Ancoragem: uma onda de choque por segundo em volta.
    if (this.#timers.anchor > 0) {
      this.#anchorPulse -= dt;
      if (this.#anchorPulse <= 0) {
        this.#anchorPulse = 1;
        for (const enemy of enemyManager?.targets ?? []) {
          if (distance(enemy, player) <= 110 + enemy.radius && sees(enemyManager, player, enemy)) this.#damage(enemy, this.#ad(1, 0.2), enemyManager);
        }
        this.#effects.push({ type: "repulsion", x: player.x, y: player.y, radius: 110, age: 0, duration: 0.35, color: "#ffb14d" });
      }
    }
  }

  #updateSpectre(player, enemyManager, dt) {
    const decoys = this.#structures.filter((item) => item.type === "decoy");
    if (decoys.length) {
      for (const enemy of enemyManager?.targets ?? []) {
        if (enemy.type !== "spitter") continue;
        const nearestDecoy = decoys.reduce((best, decoy) =>
          !best || distance(enemy, decoy) < distance(enemy, best) ? decoy : best, null);
        enemy.setTaunt?.(nearestDecoy, 0.2);
      }
    }
    if (this.#markedEnemy && this.#markedEnemy.dead) {
      this.#cooldowns.z = 0;
      this.#markedEnemy = null;
      this.#markedTimer = 0;
    }
    if (this.#beacon) {
      this.#beacon.age += dt;
      for (const enemy of enemyManager?.targets ?? []) {
        if (distance(enemy, this.#beacon) <= 170 && sees(enemyManager, this.#beacon, enemy)) enemy.applyDamageTakenMultiplier?.(1.5, 0.2, "signal-beacon");
      }
      if (this.#beacon.age >= this.#beacon.duration) this.#beacon = null;
    }
  }

  #updateArchitect(player, enemyManager, dt) {
    const turrets = this.#structures.filter((item) => item.type === "turret");
    for (const turret of turrets) {
      const passiveCadence = 1 + Math.max(0, turrets.length - 1) * 0.1;
      turret.shotTimer -= dt * passiveCadence * (this.#timers.network > 0 ? 2 : 1);
      if (turret.shotTimer > 0) continue;
      turret.shotTimer = 0.6;
      let target = null;
      for (const enemy of enemyManager?.targets ?? []) {
        if (enemy.isAlly || distance(enemy, turret) > 220 || !sees(enemyManager, turret, enemy)) continue;
        if (!target || distance(enemy, turret) < distance(target, turret)) target = enemy;
      }
      if (target) {
        this.#effects.push({ type: "turret-shot", x: turret.x, y: turret.y, targetX: target.x, targetY: target.y, age: 0, duration: 0.15, color: "#65ead8" });
        this.#damage(target, this.#ad(1, 0.1), enemyManager);
      }
    }
    if (this.#timers.network > 0 && turrets.length > 1) {
      const segments = [];
      for (let i = 1; i < turrets.length; i += 1) {
        const a = turrets[i - 1]; const b = turrets[i];
        // A rede não liga torretas através de um prédio.
        if (!sees(enemyManager, a, b)) continue;
        segments.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
        for (const enemy of enemyManager?.targets ?? []) {
          if (segmentDistance(enemy, a, b) < enemy.radius + 8) this.#damage(enemy, this.#ad(4, 0.6) * dt, enemyManager);
        }
      }
      if (segments.length) this.#effects.push({ type: "network-arc", segments, age: 0, duration: 0.12, color: "#65ead8" });
    }
  }

  // ---------- Égide (suporte) ----------

  // Todo o esquadrão (você incluído); sem esquadrão informado, só você.
  #squadMembers(player) {
    const squad = Array.isArray(this.squad) && this.squad.length ? this.squad : [{ player, augments: null }];
    return squad.some((member) => member.player === player) ? squad : [{ player, augments: null }, ...squad];
  }

  // Cura com Triagem: quem está abaixo de 35% da vida recebe 50% a mais.
  #healPlayer(target, amount, { popup = true } = {}) {
    if (!target || target.health <= 0 || !(amount > 0) || target.health >= target.maxHealth) return 0;
    const boosted = target.health < target.maxHealth * AEGIS.triage ? amount * AEGIS.triageBonus : amount;
    const before = target.health;
    target.heal(boosted);
    const healed = target.health - before;
    if (popup && healed > 0.05) this.#effects.push({ type: "heal", x: target.x, y: target.y - 34, age: 0, duration: 0.8, amount: Math.round(healed * 10) / 10 });
    return healed;
  }

  #aegisLeap(player, world, mouse) {
    const aim = mouse ?? { x: player.x + Math.cos(player.facingAngle) * AEGIS.leap, y: player.y + Math.sin(player.facingAngle) * AEGIS.leap };
    const dx = aim.x - player.x; const dy = aim.y - player.y;
    const length = Math.max(0.001, Math.hypot(dx, dy));
    const travel = Math.min(AEGIS.leap, length);
    let x = player.x + dx / length * travel; let y = player.y + dy / length * travel;
    // Aliado perto da mira: pousa colado nele (alcance um pouco maior que o salto).
    const ally = this.#squadMembers(player).map((member) => member.player)
      .filter((other) => other !== player && other.health > 0 && distance(other, aim) <= AEGIS.leapAllyRadius && distance(other, player) <= AEGIS.leap * 2)
      .sort((a, b) => distance(a, aim) - distance(b, aim))[0] ?? null;
    if (ally) {
      const angle = Math.atan2(player.y - ally.y, player.x - ally.x);
      x = ally.x + Math.cos(angle) * 42; y = ally.y + Math.sin(angle) * 42;
    }
    const start = { x: player.x, y: player.y };
    player.x = clamp(x, player.radius, world.width - player.radius);
    player.y = clamp(y, player.radius, world.height - player.radius);
    player.addShield(AEGIS.leapShield);
    if (ally) {
      ally.addShield(AEGIS.leapShield);
      this.#effects.push({ type: "aid-link", x1: player.x, y1: player.y, x2: ally.x, y2: ally.y, age: 0, duration: 0.6 });
    }
    this.#effects.push({ type: "aid-trail", x1: start.x, y1: start.y, x2: player.x, y2: player.y, age: 0, duration: 0.45 });
    this.#effects.push({ type: "blink", x: player.x, y: player.y, age: 0, duration: 0.4, color: AEGIS.color });
    this.#requestShake(2, 0.12);
    this.#cooldowns.q = COOLDOWNS["operator-05"].q;
  }

  #aegisRestore(player, enemyManager) {
    for (const member of this.#squadMembers(player)) {
      const target = member.player;
      if (target.health > 0 && distance(target, player) <= AEGIS.restoreRadius) this.#healPlayer(target, target.maxHealth * AEGIS.restoreHeal);
    }
    for (const enemy of enemyManager?.targets ?? []) {
      const d = distance(enemy, player);
      if (d > AEGIS.restoreRadius + enemy.radius || !sees(enemyManager, player, enemy)) continue;
      this.#damage(enemy, this.#ad(2, 0.4), enemyManager);
      if (d > 0.001 && enemy.type !== "boss") {
        enemy.x += (enemy.x - player.x) / d * AEGIS.restorePush;
        enemy.y += (enemy.y - player.y) / d * AEGIS.restorePush;
      }
    }
    this.#effects.push({ type: "restore", x: player.x, y: player.y, radius: AEGIS.restoreRadius, age: 0, duration: 0.6 });
    this.#requestShake(3, 0.2);
    this.#cooldowns.z = COOLDOWNS["operator-05"].z;
  }

  #aegisStasis(player, enemyManager, mouse) {
    const aim = mouse ?? { x: player.x + Math.cos(player.facingAngle) * 200, y: player.y + Math.sin(player.facingAngle) * 200 };
    const dx = aim.x - player.x; const dy = aim.y - player.y;
    const length = Math.max(0.001, Math.hypot(dx, dy));
    const reach = Math.min(AEGIS.stasisRange, length);
    const wanted = { x: player.x + dx / length * reach, y: player.y + dy / length * reach };
    // Não atravessa paredes: o campo abre onde a linha bate.
    const center = enemyManager?.obstacles ? enemyManager.obstacles.lastClearPoint(player, wanted) : wanted;
    this.#structures = this.#structures.filter((item) => item.type !== "stasis");
    this.#structures.push({ type: "stasis", x: center.x, y: center.y, radius: AEGIS.stasisRadius, age: 0, duration: AEGIS.stasisDuration });
    this.#timers.stasis = AEGIS.stasisDuration;
    this.#effects.push({ type: "restore", x: center.x, y: center.y, radius: AEGIS.stasisRadius, age: 0, duration: 0.45 });
    this.#requestShake(2, 0.15);
    this.#cooldowns.x = COOLDOWNS["operator-05"].x;
  }

  #aegisAdrenal(player) {
    const points = [];
    for (const member of this.#squadMembers(player)) {
      const target = member.player;
      if (target.health <= 0 || distance(target, player) > AEGIS.adrenalRadius) continue;
      member.augments?.addBuff?.("pressa", AEGIS.adrenalDuration, { silent: true });
      target.addShield(AEGIS.adrenalShield);
      points.push({ x: target.x, y: target.y });
    }
    this.#timers.adrenal = AEGIS.adrenalDuration;
    this.#effects.push({ type: "adrenal", x: player.x, y: player.y, points, radius: AEGIS.adrenalRadius, age: 0, duration: 0.9 });
    this.#requestShake(1.5, 0.12);
    this.#cooldowns.c = COOLDOWNS["operator-05"].c;
  }

  #aegisPhoenix(player, enemyManager, world) {
    const members = this.#squadMembers(player);
    const fallen = members.map((member) => member.player).filter((other) => other !== player && other.health <= 0);
    // Cura total só para quem estava de pé; quem levanta volta com 50%.
    const standing = members.map((member) => member.player).filter((other) => other.health > 0);
    const revived = [];
    fallen.forEach((other, index) => {
      const angle = (index / Math.max(1, fallen.length)) * TAU + Math.PI / 2;
      other.restoreVitals?.(other.maxHealth * AEGIS.reviveHealth, 0);
      other.x = clamp(player.x + Math.cos(angle) * 64, other.radius, world.width - other.radius);
      other.y = clamp(player.y + Math.sin(angle) * 64, other.radius, world.height - other.radius);
      other.protect?.(AEGIS.reviveProtection);
      // O Game avisa o convidado que a posição dele mudou aqui no anfitrião.
      other.forcedMove = true;
      revived.push({ x: other.x, y: other.y });
    });
    for (const target of standing) this.#healPlayer(target, target.maxHealth);
    for (const enemy of enemyManager?.targets ?? []) {
      const d = distance(enemy, player);
      if (d > AEGIS.phoenixRadius + enemy.radius || !sees(enemyManager, player, enemy)) continue;
      this.#damage(enemy, this.#ad(10, 1.5), enemyManager);
      if (d > 0.001 && enemy.type !== "boss") {
        enemy.x += (enemy.x - player.x) / d * AEGIS.phoenixPush;
        enemy.y += (enemy.y - player.y) / d * AEGIS.phoenixPush;
      }
    }
    this.#effects.push({ type: "phoenix", x: player.x, y: player.y, radius: AEGIS.phoenixRadius, revived, age: 0, duration: 1.2 });
    this.#requestShake(7, 0.45);
    this.#cooldowns.v = COOLDOWNS["operator-05"].v;
    this.#ultimateUsed = true;
  }

  #updateAegis(player, enemyManager, dt) {
    this.#self = player;
    this.#healPopup = Math.max(0, this.#healPopup - dt);
    // Autorreparo: 4 s sem levar dano, regenera aos poucos.
    if (this.#lastHealth !== null && player.health < this.#lastHealth - 0.001) this.#idle = 0;
    else this.#idle += dt;
    if (this.#idle >= AEGIS.idleDelay && player.health > 0) this.#healPlayer(player, player.maxHealth * AEGIS.idleRegen * dt, { popup: false });
    this.#lastHealth = player.health;
    // Campo de Estase: inimigos lentos e feridos; aliados dentro regeneram.
    for (const field of this.#structures) {
      if (field.type !== "stasis") continue;
      for (const enemy of enemyManager?.targets ?? []) {
        if (distance(enemy, field) > field.radius + enemy.radius) continue;
        enemy.applyChill?.(AEGIS.stasisSlow, 0.3);
        this.#damage(enemy, this.#ad(1, 0.2) * dt, enemyManager);
      }
      for (const member of this.#squadMembers(player)) {
        const target = member.player;
        if (target.health > 0 && distance(target, field) <= field.radius) this.#healPlayer(target, target.maxHealth * AEGIS.stasisRegen * dt, { popup: false });
      }
    }
  }

  // Lança-Nanitos: cada acerto cura quem estiver mais ferido por perto.
  #needleHeal(evolution) {
    const player = this.#self;
    if (!player || player.health <= 0) return;
    let target = null; let lowest = Infinity;
    for (const member of this.#squadMembers(player)) {
      const other = member.player;
      if (other.health <= 0 || other.health >= other.maxHealth || distance(other, player) > AEGIS.needleRange) continue;
      const ratio = other.health / other.maxHealth;
      if (ratio < lowest) { lowest = ratio; target = other; }
    }
    if (!target) return;
    const popup = this.#healPopup <= 0;
    if (popup) this.#healPopup = 0.45;
    this.#healPlayer(target, target.maxHealth * AEGIS.needleHeal * (evolution?.heal ?? 1) * this.#kit.weaponHealMultiplier, { popup });
  }

  #repulsion(x, y, enemyManager) {
    this.#effects.push({ type: "repulsion", x, y, radius: 90, age: 0, duration: 0.35, color: "#ffb14d" });
    for (const enemy of enemyManager?.targets ?? []) {
      const d = Math.hypot(enemy.x - x, enemy.y - y);
      if (d > 90 || d < 0.001 || !sees(enemyManager, { x, y }, enemy)) continue;
      enemy.x += (enemy.x - x) / d * 65;
      enemy.y += (enemy.y - y) / d * 65;
    }
  }

  #nearestStructure(player, type) {
    return this.#structures.filter((item) => item.type === type)
      .sort((a, b) => distance(a, player) - distance(b, player))[0] ?? null;
  }

  #findAimedEnemy(enemyManager, mouse, player) {
    const targets = enemyManager?.targets ?? [];
    if (mouse) {
      return targets.find((enemy) => distance(enemy, mouse) <= Math.max(enemy.radius, 20) && sees(enemyManager, player, enemy)) ?? null;
    }
    return null;
  }

  // Dano no estilo LoL: base + ratio × Dano do personagem.
  #ad(base, ratio) { return base + ratio * this.attackDamage; }

  #damage(enemy, amount, enemyManager) {
    if (!enemy || enemy.dead || enemy.removed || enemy.isAlly || !(amount > 0)) return false;
    const alive = !enemy.dead;
    enemy.takeDamage(amount * this.damageMultiplier, { owner: this.owner });
    if (alive && enemy.dead) this.onEnemyDefeated(enemy, enemyManager);
    return true;
  }

  #requestShake(strength, duration) { this.shake = shakeRequest(this.shake, strength, duration); }

  onEnemyDefeated(enemy, enemyManager) {
    if (!enemy || this.#lastEnemyDefeated.has(enemy)) return;
    this.#lastEnemyDefeated.add(enemy);
    this.#onEnemyDefeated?.({ id: enemy.type, name: enemy.name, description: enemy.description ?? "Ameaça neutralizada: " + enemy.name + "." });
    if (this.#operatorId === "operator-03" && (enemy.lastHitDistance ?? 0) > 300) {
      for (const key of Object.keys(this.#cooldowns)) this.#cooldowns[key] = Math.max(0, this.#cooldowns[key] - 1);
    }
    if (this.#operatorId === "operator-04" && Math.random() < 0.15) {
      for (const key of Object.keys(this.#cooldowns)) this.#cooldowns[key] = Math.max(0, this.#cooldowns[key] - 1);
      this.#effects.push({ type: "scrap", x: enemy.x, y: enemy.y, age: 0, duration: 0.6, color: "#65ead8" });
    }
    void enemyManager;
  }

  get weaponModifiers() {
    const turrets = this.#structures.filter((item) => item.type === "turret").length;
    const kit = this.#kit.weaponModifiers(this.#self ?? this.#lastPlayer);
    return {
      damage: (this.#operatorId === "operator-03" && this.#timers.focus > 0 ? 2 : 1) * kit.damage,
      critChance: kit.critChance,
      range: kit.range,
      multishot: kit.multishot,
      fireRate: this.#operatorId === "operator-04" ? Math.min(1.4, 1 + turrets * 0.1) : 1,
      paused: false,
      ultimateTier: null,
      rangeDamage: this.#operatorId === "operator-03",
      beacon: this.#beacon,
      focus: this.#timers.focus > 0,
      // Lança-Nanitos: cada acerto cura (só com ela; outra arma não cura assim).
      onHit: this.#operatorId === "operator-05" ? (enemy, damage, crit, evolution, weaponId) => { if (!weaponId || weaponId === "nano-lance") this.#needleHeal(evolution); } : undefined,
      weaponHeal: this.#kit.weaponHealMultiplier,
    };
  }

  get weaponVisualState() { return { ultimateRed: false, ultimateGreen: false }; }

  get worldEffects() {
    return this.#structures.filter((item) => item.type === "wall");
  }

  get hudState() {
    const labels = this.#operatorId === "operator-02"
      ? ["ARÍETE", "MURALHA", "GRAVIDADE", "ANCORAGEM", "RESERVATÓRIO"]
      : this.#operatorId === "operator-03"
        ? ["PASSO", "MARCA", "FOCO", "BALIZA", "RETROCESSO"]
        : this.#operatorId === "operator-05"
          ? ["SOCORRO", "RESTAURAR", "ESTASE", "ADRENAL", "FÊNIX"]
          : ["TROCA", "EMP", "REDE", "TORRETA", "HACKEAR"];
    const kit = this.#kit;
    return {
      operatorId: this.#operatorId,
      loadout: kit.loadout,
      slots: ["q", "z", "x", "c", "v"].map((key, index) => (kit.handles(key.toUpperCase()) ? kit.slot(key.toUpperCase()) : {
        variant: kit.loadout[key.toUpperCase()],
        key: key.toUpperCase(), label: labels[index],
        cooldown: key === "q" && this.#operatorId === "operator-03" && this.#spectreCharges === 0 ? Math.max(0, 6 - this.#spectreRechargeTimer) : this.#cooldowns[key],
        status: key === "q" && this.#operatorId === "operator-03"
          ? this.#spectreCharges + "/2" + (this.#spectreCharges === 0 ? " · " + Math.max(0, 6 - this.#spectreRechargeTimer).toFixed(1) + "s" : "")
          : key === "c" && this.#operatorId === "operator-04"
            ? this.#structures.filter((item) => item.type === "turret").length + "/2" + (this.#cooldowns.c > 0 ? " · " + this.#cooldowns.c.toFixed(1) + "s" : "")
            : this.#cooldowns[key] <= 0 ? "PRONTO" : this.#cooldowns[key].toFixed(1) + "s",
        ready: key === "q" && this.#operatorId === "operator-03" ? this.#spectreCharges > 0 : this.#cooldowns[key] <= 0,
        // Dados extras para o HUD: recarga máxima, cargas e efeito em andamento.
        maxCooldown: COOLDOWNS[this.#operatorId][key],
        ...this.#slotExtras(key),
      })),
      ultimateActive: this.#timers.reservoir > 0,
      ultimateCharge: this.#timers.reservoir,
      ultimateStoredDamage: this.#reservoirDamage,
      structureCount: this.#structures.filter((item) => item.type === "turret").length,
      focusRemaining: this.#timers.focus,
    };
  }

  #slotExtras(key) {
    const id = this.#operatorId;
    if (id === "operator-03" && key === "q") {
      return { charges: this.#spectreCharges, maxCharges: 2, recharge: this.#spectreCharges < 2 ? Math.max(0, 6 - this.#spectreRechargeTimer) : 0, rechargeMax: 6 };
    }
    if (id === "operator-04" && key === "c") return { charges: this.#structures.filter((item) => item.type === "turret").length, maxCharges: 2, chargesAreActive: true };
    const active = {
      "operator-02": { x: ["gravity", 1.5], c: ["anchor", 6], v: ["reservoir", 6] },
      "operator-03": { x: ["focus", 5] },
      "operator-04": { x: ["network", 8] },
      "operator-05": { x: ["stasis", AEGIS.stasisDuration], c: ["adrenal", AEGIS.adrenalDuration] },
    }[id]?.[key];
    if (!active) return {};
    return { active: this.#timers[active[0]], activeMax: active[1], stored: key === "v" && id === "operator-02" && this.#timers.reservoir > 0 ? this.#reservoirDamage : null };
  }

  render(ctx, owner = null) {
    const time = performance.now() / 1000;
    const rgb = this.#operatorId === "operator-02" ? "255,177,77" : this.#operatorId === "operator-03" ? "167,139,250" : "101,234,216";
    ctx.save();
    for (const item of this.#structures) {
      const life = Math.min(1, (item.duration - item.age) / 0.6, item.age / 0.25 + 0.2);
      if (item.type === "wall") this.#renderWall(ctx, item, life, time);
      else if (item.type === "turret") this.#renderTurret(ctx, item, life, time);
      else if (item.type === "decoy") this.#renderDecoy(ctx, item, life, time);
      else if (item.type === "stasis") this.#renderStasis(ctx, item, life, time);
    }
    if (this.#beacon) this.#renderBeacon(ctx, this.#beacon, time);
    this.#kit.render(ctx, owner);
    for (const effect of this.#effects) {
      const progress = Math.min(1, effect.age / effect.duration);
      const draw = {
        ram: () => this.#renderRam(ctx, effect, progress),
        blink: () => this.#renderBlink(ctx, effect, progress, effect.color === "#9a83ff" ? "167,139,250" : effect.color === AEGIS.color ? AEGIS.rgb : "101,234,216"),
        heal: () => this.#renderHeal(ctx, effect, progress),
        "aid-trail": () => this.#renderAidTrail(ctx, effect, progress),
        "aid-link": () => this.#renderAidLink(ctx, effect, progress, time),
        restore: () => this.#renderRestore(ctx, effect, progress),
        adrenal: () => this.#renderAdrenal(ctx, effect, progress),
        phoenix: () => this.#renderPhoenix(ctx, effect, progress),
        mark: () => this.#renderMark(ctx, effect, progress, time),
        emp: () => this.#renderEmp(ctx, effect, progress, time),
        gravity: () => this.#renderGravity(ctx, effect, progress, time, owner),
        focus: () => this.#renderFocus(ctx, effect, progress, time, owner),
        anchor: () => this.#renderAnchor(ctx, effect, progress, time),
        reservoir: () => this.#renderReservoir(ctx, effect, progress, time, owner),
        "reservoir-blast": () => this.#renderBlast(ctx, effect, progress),
        repulsion: () => this.#renderRepulsion(ctx, effect, progress),
        rewind: () => this.#renderRewind(ctx, effect, progress, time),
        "turret-shot": () => this.#renderTurretShot(ctx, effect, progress),
        "network-arc": () => this.#renderNetwork(ctx, effect, progress, time),
        hack: () => this.#renderHack(ctx, effect, progress, time),
        scrap: () => this.#renderScrap(ctx, effect, progress),
      }[effect.type];
      if (draw) draw();
    }
    void rgb;
    ctx.restore();
  }

  // ---------- Égide (verde-lima) ----------

  // Campo de Estase: círculo de hexágonos girando devagar, com bolhas subindo.
  #renderStasis(ctx, item, life, time) {
    const rgb = AEGIS.rgb;
    const { x, y, radius } = item;
    additive(ctx, () => {
      const gradient = ctx.createRadialGradient(x, y, radius * 0.2, x, y, radius);
      gradient.addColorStop(0, rgba(rgb, 0.04 * life));
      gradient.addColorStop(0.85, rgba(rgb, 0.16 * life));
      gradient.addColorStop(1, rgba(rgb, 0));
      ctx.fillStyle = gradient;
      ctx.beginPath(); ctx.arc(x, y, radius, 0, TAU); ctx.fill();
      ring(ctx, x, y, radius, 2, rgb, 0.75 * life);
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = rgba(AEGIS.light, 0.35 * life);
      for (let i = 0; i < 6; i += 1) {
        const angle = time * 0.4 + (i / 6) * TAU;
        hexPath(ctx, x + Math.cos(angle) * radius * 0.55, y + Math.sin(angle) * radius * 0.55, 18, time * 0.6);
        ctx.stroke();
      }
      hexPath(ctx, x, y, 22, -time * 0.5);
      ctx.stroke();
      // Bolhas de nanitos subindo dentro do campo.
      const random = rng(seedFrom(x, y));
      for (let i = 0; i < 14; i += 1) {
        const angle = random() * TAU; const reach = Math.sqrt(random()) * radius * 0.9;
        const rise = ((time * (0.4 + random() * 0.5) + random()) % 1);
        ctx.fillStyle = rgba(AEGIS.light, 0.6 * life * (1 - rise));
        ctx.fillRect(x + Math.cos(angle) * reach - 1, y + Math.sin(angle) * reach - rise * 26 - 1, 2.5, 2.5);
      }
    });
  }

  // "+" verde subindo em quem foi curado.
  #renderHeal(ctx, effect, progress) {
    const fade = 1 - progress;
    const y = effect.y - easeOut(progress) * 22;
    additive(ctx, () => {
      glow(ctx, effect.x, y, 14, AEGIS.rgb, 0.6 * fade);
      ctx.fillStyle = rgba(AEGIS.light, fade);
      ctx.fillRect(effect.x - 1.5, y - 6, 3, 12);
      ctx.fillRect(effect.x - 6, y - 1.5, 12, 3);
    });
  }

  // Salto de Socorro: rastro de luz e o elo com o aliado protegido.
  #renderAidTrail(ctx, effect, progress) {
    const fade = 1 - progress;
    additive(ctx, () => beam(ctx, effect.x1, effect.y1 - 12, effect.x2, effect.y2 - 12, 10 * fade + 2, AEGIS.rgb, fade));
  }

  #renderAidLink(ctx, effect, progress, time) {
    const fade = 1 - progress;
    additive(ctx, () => {
      bolt(ctx, effect.x1, effect.y1 - 14, effect.x2, effect.y2 - 14, Math.floor(time * 20), AEGIS.rgb, fade, 2, 10);
      ring(ctx, effect.x2, effect.y2 - 10, 22 + progress * 10, 2.4, AEGIS.rgb, fade);
    });
  }

  // Pulso Restaurador: anel que abre com cruzes de cura na borda.
  #renderRestore(ctx, effect, progress) {
    const fade = 1 - progress;
    const radius = effect.radius * easeOut(progress);
    additive(ctx, () => {
      glow(ctx, effect.x, effect.y, effect.radius * 0.7, AEGIS.rgb, 0.35 * fade);
      ring(ctx, effect.x, effect.y, radius, 6 * fade + 1, AEGIS.rgb, fade);
      ctx.fillStyle = rgba(AEGIS.light, 0.9 * fade);
      for (let i = 0; i < 10; i += 1) {
        const angle = (i / 10) * TAU + progress;
        const px = effect.x + Math.cos(angle) * radius; const py = effect.y + Math.sin(angle) * radius;
        ctx.fillRect(px - 1, py - 4, 2, 8);
        ctx.fillRect(px - 4, py - 1, 8, 2);
      }
    });
  }

  // Injeção Adrenal: setas subindo em quem recebeu a injeção.
  #renderAdrenal(ctx, effect, progress) {
    const fade = 1 - progress;
    additive(ctx, () => {
      ring(ctx, effect.x, effect.y, effect.radius * easeOut(Math.min(1, progress * 1.5)), 2, "255,214,110", 0.6 * fade);
      for (const point of effect.points ?? []) {
        for (let i = 0; i < 3; i += 1) {
          const y = point.y - 20 - progress * 40 - i * 9;
          ctx.strokeStyle = rgba("255,224,130", fade * (1 - i * 0.25));
          ctx.lineWidth = 2.5;
          ctx.beginPath(); ctx.moveTo(point.x - 7, y + 5); ctx.lineTo(point.x, y); ctx.lineTo(point.x + 7, y + 5); ctx.stroke();
        }
        glow(ctx, point.x, point.y - 18, 26, "255,214,110", 0.5 * fade);
      }
    });
  }

  // Protocolo Fênix: explosão de luz e pilares onde os aliados voltaram.
  #renderPhoenix(ctx, effect, progress) {
    const fade = 1 - progress;
    const radius = effect.radius * easeOut(Math.min(1, progress * 1.4));
    additive(ctx, () => {
      glow(ctx, effect.x, effect.y, effect.radius, "255,236,150", 0.55 * fade * fade);
      ring(ctx, effect.x, effect.y, radius, 10 * fade + 1, AEGIS.rgb, fade);
      ring(ctx, effect.x, effect.y, radius * 0.7, 5 * fade + 1, "255,226,120", 0.8 * fade);
      sparks(ctx, effect.x, effect.y, seedFrom(effect.x, effect.y, 7), 36, progress, effect.radius, "255,240,190", 3);
      for (const point of effect.revived ?? []) {
        const gradient = ctx.createLinearGradient(point.x, point.y - 160, point.x, point.y + 10);
        gradient.addColorStop(0, rgba("255,236,150", 0));
        gradient.addColorStop(1, rgba("255,236,150", 0.7 * fade));
        ctx.fillStyle = gradient;
        ctx.fillRect(point.x - 16, point.y - 160, 32, 170);
        ring(ctx, point.x, point.y, 30 + progress * 30, 3, "255,226,120", fade);
      }
    });
  }

  // ---------- Vanguarda (âmbar) ----------

  #renderRam(ctx, effect, progress) {
    const rgb = "255,177,77";
    const { start, end } = effect;
    if (!start || !end) return;
    const fade = 1 - easeIn(progress);
    const angle = Math.atan2(end.y - start.y, end.x - start.x);
    const length = Math.hypot(end.x - start.x, end.y - start.y);
    additive(ctx, () => {
      // Rastro do aríete: faixa larga que afina na origem.
      ctx.save();
      ctx.translate(start.x, start.y);
      ctx.rotate(angle);
      const gradient = ctx.createLinearGradient(0, 0, length, 0);
      gradient.addColorStop(0, rgba(rgb, 0));
      gradient.addColorStop(1, rgba(rgb, 0.55 * fade));
      ctx.fillStyle = gradient;
      ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(length, -22); ctx.lineTo(length, 22); ctx.lineTo(0, 4); ctx.closePath(); ctx.fill();
      // Divisas ">>" ao longo do caminho.
      ctx.lineWidth = 3;
      ctx.lineJoin = "miter";
      for (let d = 24; d < length; d += 30) {
        const a = fade * (d / length);
        ctx.strokeStyle = rgba("255,230,190", a);
        ctx.beginPath(); ctx.moveTo(d - 8, -10); ctx.lineTo(d, 0); ctx.lineTo(d - 8, 10); ctx.stroke();
      }
      ctx.restore();
      glow(ctx, end.x, end.y, 46, rgb, 0.7 * fade);
      ring(ctx, end.x, end.y, 18 + easeOut(progress) * 40, 4 * fade + 1, rgb, fade);
      sparks(ctx, end.x, end.y, seedFrom(end.x, end.y), 14, progress, 70, "255,210,150", 2.5);
    });
  }

  #renderWall(ctx, item, life, time) {
    const rgb = "255,177,77";
    const half = item.width / 2;
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.angle);
    // Base física e postes emissores nas pontas.
    ctx.fillStyle = `rgba(30, 22, 12, ${0.55 * life})`;
    ctx.fillRect(-half, 4, item.width, 6);
    additive(ctx, () => {
      // Barreira: duas fileiras de células hexagonais que tremulam.
      const gradient = ctx.createLinearGradient(0, -34, 0, 6);
      gradient.addColorStop(0, rgba(rgb, 0));
      gradient.addColorStop(1, rgba(rgb, 0.28 * life));
      ctx.fillStyle = gradient;
      ctx.fillRect(-half, -34, item.width, 40);
      for (let row = 0; row < 2; row += 1) {
        for (let x = -half + 11 + row * 9, i = 0; x <= half - 8; x += 18, i += 1) {
          const flicker = 0.6 + Math.sin(time * 6 + i * 1.7 + row) * 0.3;
          hexPath(ctx, x, -6 - row * 15, 10, Math.PI / 6);
          ctx.fillStyle = rgba(rgb, 0.22 * life * flicker);
          ctx.fill();
          ctx.lineWidth = 1.8;
          ctx.strokeStyle = rgba("255,214,150", 0.9 * life * flicker);
          ctx.stroke();
        }
      }
      const scan = ((time * 0.8) % 1) * item.width - half;
      glow(ctx, scan, -12, 24, "255,230,190", 0.6 * life);
      ctx.lineWidth = 3;
      ctx.strokeStyle = rgba(rgb, life);
      ctx.beginPath(); ctx.moveTo(-half, 4); ctx.lineTo(half, 4); ctx.stroke();
    });
    for (const x of [-half, half]) {
      ctx.fillStyle = "#3a2a16";
      ctx.fillRect(x - 6, -30, 12, 40);
      ctx.fillStyle = "#5a4224";
      ctx.fillRect(x - 6, -30, 12, 4);
      ctx.fillStyle = rgba(rgb, life);
      ctx.fillRect(x - 3, -24, 6, 6);
      ctx.fillRect(x - 3, -10, 6, 6);
    }
    ctx.restore();
  }

  #renderGravity(ctx, effect, progress, time, owner) {
    const rgb = "255,177,77";
    const x = owner?.x ?? effect.x; const y = owner?.y ?? effect.y;
    const fade = Math.min(1, (1 - progress) * 4, progress * 8 + 0.2);
    additive(ctx, () => {
      ring(ctx, x, y, effect.radius * (1 - progress * 0.25), 2, rgb, 0.45 * fade);
      // Braços em espiral girando para o centro.
      for (let arm = 0; arm < 5; arm += 1) {
        ctx.beginPath();
        for (let r = effect.radius; r > 10; r -= 6) {
          const angle = arm * (TAU / 5) + time * 3.2 + r * 0.025;
          const px = x + Math.cos(angle) * r; const py = y + Math.sin(angle) * r * 0.85;
          if (r === effect.radius) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = rgba(rgb, 0.5 * fade);
        ctx.stroke();
      }
      glow(ctx, x, y, 60, rgb, 0.35 * fade);
    });
    ctx.fillStyle = `rgba(10, 6, 2, ${0.45 * fade})`;
    ctx.beginPath(); ctx.arc(x, y, 14 + Math.sin(time * 10) * 2, 0, TAU); ctx.fill();
  }

  #renderAnchor(ctx, effect, progress, time) {
    const rgb = "255,177,77";
    const fade = Math.min(1, (1 - progress) * 6);
    const { x, y } = effect;
    // Placa de ancoragem no chão.
    ctx.save();
    ctx.translate(x, y + 14);
    ctx.scale(1, 0.5);
    ctx.fillStyle = `rgba(40, 26, 10, ${0.45 * fade})`;
    hexPath(ctx, 0, 0, 40, time * 0.4);
    ctx.fill();
    additive(ctx, () => {
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = rgba(rgb, 0.85 * fade);
      hexPath(ctx, 0, 0, 40, time * 0.4); ctx.stroke();
      brackets(ctx, 0, 0, 50, -time * 1.4, rgb, 0.8 * fade, 3);
    });
    ctx.restore();
    // Cúpula de proteção.
    additive(ctx, () => {
      ctx.lineWidth = 2;
      ctx.strokeStyle = rgba(rgb, (0.35 + Math.sin(time * 5) * 0.12) * fade);
      ctx.beginPath(); ctx.arc(x, y, 38, Math.PI, 0); ctx.stroke();
      glow(ctx, x, y - 6, 44, rgb, 0.16 * fade);
    });
  }

  #renderReservoir(ctx, effect, progress, time, owner) {
    const rgb = "255,177,77";
    const x = owner?.x ?? effect.x; const y = owner?.y ?? effect.y;
    const fill = clamp(this.#reservoirDamage / 100, 0, 1);
    const fade = Math.min(1, (1 - progress) * 6);
    additive(ctx, () => {
      // Anel segmentado que enche conforme o dano armazenado.
      const segments = 16;
      for (let i = 0; i < segments; i += 1) {
        const a0 = -Math.PI / 2 + (i / segments) * TAU + 0.04;
        const a1 = a0 + TAU / segments - 0.08;
        const lit = i / segments < fill;
        ctx.lineWidth = lit ? 5 : 3;
        ctx.strokeStyle = rgba(lit ? "255,214,140" : rgb, (lit ? 0.95 : 0.28) * fade);
        ctx.beginPath(); ctx.arc(x, y, 40, a0, a1); ctx.stroke();
      }
      glow(ctx, x, y, 30 + fill * 40, rgb, (0.15 + fill * 0.35) * fade);
      // Energia sendo absorvida.
      const random = rng(777);
      for (let i = 0; i < 10; i += 1) {
        const angle = random() * TAU + time;
        const phase = (time * 1.4 + random()) % 1;
        const distance = 70 * (1 - phase) + 12;
        glow(ctx, x + Math.cos(angle) * distance, y + Math.sin(angle) * distance, 5, rgb, phase * fade);
      }
    });
  }

  // Explosão em anel (âmbar por padrão; effect.rgb troca a cor).
  #renderBlast(ctx, effect, progress) {
    const rgb = effect.rgb ?? "255,177,77";
    const light = effect.light ?? "255,220,160";
    const fade = 1 - progress;
    const radius = effect.radius * easeOut(progress);
    additive(ctx, () => {
      glow(ctx, effect.x, effect.y, effect.radius * 0.8, light, fade * fade);
      ring(ctx, effect.x, effect.y, radius, 9 * fade + 1, rgb, fade);
      ring(ctx, effect.x, effect.y, radius * 0.62, 4 * fade + 1, effect.rgb ?? "255,120,60", 0.8 * fade);
      sparks(ctx, effect.x, effect.y, seedFrom(effect.x, effect.y, effect.radius), 28, progress, effect.radius, light, 3);
    });
  }

  #renderRepulsion(ctx, effect, progress) {
    const rgb = "255,177,77";
    const fade = 1 - progress;
    additive(ctx, () => {
      ctx.lineWidth = 3 * fade + 1;
      ctx.strokeStyle = rgba(rgb, fade);
      hexPath(ctx, effect.x, effect.y, effect.radius * easeOut(progress), progress * 0.8);
      ctx.stroke();
      glow(ctx, effect.x, effect.y, 40, rgb, 0.5 * fade);
    });
  }

  // ---------- Espectro (violeta) ----------

  #renderBlink(ctx, effect, progress, rgb) {
    const fade = 1 - progress;
    additive(ctx, () => {
      // Pilar de luz e anel no ponto de chegada.
      const gradient = ctx.createLinearGradient(effect.x, effect.y - 90, effect.x, effect.y + 10);
      gradient.addColorStop(0, rgba(rgb, 0));
      gradient.addColorStop(1, rgba(rgb, 0.55 * fade));
      ctx.fillStyle = gradient;
      const width = 26 * (1 - progress * 0.7);
      ctx.fillRect(effect.x - width / 2, effect.y - 90, width, 100);
      ctx.save();
      ctx.translate(effect.x, effect.y + 8);
      ctx.scale(1, 0.45);
      ring(ctx, 0, 0, 12 + easeOut(progress) * 46, 3 * fade + 1, rgb, fade);
      ctx.restore();
      sparks(ctx, effect.x, effect.y - 10, seedFrom(effect.x, effect.y), 12, progress, 48, rgb, 2);
    });
  }

  #renderDecoy(ctx, item, life, time) {
    const rgb = "167,139,250";
    const flicker = Math.sin(time * 40 + item.x) > 0.85 ? 0.4 : 1;
    const alpha = 0.85 * life * flicker;
    const { x, y } = item;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1.5, 1.5);
    // Holograma do operador: blocos simples com linhas de varredura.
    ctx.fillStyle = rgba(rgb, alpha * 0.55);
    ctx.fillRect(-6, -32, 12, 10);
    ctx.fillRect(-10, -21, 20, 16);
    ctx.fillRect(-9, -5, 7, 14);
    ctx.fillRect(2, -5, 7, 14);
    ctx.fillStyle = rgba("230,220,255", alpha * 0.7);
    for (let line = -32; line < 10; line += 3) ctx.fillRect(-11, line + ((time * 30) % 3), 22, 1);
    ctx.restore();
    additive(ctx, () => {
      ctx.save();
      ctx.translate(x, y + 12);
      ctx.scale(1, 0.4);
      ring(ctx, 0, 0, 24, 2.4, rgb, 0.9 * life);
      ctx.restore();
      glow(ctx, x, y - 18, 46, rgb, 0.4 * life);
    });
  }

  #renderMark(ctx, effect, progress, time) {
    const rgb = "167,139,250";
    const target = effect.target;
    if (!target || target.dead) return;
    const radius = (target.radius ?? 20) + 14;
    const fade = Math.min(1, (1 - progress) * 8);
    additive(ctx, () => {
      glow(ctx, target.x, target.y, radius + 20, rgb, 0.3 * fade);
      brackets(ctx, target.x, target.y, radius, time * 1.6, "230,220,255", fade, 4);
      brackets(ctx, target.x, target.y, radius, time * 1.6, rgb, 0.8 * fade, 7);
      brackets(ctx, target.x, target.y, radius + 11, -time * 0.9 + 0.4, rgb, 0.7 * fade, 2);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = rgba(rgb, 0.8 * fade);
      const pulse = 5 + Math.sin(time * 6) * 1.5;
      ctx.beginPath();
      ctx.moveTo(target.x, target.y - pulse - 4); ctx.lineTo(target.x + pulse, target.y - 4);
      ctx.lineTo(target.x, target.y + pulse - 4); ctx.lineTo(target.x - pulse, target.y - 4); ctx.closePath();
      ctx.stroke();
      glow(ctx, target.x, target.y, radius, rgb, 0.18 * fade);
    });
  }

  #renderFocus(ctx, effect, progress, time, owner) {
    const rgb = "167,139,250";
    const x = owner?.x ?? effect.x; const y = owner?.y ?? effect.y;
    const fade = Math.min(1, (1 - progress) * 5, progress * 10);
    additive(ctx, () => {
      // Luneta: anel com marcações girando devagar.
      ring(ctx, x, y, 44, 1.5, rgb, 0.6 * fade);
      ctx.lineWidth = 2;
      ctx.strokeStyle = rgba(rgb, 0.85 * fade);
      for (let i = 0; i < 12; i += 1) {
        const angle = time * 0.5 + (i / 12) * TAU;
        const inner = i % 3 === 0 ? 34 : 39;
        ctx.beginPath();
        ctx.moveTo(x + Math.cos(angle) * inner, y + Math.sin(angle) * inner);
        ctx.lineTo(x + Math.cos(angle) * 44, y + Math.sin(angle) * 44);
        ctx.stroke();
      }
      glow(ctx, x, y, 50, rgb, 0.14 * fade);
    });
  }

  #renderBeacon(ctx, beacon, time) {
    const rgb = "167,139,250";
    const life = Math.min(1, (beacon.duration - beacon.age) / 0.6, beacon.age / 0.2 + 0.2);
    const { x, y } = beacon;
    additive(ctx, () => {
      ring(ctx, x, y, 150, 1.5, rgb, 0.5 * life);
      // Varredura de radar.
      const sweep = time * 2.4;
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, 150);
      gradient.addColorStop(0, rgba(rgb, 0.3 * life));
      gradient.addColorStop(1, rgba(rgb, 0.04 * life));
      ctx.fillStyle = gradient;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, 150, sweep - 0.7, sweep); ctx.closePath(); ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = rgba("230,220,255", 0.7 * life);
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(sweep) * 150, y + Math.sin(sweep) * 150); ctx.stroke();
      const pulse = (time * 0.8) % 1;
      ring(ctx, x, y, 150 * pulse, 1.2, rgb, 0.5 * (1 - pulse) * life);
      glow(ctx, x, y - 14, 22, rgb, 0.8 * life);
    });
    ctx.fillStyle = "#2a2240";
    ctx.fillRect(x - 2, y - 14, 4, 14);
    ctx.fillStyle = "#e6dcff";
    ctx.beginPath(); ctx.arc(x, y - 16, 4, 0, TAU); ctx.fill();
  }

  #renderRewind(ctx, effect, progress, time) {
    const rgb = "167,139,250";
    const path = effect.path;
    if (!Array.isArray(path) || path.length < 2) return;
    const fade = 1 - progress;
    additive(ctx, () => {
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      for (const [width, alpha] of [[16, 0.15], [6, 0.5], [2, 0.9]]) {
        ctx.lineWidth = width;
        ctx.strokeStyle = rgba(width === 2 ? "235,228,255" : rgb, alpha * fade);
        ctx.beginPath();
        path.forEach((point, index) => (index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y)));
        ctx.stroke();
      }
      // Marcas de relógio e partículas voltando pelo caminho.
      for (let i = 0; i < path.length; i += 6) ring(ctx, path[i].x, path[i].y, 7, 1.2, rgb, 0.6 * fade);
      for (let k = 0; k < 8; k += 1) {
        const t = 1 - (((time * 1.8) + k / 8) % 1);
        const index = Math.min(path.length - 1, Math.floor(t * (path.length - 1)));
        glow(ctx, path[index].x, path[index].y, 10, rgb, 0.9 * fade);
      }
    });
  }

  // ---------- Arquiteto (verde-água) ----------

  #renderTurret(ctx, item, life, time) {
    const rgb = "101,234,216";
    const { x, y } = item;
    const networked = this.#timers.network > 0;
    additive(ctx, () => {
      ctx.setLineDash([6, 10]);
      ctx.lineDashOffset = -time * 12;
      ring(ctx, x, y, 220, 1, rgb, 0.18 * life);
      ctx.setLineDash([]);
      glow(ctx, x, y, networked ? 56 : 38, rgb, (networked ? 0.5 : 0.3) * life);
    });
    ctx.save();
    ctx.globalAlpha = life;
    ctx.translate(x, y);
    ctx.scale(1.45, 1.45);
    ctx.translate(-x, -y);
    // Base octogonal, cabeça giratória e cano.
    ctx.fillStyle = "rgba(0,0,0,0.3)";
    ctx.beginPath(); ctx.ellipse(x + 3, y + 10, 16, 6, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = "#17303a";
    ctx.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const angle = Math.PI / 8 + (i / 8) * TAU;
      const px = x + Math.cos(angle) * 15; const py = y + Math.sin(angle) * 12;
      if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
    }
    ctx.closePath(); ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = rgba(rgb, 0.9); ctx.stroke();
    const aim = time * 1.3 + item.x * 0.01;
    ctx.translate(x, y - 3);
    ctx.rotate(aim);
    ctx.fillStyle = "#0d1d24";
    ctx.fillRect(2, -2.5, 16, 5);
    ctx.fillStyle = rgba(rgb, 1);
    ctx.fillRect(14, -1.5, 4, 3);
    ctx.fillStyle = "#24505c";
    ctx.beginPath(); ctx.arc(0, 0, 7, 0, TAU); ctx.fill();
    ctx.fillStyle = "#e6fffb";
    ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, TAU); ctx.fill();
    ctx.restore();
  }

  #renderTurretShot(ctx, effect, progress) {
    const rgb = "101,234,216";
    const fade = 1 - progress;
    additive(ctx, () => {
      beam(ctx, effect.x, effect.y - 3, effect.targetX, effect.targetY, 2.2, rgb, fade);
      glow(ctx, effect.x, effect.y - 3, 16, rgb, fade);
      glow(ctx, effect.targetX, effect.targetY, 14, rgb, fade);
    });
  }

  #renderEmp(ctx, effect, progress, time) {
    const rgb = "101,234,216";
    const fade = 1 - progress;
    const radius = effect.radius * easeOut(Math.min(1, progress * 1.6));
    additive(ctx, () => {
      const gradient = ctx.createRadialGradient(effect.x, effect.y, 0, effect.x, effect.y, radius);
      gradient.addColorStop(0, rgba(rgb, 0.05 * fade));
      gradient.addColorStop(0.85, rgba(rgb, 0.22 * fade));
      gradient.addColorStop(1, rgba(rgb, 0));
      ctx.fillStyle = gradient;
      ctx.beginPath(); ctx.arc(effect.x, effect.y, radius, 0, TAU); ctx.fill();
      ring(ctx, effect.x, effect.y, radius, 3 * fade + 1, rgb, fade);
      // Raios elétricos do centro até a borda, mudando a cada instante.
      const flicker = Math.floor(time * 18);
      const random = rng(seedFrom(effect.x, effect.y) + flicker);
      for (let i = 0; i < 9; i += 1) {
        const angle = random() * TAU;
        const reach = radius * (0.6 + random() * 0.4);
        bolt(ctx, effect.x, effect.y, effect.x + Math.cos(angle) * reach, effect.y + Math.sin(angle) * reach,
          flicker * 13 + i, rgb, 0.8 * fade, 1.8, 12);
      }
      glow(ctx, effect.x, effect.y, 40, "230,255,250", fade);
    });
  }

  #renderNetwork(ctx, effect, progress, time) {
    const rgb = "101,234,216";
    const flicker = Math.floor(time * 20);
    additive(ctx, () => {
      for (const [index, segment] of (effect.segments ?? []).entries()) {
        bolt(ctx, segment.x1, segment.y1 - 3, segment.x2, segment.y2 - 3, flicker * 17 + index, rgb, 0.9, 2.2, 14);
        bolt(ctx, segment.x1, segment.y1 - 3, segment.x2, segment.y2 - 3, flicker * 29 + index, rgb, 0.4, 1.2, 22);
      }
    });
    void progress;
  }

  #renderHack(ctx, effect, progress, time) {
    const rgb = "101,234,216";
    const fade = 1 - easeIn(progress);
    const { x, y } = effect;
    additive(ctx, () => {
      // Quadrados concêntricos girando e "pixels" subindo: invasão digital.
      for (let i = 0; i < 3; i += 1) {
        const size = 16 + i * 12 + easeOut(progress) * 14;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.PI / 4 + time * (i % 2 ? -1.5 : 1.5));
        ctx.lineWidth = 2;
        ctx.strokeStyle = rgba(rgb, (0.9 - i * 0.25) * fade);
        ctx.strokeRect(-size / 2, -size / 2, size, size);
        ctx.restore();
      }
      const random = rng(seedFrom(x, y));
      for (let i = 0; i < 16; i += 1) {
        const px = x + (random() - 0.5) * 70;
        const rise = ((progress * 1.6 + random()) % 1) * 60;
        ctx.fillStyle = rgba(random() < 0.5 ? rgb : "230,255,250", fade * (1 - rise / 60));
        ctx.fillRect(Math.round(px), Math.round(y - rise), 3 + Math.floor(random() * 3), 3);
      }
      glow(ctx, x, y, 34, rgb, 0.5 * fade);
    });
  }

  #renderScrap(ctx, effect, progress) {
    const random = rng(seedFrom(effect.x, effect.y));
    const fade = 1 - progress;
    for (let i = 0; i < 8; i += 1) {
      const angle = random() * TAU;
      const distance = 30 * easeOut(progress) * (0.5 + random());
      const px = effect.x + Math.cos(angle) * distance;
      const py = effect.y + Math.sin(angle) * distance - 18 * Math.sin(progress * Math.PI) + progress * progress * 20;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(progress * 8 * (random() - 0.5));
      ctx.fillStyle = `rgba(150, 170, 180, ${fade})`;
      ctx.fillRect(-2.5, -2.5, 5, 5);
      ctx.fillStyle = `rgba(101, 234, 216, ${fade})`;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
    }
  }

  // Multijogador: estado visual e da HUD enviado ao convidado.
  get netState() {
    return toWire({
      cooldowns: this.#cooldowns, timers: this.#timers, reservoirDamage: this.#reservoirDamage,
      reservoirActive: this.#reservoirActive, spectreCharges: this.#spectreCharges,
      spectreRechargeTimer: this.#spectreRechargeTimer, beacon: this.#beacon,
      structures: this.#structures.map(({ trappedIds, ...item }) => item),
      effects: this.#effects,
      sk: [this.shake.seq, this.shake.strength, this.shake.duration],
      dm: this.damageMultiplier,
      ad: this.attackDamage,
      kit: this.#kit.netState,
    });
  }

  applyNetState(state) {
    if (!state) return;
    this.#cooldowns = { ...READY, ...(state.cooldowns ?? {}) };
    this.#timers = { ...this.#timers, ...(state.timers ?? {}) };
    this.#reservoirDamage = Number(state.reservoirDamage) || 0;
    this.#reservoirActive = state.reservoirActive === true;
    this.#spectreCharges = Number(state.spectreCharges) || 0;
    this.#spectreRechargeTimer = Number(state.spectreRechargeTimer) || 0;
    this.#beacon = state.beacon ?? null;
    this.#structures = Array.isArray(state.structures) ? state.structures : [];
    this.#effects = Array.isArray(state.effects) ? state.effects : [];
    if (Number.isFinite(state.dm)) this.damageMultiplier = state.dm;
    if (Number.isFinite(state.ad)) this.attackDamage = state.ad;
    this.#kit.applyNetState(state.kit);
    if (Array.isArray(state.sk)) this.shake = { seq: Number(state.sk[0]) || 0, strength: Number(state.sk[1]) || 0, duration: Number(state.sk[2]) || 0 };
  }

  advanceNet(deltaTime) {
    this.#effects = this.#effects.filter((effect) => (effect.age += deltaTime) < effect.duration);
    this.#kit.advanceNet(deltaTime);
  }

  cancelCharge() {}
  reset() {
    this.#cooldowns = { ...READY };
    this.#kit.reset();
    this.#effects = []; this.#structures = []; this.#history = [];
    this.#historyTimer = 0; this.#markedEnemy = null; this.#markedTimer = 0;
    this.#beacon = null; this.#reservoirDamage = 0; this.#reservoirActive = false;
    this.#gravityDetonationPending = false; this.#spectreCharges = 2; this.#spectreRechargeTimer = 0; this.#lastWave = 0;
    this.#timers = { focus: 0, gravity: 0, anchor: 0, reservoir: 0, network: 0, rewindInvulnerability: 0, stasis: 0, adrenal: 0 };
    this.#lastEnemyDefeated = new WeakSet();
    this.#idle = 0; this.#lastHealth = null; this.#healPopup = 0;
  }
}