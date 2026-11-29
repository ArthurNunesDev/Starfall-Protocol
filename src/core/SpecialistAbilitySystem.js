import { toWire } from "../net/wire.js";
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

const SHIELD_PER_WAVE = Object.freeze({ "operator-02": 40, "operator-03": 15, "operator-04": 25 });

const COOLDOWNS = Object.freeze({
  "operator-02": { q: 7, z: 10, x: 18, c: 16, v: 60 },
  "operator-03": { q: 6, z: 9, x: 18, c: 14, v: 75 },
  "operator-04": { q: 8, z: 12, x: 20, c: 6, v: 65 },
});

export class SpecialistAbilitySystem {
  #operatorId;
  #onEnemyDefeated;
  #cooldowns;
  #effects = [];
  #structures = [];
  #history = [];
  #historyTimer = 0;
  #timers = { focus: 0, gravity: 0, anchor: 0, reservoir: 0, network: 0, rewindInvulnerability: 0 };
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

  constructor(operatorId, { onEnemyDefeated = null } = {}) {
    if (!COOLDOWNS[operatorId]) throw new TypeError("Operador especialista inválido.");
    this.#operatorId = operatorId;
    this.#onEnemyDefeated = onEnemyDefeated;
    this.#cooldowns = { ...COOLDOWNS[operatorId] };
  }

  update(input, player, enemyManager, deltaTime, world, mouseWorldPosition = null) {
    const dt = clamp(deltaTime, 0, 0.1);
    const wave = enemyManager?.wave ?? 1;
    for (const key of Object.keys(this.#cooldowns)) this.#cooldowns[key] = Math.max(0, this.#cooldowns[key] - dt);
    for (const key of Object.keys(this.#timers)) this.#timers[key] = Math.max(0, this.#timers[key] - dt);
    if (this.#operatorId === "operator-03" && this.#spectreCharges < 2) {
      this.#spectreRechargeTimer += dt;
      while (this.#spectreRechargeTimer >= 6 && this.#spectreCharges < 2) { this.#spectreRechargeTimer -= 6; this.#spectreCharges += 1; }
    }
    this.#markedTimer = Math.max(0, this.#markedTimer - dt);
    if (this.#markedTimer <= 0) this.#markedEnemy = null;
    this.#effects = this.#effects.filter((effect) => (effect.age += dt) < effect.duration);
    this.#structures = this.#structures.filter((item) => (item.age += dt) < item.duration);

    if (wave !== this.#lastWave) {
      const waves = this.#lastWave === 0 ? wave : Math.max(0, wave - this.#lastWave);
      this.#lastWave = wave;
      if (waves > 0) player.addShield(SHIELD_PER_WAVE[this.#operatorId] * waves);
    }

    this.#applyOperatorState(player, enemyManager, dt);
    if (this.#operatorId === "operator-03") this.#recordPosition(player, dt);

    if (input.consumePressed("KeyQ") && this.#cooldowns.q <= 0 && (this.#operatorId !== "operator-03" || this.#spectreCharges > 0)) this.#activateQ(player, enemyManager, world, mouseWorldPosition);
    if (input.consumePressed("KeyZ") && this.#cooldowns.z <= 0) this.#activateZ(player, enemyManager, mouseWorldPosition);
    if (input.consumePressed("KeyX") && this.#cooldowns.x <= 0) this.#activateX(player, enemyManager);
    if (input.consumePressed("KeyC") && this.#cooldowns.c <= 0) this.#activateC(player, enemyManager);
    if (input.consumePressed("KeyV")
      && (this.#cooldowns.v <= 0 || (this.#operatorId === "operator-02" && this.#reservoirActive))
      && (this.#operatorId !== "operator-03" || this.#history.length >= 51)) {
      this.#activateUltimate(player, enemyManager, world, mouseWorldPosition);
    }

    if (this.#operatorId === "operator-02") this.#updateVanguard(player, enemyManager, dt);
    if (this.#operatorId === "operator-03") this.#updateSpectre(player, enemyManager, dt);
    if (this.#operatorId === "operator-04") this.#updateArchitect(player, enemyManager, dt);
  }

  #applyOperatorState(player, enemyManager, dt) {
    player.setMovementModifier?.(this.#operatorId === "operator-03" && this.#timers.focus > 0 ? 0.5 : 1);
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
          this.#damage(enemy, 4, enemyManager);
          player.addShield(10);
          hits += 1;
        }
      }
      this.#effects.push({ type: "ram", start, end, age: 0, duration: 0.45, color: "#ffb14d" });
    } else if (this.#operatorId === "operator-03") {
      const start = { x: player.x, y: player.y };
      const travel = Math.min(220, length);
      player.x = clamp(player.x + dx / length * travel, player.radius, world.width - player.radius);
      player.y = clamp(player.y + dy / length * travel, player.radius, world.height - player.radius);
      this.#structures.push({ type: "decoy", x: start.x, y: start.y, age: 0, duration: 3 });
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
    }
    this.#cooldowns.q = this.#operatorId === "operator-03" ? 0 : COOLDOWNS[this.#operatorId].q;
  }

  #activateZ(player, enemyManager, mouse) {
    const targets = enemyManager?.targets ?? [];
    if (this.#operatorId === "operator-02") {
      const angle = player.facingAngle;
      const center = { x: player.x + Math.cos(angle) * 82, y: player.y + Math.sin(angle) * 82 };
      const wall = { type: "wall", x: center.x, y: center.y, angle: angle + Math.PI / 2, width: 150, age: 0, duration: 5, trappedIds: new Set() };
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
          this.#damage(enemy, 2, enemyManager);
        }
      }
    }
    this.#cooldowns.z = COOLDOWNS[this.#operatorId].z;
  }

  #activateX(player, enemyManager) {
    if (this.#operatorId === "operator-02") {
      this.#timers.gravity = 1.5;
      this.#gravityDetonationPending = true;
      this.#effects.push({ type: "gravity", x: player.x, y: player.y, radius: 220, age: 0, duration: 1.5, color: "#ffb14d" });
    } else if (this.#operatorId === "operator-03") {
      this.#timers.focus = 5;
      player.setMovementModifier?.(0.5);
      this.#effects.push({ type: "focus", x: player.x, y: player.y, age: 0, duration: 5, color: "#9a83ff" });
    } else {
      this.#timers.network = 8;
      this.#effects.push({ type: "network", age: 0, duration: 8, color: "#65ead8" });
    }
    this.#cooldowns.x = COOLDOWNS[this.#operatorId].x;
    void enemyManager;
  }

  #activateC(player, enemyManager) {
    if (this.#operatorId === "operator-02") {
      this.#timers.anchor = 6;
      player.setMovementLocked?.(true);
      player.setDamageReduction?.(0.5);
      player.setReflectProjectiles?.(true);
      this.#effects.push({ type: "anchor", x: player.x, y: player.y, age: 0, duration: 6, color: "#ffb14d" });
    } else if (this.#operatorId === "operator-03") {
      this.#beacon = { x: player.x, y: player.y, age: 0, duration: 10 };
      this.#effects.push({ type: "beacon", x: player.x, y: player.y, age: 0, duration: 10, color: "#9a83ff" });
    } else {
      const active = this.#structures.filter((item) => item.type === "turret");
      if (active.length < 2) this.#structures.push({ type: "turret", x: player.x, y: player.y, age: 0, duration: 15, shotTimer: 0, color: "#65ead8" });
      else return;
    }
    this.#cooldowns.c = COOLDOWNS[this.#operatorId].c;
    void enemyManager;
  }

  #activateUltimate(player, enemyManager, world, mouse) {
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
      if (target?.type === "boss") target.applyStun?.(3);
      else if (target) {
        target.convertToAlly?.(12);
        target.isAlly = true;
        target.allyTimer = 12;
      }
      this.#effects.push({ type: "hack", x: target?.x ?? player.x, y: target?.y ?? player.y, age: 0, duration: 1.2, color: "#65ead8" });
    }
    this.#cooldowns.v = COOLDOWNS[this.#operatorId].v;
    this.#ultimateUsed = true;
  }

  #releaseReservoir(player, enemyManager) {
    const stored = this.#reservoirDamage;
    const radius = clamp(140 + stored * 1.8, 140, 320);
    this.#effects.push({ type: "reservoir-blast", x: player.x, y: player.y, radius, age: 0, duration: 0.6, color: "#ffb14d" });
    for (const enemy of enemyManager?.targets ?? []) {
      if (distance(enemy, player) <= radius + enemy.radius && sees(enemyManager, player, enemy)) this.#damage(enemy, stored, enemyManager);
    }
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
      if (hit) this.#damage(enemy, 4, enemyManager);
    }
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
        if (distance(enemy, player) < 220 && sees(enemyManager, player, enemy)) this.#damage(enemy, 3, enemyManager);
      }
      this.#gravityDetonationPending = false;
    }
    if (this.#timers.reservoir <= 0 && this.#reservoirActive) this.#releaseReservoir(player, enemyManager);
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
        if (distance(enemy, this.#beacon) <= 150 && sees(enemyManager, this.#beacon, enemy)) enemy.applyDamageTakenMultiplier?.(1.5, 0.2, "signal-beacon");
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
        this.#damage(target, 1, enemyManager);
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
          if (segmentDistance(enemy, a, b) < enemy.radius + 8) this.#damage(enemy, dt * 5, enemyManager);
        }
      }
      if (segments.length) this.#effects.push({ type: "network-arc", segments, age: 0, duration: 0.12, color: "#65ead8" });
    }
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

  #damage(enemy, amount, enemyManager) {
    if (!enemy || enemy.dead || enemy.removed || enemy.isAlly || !(amount > 0)) return false;
    const alive = !enemy.dead;
    enemy.takeDamage(amount);
    if (alive && enemy.dead) this.onEnemyDefeated(enemy, enemyManager);
    return true;
  }

  onEnemyDefeated(enemy, enemyManager) {
    if (!enemy || this.#lastEnemyDefeated.has(enemy)) return;
    this.#lastEnemyDefeated.add(enemy);
    this.#onEnemyDefeated?.({ id: enemy.type, name: enemy.name, description: "Ameaça neutralizada: " + enemy.name + "." });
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
    return {
      damage: this.#operatorId === "operator-03" && this.#timers.focus > 0 ? 2 : 1,
      fireRate: this.#operatorId === "operator-04" ? Math.min(1.4, 1 + turrets * 0.1) : 1,
      paused: false,
      ultimateTier: null,
      rangeDamage: this.#operatorId === "operator-03",
      beacon: this.#beacon,
      focus: this.#timers.focus > 0,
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
        : ["TROCA", "EMP", "REDE", "TORRETA", "HACKEAR"];
    return {
      operatorId: this.#operatorId,
      slots: ["q", "z", "x", "c", "v"].map((key, index) => ({
        key: key.toUpperCase(), label: labels[index],
        cooldown: key === "q" && this.#operatorId === "operator-03" && this.#spectreCharges === 0 ? Math.max(0, 6 - this.#spectreRechargeTimer) : this.#cooldowns[key],
        status: key === "q" && this.#operatorId === "operator-03"
          ? this.#spectreCharges + "/2" + (this.#spectreCharges === 0 ? " · " + Math.max(0, 6 - this.#spectreRechargeTimer).toFixed(1) + "s" : "")
          : key === "c" && this.#operatorId === "operator-04"
            ? this.#structures.filter((item) => item.type === "turret").length + "/2" + (this.#cooldowns.c > 0 ? " · " + this.#cooldowns.c.toFixed(1) + "s" : "")
            : this.#cooldowns[key] <= 0 ? "PRONTO" : this.#cooldowns[key].toFixed(1) + "s",
        ready: key === "q" && this.#operatorId === "operator-03" ? this.#spectreCharges > 0 : this.#cooldowns[key] <= 0,
      })),
      ultimateActive: this.#timers.reservoir > 0,
      ultimateCharge: this.#timers.reservoir,
      ultimateStoredDamage: this.#reservoirDamage,
      structureCount: this.#structures.filter((item) => item.type === "turret").length,
      focusRemaining: this.#timers.focus,
    };
  }

  render(ctx) {
    for (const item of this.#structures) {
      ctx.save();
      ctx.strokeStyle = item.color ?? "#65ead8";
      ctx.fillStyle = "rgba(10, 35, 48, .2)";
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = 14;
      if (item.type === "wall") {
        ctx.translate(item.x, item.y); ctx.rotate(item.angle);
        ctx.beginPath();
        ctx.moveTo(-item.width / 2 + 12, -7);
        ctx.lineTo(item.width / 2 - 12, -7);
        ctx.lineTo(item.width / 2, 0);
        ctx.lineTo(item.width / 2 - 12, 7);
        ctx.lineTo(-item.width / 2 + 12, 7);
        ctx.lineTo(-item.width / 2, 0);
        ctx.closePath();
        ctx.fill(); ctx.stroke();
      } else if (item.type === "turret") {
        ctx.fillRect(item.x - 12, item.y - 12, 24, 24); ctx.strokeRect(item.x - 12, item.y - 12, 24, 24);
        ctx.beginPath(); ctx.arc(item.x, item.y, 220, 0, Math.PI * 2); ctx.globalAlpha = 0.08; ctx.stroke();
      } else if (item.type === "decoy") {
        ctx.globalAlpha = 0.6; ctx.beginPath(); ctx.arc(item.x, item.y, 18, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    }
    for (const effect of this.#effects) {
      const progress = effect.age / effect.duration;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - progress);
      ctx.strokeStyle = effect.color ?? "#65ead8";
      ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 20; ctx.lineWidth = 4;
      if (effect.start && effect.end) {
        ctx.beginPath(); ctx.moveTo(effect.start.x, effect.start.y); ctx.lineTo(effect.end.x, effect.end.y); ctx.stroke();
      } else if (effect.path) {
        ctx.beginPath(); effect.path.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y)); ctx.stroke();
      } else if (effect.segments) {
        for (const segment of effect.segments) {
          ctx.beginPath(); ctx.moveTo(segment.x1, segment.y1); ctx.lineTo(segment.x2, segment.y2); ctx.stroke();
        }
      } else if (Number.isFinite(effect.x) && Number.isFinite(effect.y)) {
        ctx.beginPath(); ctx.arc(effect.x, effect.y, (effect.radius ?? 80) * progress, 0, Math.PI * 2); ctx.stroke();
      }
      if (effect.target && !effect.target.dead) {
        ctx.beginPath(); ctx.arc(effect.target.x, effect.target.y, effect.target.radius + 12, 0, Math.PI * 2); ctx.stroke();
      }
      if (Number.isFinite(effect.x) && Number.isFinite(effect.targetX)) {
        ctx.beginPath(); ctx.moveTo(effect.x, effect.y); ctx.lineTo(effect.targetX, effect.targetY); ctx.stroke();
      }
      ctx.restore();
    }
    if (this.#beacon) {
      ctx.save(); ctx.strokeStyle = "#9a83ff"; ctx.globalAlpha = 0.6;
      ctx.beginPath(); ctx.arc(this.#beacon.x, this.#beacon.y, 150, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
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
    });
  }

  applyNetState(state) {
    if (!state) return;
    this.#cooldowns = { ...COOLDOWNS[this.#operatorId], ...(state.cooldowns ?? {}) };
    this.#timers = { ...this.#timers, ...(state.timers ?? {}) };
    this.#reservoirDamage = Number(state.reservoirDamage) || 0;
    this.#reservoirActive = state.reservoirActive === true;
    this.#spectreCharges = Number(state.spectreCharges) || 0;
    this.#spectreRechargeTimer = Number(state.spectreRechargeTimer) || 0;
    this.#beacon = state.beacon ?? null;
    this.#structures = Array.isArray(state.structures) ? state.structures : [];
    this.#effects = Array.isArray(state.effects) ? state.effects : [];
  }

  advanceNet(deltaTime) {
    this.#effects = this.#effects.filter((effect) => (effect.age += deltaTime) < effect.duration);
  }

  cancelCharge() {}
  reset() {
    this.#cooldowns = { ...COOLDOWNS[this.#operatorId] };
    this.#effects = []; this.#structures = []; this.#history = [];
    this.#historyTimer = 0; this.#markedEnemy = null; this.#markedTimer = 0;
    this.#beacon = null; this.#reservoirDamage = 0; this.#reservoirActive = false;
    this.#gravityDetonationPending = false; this.#spectreCharges = 2; this.#spectreRechargeTimer = 0; this.#lastWave = 0;
    this.#timers = { focus: 0, gravity: 0, anchor: 0, reservoir: 0, network: 0, rewindInvulnerability: 0 };
    this.#lastEnemyDefeated = new WeakSet();
  }
}