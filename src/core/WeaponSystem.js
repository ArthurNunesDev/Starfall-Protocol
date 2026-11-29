import { toWireList } from "../net/wire.js";
const WEAPONS = Object.freeze({
  "operator-01": { id: "pulse-rifle", name: "Fuzil de Pulso", damage: 1, fireInterval: 1.5, targetRange: 300, projectileRange: 340, projectileSpeed: 680, projectileRadius: 4, mode: "projectile" },
  "operator-02": { id: "shock-cannon", name: "Canhão de Choque", damage: 3, fireInterval: 1.8, targetRange: 140, mode: "cone" },
  "operator-03": { id: "gauss-rifle", name: "Rifle Gauss", damage: 4, fireInterval: 2.4, targetRange: 520, projectileRange: 560, projectileSpeed: 900, projectileRadius: 3, mode: "piercing" },
  "operator-04": { id: "arc-emitter", name: "Emissor de Arco", damage: 1, fireInterval: 1.1, targetRange: 240, mode: "chain" },
});

export class WeaponSystem {
  #projectiles = [];
  #effects = [];
  #cooldown = 0;
  #onWeaponUnlocked;
  #onEnemyDefeated;
  #unlocked = false;
  #operatorId;
  #echoShot = false;
  owner;

  constructor({ operatorId = "operator-01", onWeaponUnlocked = null, onEnemyDefeated = null, owner = "host" } = {}) {
    this.#operatorId = WEAPONS[operatorId] ? operatorId : "operator-01";
    this.owner = owner;
    this.#onWeaponUnlocked = onWeaponUnlocked;
    this.#onEnemyDefeated = onEnemyDefeated;
  }

  update(player, enemyManager, deltaTime, mouseWorldPosition = null, modifiers = {}) {
    this.#cooldown = Math.max(0, this.#cooldown - deltaTime);
    this.#effects = this.#effects.filter((effect) => (effect.age += deltaTime) < effect.duration);
    const base = WEAPONS[this.#operatorId];
    // Aprimoramentos de alcance aumentam a mira e o percurso dos tiros.
    const rangeScale = modifiers.range ?? 1;
    const weapon = rangeScale === 1 ? base : {
      ...base,
      targetRange: base.targetRange * rangeScale,
      projectileRange: base.projectileRange ? base.projectileRange * rangeScale : base.projectileRange,
    };
    const targets = (enemyManager?.targets ?? []).filter((enemy) => !enemy.dead && !enemy.removed && !enemy.exploding && !enemy.isAlly);
    // Com estruturas no mapa, a arma só mira em quem está à vista.
    const obstacles = enemyManager?.obstacles ?? null;
    const visible = obstacles
      ? targets.filter((enemy) => Math.hypot(enemy.x - player.x, enemy.y - player.y) <= weapon.targetRange + 160 && obstacles.lineClear(player, enemy, 2))
      : targets;
    let target = this.#selectTarget(player, visible, weapon.targetRange, mouseWorldPosition);
    if (modifiers.beacon) {
      const beaconTargets = visible.filter((enemy) =>
        Math.hypot(enemy.x - modifiers.beacon.x, enemy.y - modifiers.beacon.y) <= 150
        && Math.hypot(enemy.x - player.x, enemy.y - player.y) <= weapon.targetRange);
      if (beaconTargets.length) {
        target = beaconTargets.reduce((best, enemy) =>
          !best || Math.hypot(enemy.x - player.x, enemy.y - player.y) < Math.hypot(best.x - player.x, best.y - player.y)
            ? enemy : best, null);
      }
    }

    const aimTarget = target ?? mouseWorldPosition;
    if (aimTarget) player.setFacingAngle(Math.atan2(aimTarget.y - player.y, aimTarget.x - player.x), deltaTime);
    if (modifiers.paused === true || this.#cooldown > 0 || !target) {
      this.#updateProjectiles(targets, deltaTime, obstacles);
      return;
    }

    const angle = Math.atan2(target.y - player.y, target.x - player.x);
    this.#cooldown = weapon.fireInterval / Math.max(0.1, modifiers.fireRate ?? 1);
    // Disparo Eco: chance de atirar de novo logo em seguida (o eco não ecoa).
    if (!this.#echoShot && (modifiers.echo ?? 0) > 0 && Math.random() < modifiers.echo) {
      this.#cooldown = 0.12;
      this.#echoShot = true;
    } else this.#echoShot = false;
    if (weapon.mode === "cone") this.#fireCone(player, visible, weapon, angle, enemyManager, modifiers);
    else if (weapon.mode === "chain") this.#fireChain(target, targets, weapon, enemyManager, obstacles, modifiers);
    else this.#fireProjectile(player, weapon, modifiers, angle, target);
    this.#registerUnlock(weapon);
    this.#updateProjectiles(targets, deltaTime, obstacles);
  }

  #selectTarget(player, targets, range, mouse) {
    let target = null; let nearest = range; let hovered = null; let hoveredDistance = Infinity;
    for (const enemy of targets) {
      const d = Math.hypot(enemy.x - player.x, enemy.y - player.y);
      if (d > range) continue;
      if (mouse) {
        const cursorDistance = Math.hypot(enemy.x - mouse.x, enemy.y - mouse.y);
        if (cursorDistance <= Math.max(enemy.radius, 18) && cursorDistance < hoveredDistance) {
          hoveredDistance = cursorDistance; hovered = enemy;
        }
      }
      if (d < nearest) { nearest = d; target = enemy; }
    }
    return hovered ?? target;
  }

  // Dano final de um acerto: executor, caçador de gigantes e crítico.
  #finalDamage(amount, enemy, modifiers) {
    let damage = amount;
    if ((modifiers.execute ?? 0) > 0 && enemy.health < enemy.maxHealth * 0.35) damage *= 1 + modifiers.execute;
    if ((modifiers.giant ?? 0) > 0 && ["boss", "crawler", "bloater"].includes(enemy.type)) damage *= 1 + modifiers.giant;
    const crit = (modifiers.critChance ?? 0) > 0 && Math.random() < modifiers.critChance;
    if (crit) damage *= modifiers.critMultiplier ?? 2;
    return { damage, crit };
  }

  #fireCone(player, targets, weapon, angle, enemyManager, modifiers = {}) {
    const halfAngle = (Math.PI / 6) * (1 + 0.3 * (modifiers.bonusPierce ?? 0));
    this.#effects.push({ type: "cone", x: player.x, y: player.y, angle, age: 0, duration: 0.18, color: "#ffb14d", range: weapon.targetRange });
    for (const enemy of targets) {
      const dx = enemy.x - player.x; const dy = enemy.y - player.y; const d = Math.hypot(dx, dy);
      if (d > weapon.targetRange + enemy.radius) continue;
      const delta = Math.atan2(Math.sin(Math.atan2(dy, dx) - angle), Math.cos(Math.atan2(dy, dx) - angle));
      if (Math.abs(delta) > halfAngle) continue;
      this.#damageEnemy(enemy, weapon.damage * (modifiers.damage ?? 1), enemyManager, modifiers);
      if (d > 0) { enemy.x += dx / d * 60; enemy.y += dy / d * 60; }
    }
  }

  #fireChain(firstTarget, targets, weapon, enemyManager, obstacles = null, modifiers = {}) {
    const hit = new Set(); const segments = [];
    let current = firstTarget;
    const jumps = 4 + (modifiers.bonusPierce ?? 0);
    for (let jump = 0; jump < jumps && current; jump += 1) {
      const previous = current;
      hit.add(current);
      this.#damageEnemy(current, weapon.damage * (modifiers.damage ?? 1) * Math.pow(0.75, jump), enemyManager, modifiers);
      let next = null; let nearest = Infinity;
      for (const candidate of targets) {
        if (hit.has(candidate)) continue;
        const d = Math.hypot(candidate.x - current.x, candidate.y - current.y);
        if (d <= 115 && d < nearest && (!obstacles || obstacles.lineClear(current, candidate, 0))) { nearest = d; next = candidate; }
      }
      current = next;
      if (current) segments.push({ x1: previous.x, y1: previous.y, x2: current.x, y2: current.y });
    }
    if (segments.length) this.#effects.push({ type: "chain", segments, age: 0, duration: 0.2, color: "#65ead8" });
  }

  #fireProjectile(player, weapon, modifiers, angle, target) {
    const targetDistance = Math.hypot(target.x - player.x, target.y - player.y);
    const rangeMultiplier = this.#operatorId === "operator-03"
      ? 1 + Math.min(1, Math.max(0, targetDistance - 150) * 0.01) : 1;
    this.#projectiles.push({
      x: player.x + Math.cos(angle) * 25, y: player.y + Math.sin(angle) * 25,
      vx: Math.cos(angle) * weapon.projectileSpeed, vy: Math.sin(angle) * weapon.projectileSpeed,
      originX: player.x, originY: player.y,
      damage: weapon.damage * (modifiers.damage ?? 1) * rangeMultiplier,
      radius: weapon.projectileRadius, remaining: weapon.projectileRange,
      pierce: modifiers.focus ? 999 : (this.#operatorId === "operator-03" ? 2 : 1) + (modifiers.bonusPierce ?? 0),
      modifiers,
      hitEnemies: new Set(),
      empowered: modifiers.ultimateTier !== null && modifiers.ultimateTier !== undefined,
      buffTier: modifiers.ultimateTier ?? null,
    });
  }

  #updateProjectiles(targets, deltaTime, obstacles = null) {
    for (const projectile of this.#projectiles) {
      const travel = Math.hypot(projectile.vx, projectile.vy) * deltaTime;
      projectile.x += projectile.vx * deltaTime; projectile.y += projectile.vy * deltaTime;
      projectile.remaining -= travel;
      if (obstacles?.pointBlocked(projectile.x, projectile.y)) { projectile.remaining = 0; continue; }
      for (const enemy of targets) {
        if (enemy.dead || enemy.removed || enemy.exploding || projectile.hitEnemies.has(enemy)) continue;
        if (Math.hypot(enemy.x - projectile.x, enemy.y - projectile.y) > enemy.radius + projectile.radius) continue;
        const wasAlive = !enemy.dead;
        enemy.lastHitDistance = Math.hypot(enemy.x - projectile.originX, enemy.y - projectile.originY);
        const hit = this.#finalDamage(projectile.damage, enemy, projectile.modifiers ?? {});
        enemy.takeDamage(hit.damage, { owner: this.owner, crit: hit.crit }); projectile.hitEnemies.add(enemy);
        if (wasAlive && enemy.dead) this.#onEnemyDefeated?.({
          id: enemy.type, name: enemy.name, description: "Ameaça neutralizada: " + enemy.name + ".", enemy,
        });
        projectile.pierce -= 1;
        if (projectile.pierce <= 0) { projectile.remaining = 0; break; }
      }
    }
    this.#projectiles = this.#projectiles.filter((projectile) => projectile.remaining > 0);
  }

  #damageEnemy(enemy, amount, enemyManager, modifiers = {}) {
    if (!enemy || enemy.dead || enemy.removed || enemy.isAlly) return;
    const wasAlive = !enemy.dead;
    const hit = this.#finalDamage(amount, enemy, modifiers);
    enemy.takeDamage(hit.damage, { owner: this.owner, crit: hit.crit });
    if (wasAlive && enemy.dead) this.#onEnemyDefeated?.({
      id: enemy.type, name: enemy.name, description: "Ameaça neutralizada: " + enemy.name + ".", enemy,
    });
    void enemyManager;
  }

  #registerUnlock(weapon) {
    if (this.#unlocked) return;
    this.#unlocked = true;
    this.#onWeaponUnlocked?.({ id: weapon.id, name: weapon.name, description: "Arma padrão do operador: " + weapon.name + "." });
  }

  render(ctx) {
    for (const effect of this.#effects) {
      ctx.save(); ctx.globalAlpha = Math.max(0, 1 - effect.age / effect.duration);
      ctx.strokeStyle = effect.color; ctx.shadowColor = effect.color; ctx.shadowBlur = 18; ctx.lineWidth = 3;
      if (effect.type === "cone") {
        ctx.beginPath(); ctx.moveTo(effect.x, effect.y);
        ctx.arc(effect.x, effect.y, effect.range, effect.angle - Math.PI / 6, effect.angle + Math.PI / 6);
        ctx.closePath(); ctx.stroke();
      } else if (effect.type === "chain") {
        for (const segment of effect.segments) {
          ctx.beginPath(); ctx.moveTo(segment.x1, segment.y1); ctx.lineTo(segment.x2, segment.y2); ctx.stroke();
        }
      }
      ctx.restore();
    }
    for (const projectile of this.#projectiles) {
      ctx.save();
      const color = projectile.buffTier === "green" ? "#39ff88"
        : projectile.buffTier === "red" ? "#ff3158"
          : this.#operatorId === "operator-03" ? "#b19aff" : "#58eaff";
      ctx.shadowColor = color; ctx.shadowBlur = projectile.empowered ? 24 : 16;
      ctx.fillStyle = projectile.buffTier === "green" ? "#e5ffef"
        : projectile.buffTier === "red" ? "#fff0f3"
          : this.#operatorId === "operator-03" ? "#eee6ff" : "#a9f7ff";
      ctx.beginPath(); ctx.arc(projectile.x, projectile.y, projectile.radius, 0, Math.PI * 2); ctx.fill();
      if (projectile.empowered) {
        ctx.strokeStyle = color; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(projectile.x, projectile.y, projectile.radius + 3, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    }
  }

  reset() { this.#projectiles = []; this.#effects = []; this.#cooldown = 0; this.#unlocked = false; }

  // Multijogador: só o necessário para desenhar disparos e efeitos no convidado.
  get netState() {
    return {
      p: this.#projectiles.map((projectile) => ({
        x: Math.round(projectile.x), y: Math.round(projectile.y),
        vx: Math.round(projectile.vx), vy: Math.round(projectile.vy),
        radius: projectile.radius, remaining: Math.round(projectile.remaining),
        empowered: projectile.empowered, buffTier: projectile.buffTier,
      })),
      e: toWireList(this.#effects),
    };
  }

  applyNetState(state) {
    if (!state) return;
    this.#projectiles = Array.isArray(state.p) ? state.p.map((projectile) => ({ ...projectile, hitEnemies: new Set() })) : [];
    this.#effects = Array.isArray(state.e) ? state.e : [];
  }

  advanceNet(deltaTime) {
    for (const projectile of this.#projectiles) {
      projectile.x += projectile.vx * deltaTime;
      projectile.y += projectile.vy * deltaTime;
    }
    this.#effects = this.#effects.filter((effect) => (effect.age += deltaTime) < effect.duration);
  }
  get weapon() { return WEAPONS[this.#operatorId]; }
}