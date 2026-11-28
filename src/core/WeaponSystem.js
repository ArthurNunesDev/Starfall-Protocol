const WEAPONS = Object.freeze({
  "operator-01": { id: "pulse-rifle", name: "Fuzil de Pulso", damage: 1, fireInterval: 1.5, targetRange: 300, projectileRange: 340, projectileSpeed: 680, projectileRadius: 4, mode: "projectile" },
  "operator-02": { id: "shock-cannon", name: "Canhão de Choque", damage: 3, fireInterval: 1.8, targetRange: 140, mode: "cone" },
  "operator-03": { id: "gauss-rifle", name: "Rifle Gauss", damage: 4, fireInterval: 2.4, targetRange: 520, projectileRange: 560, projectileSpeed: 900, projectileRadius: 3, mode: "piercing" },
  "operator-04": { id: "arc-emitter", name: "Emissor de Arco", damage: 1, fireInterval: 1.1, targetRange: 240, mode: "chain" },
});

export class WeaponSystem {
  #projectiles = [];
  #cooldown = 0;
  #onWeaponUnlocked;
  #onEnemyDefeated;
  #unlocked = false;
  #operatorId;

  constructor({ operatorId = "operator-01", onWeaponUnlocked = null, onEnemyDefeated = null } = {}) {
    this.#operatorId = WEAPONS[operatorId] ? operatorId : "operator-01";
    this.#onWeaponUnlocked = onWeaponUnlocked;
    this.#onEnemyDefeated = onEnemyDefeated;
  }

  update(player, enemyManager, deltaTime, mouseWorldPosition = null, modifiers = {}) {
    this.#cooldown = Math.max(0, this.#cooldown - deltaTime);
    if (modifiers.paused === true || this.#cooldown > 0) {
      this.#updateProjectiles(enemyManager?.targets ?? [], deltaTime);
      return;
    }
    const weapon = WEAPONS[this.#operatorId];
    const targets = (enemyManager?.targets ?? []).filter((enemy) => !enemy.dead && !enemy.removed && !enemy.exploding && !enemy.isAlly);
    let target = this.#selectTarget(player, targets, weapon.targetRange, mouseWorldPosition);
    if (modifiers.beacon) {
      const beaconTargets = targets.filter((enemy) => Math.hypot(enemy.x - modifiers.beacon.x, enemy.y - modifiers.beacon.y) <= 150);
      if (beaconTargets.length) target = beaconTargets.reduce((best, enemy) => !best || Math.hypot(enemy.x - player.x, enemy.y - player.y) < Math.hypot(best.x - player.x, best.y - player.y) ? enemy : best, null);
    }
    if (!target) {
      this.#updateProjectiles(targets, deltaTime);
      return;
    }
    const angle = Math.atan2(target.y - player.y, target.x - player.x);
    player.setFacingAngle(angle, deltaTime);
    const interval = weapon.fireInterval / Math.max(0.1, modifiers.fireRate ?? 1);
    this.#cooldown = interval;

    if (weapon.mode === "cone") this.#fireCone(player, targets, weapon, angle, enemyManager);
    else if (weapon.mode === "chain") this.#fireChain(target, targets, weapon, enemyManager);
    else this.#fireProjectile(player, target, weapon, modifiers, angle);

    this.#registerUnlock(weapon);
    this.#updateProjectiles(targets, deltaTime);
  }

  #selectTarget(player, targets, range, mouse) {
    let target = null;
    let nearest = range;
    let hovered = null;
    let hoveredDistance = Infinity;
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

  #fireCone(player, targets, weapon, angle, enemyManager) {
    const halfAngle = Math.PI / 6;
    for (const enemy of targets) {
      const dx = enemy.x - player.x; const dy = enemy.y - player.y;
      const d = Math.hypot(dx, dy);
      if (d > weapon.targetRange + enemy.radius) continue;
      const delta = Math.atan2(Math.sin(Math.atan2(dy, dx) - angle), Math.cos(Math.atan2(dy, dx) - angle));
      if (Math.abs(delta) > halfAngle) continue;
      this.#damageEnemy(enemy, weapon.damage, enemyManager);
      if (d > 0) {
        enemy.x += dx / d * 60;
        enemy.y += dy / d * 60;
      }
    }
  }

  #fireChain(firstTarget, targets, weapon, enemyManager) {
    const hit = new Set();
    let current = firstTarget;
    for (let jump = 0; jump < 3 && current; jump += 1) {
      hit.add(current);
      this.#damageEnemy(current, weapon.damage * Math.pow(0.75, jump), enemyManager);
      let next = null;
      let nearest = Infinity;
      for (const candidate of targets) {
        if (hit.has(candidate)) continue;
        const d = Math.hypot(candidate.x - current.x, candidate.y - current.y);
        if (d <= 115 && d < nearest) { nearest = d; next = candidate; }
      }
      current = next;
    }
  }

  #fireProjectile(player, target, weapon, modifiers, angle) {
    const dx = target.x - player.x;
    const dy = target.y - player.y;
    const targetDistance = Math.hypot(dx, dy);
    const rangeMultiplier = this.#operatorId === "operator-03" ? 1 + Math.min(1, Math.max(0, targetDistance - 150) * 0.01) : 1;
    this.#projectiles.push({
      x: player.x + Math.cos(angle) * 25,
      y: player.y + Math.sin(angle) * 25,
      vx: Math.cos(angle) * weapon.projectileSpeed,
      vy: Math.sin(angle) * weapon.projectileSpeed,
      damage: weapon.damage * (modifiers.damage ?? 1) * rangeMultiplier,
      radius: weapon.projectileRadius,
      remaining: weapon.projectileRange,
      pierce: modifiers.focus ? 999 : this.#operatorId === "operator-03" ? 2 : 1,
      hitEnemies: new Set(),
      lastTargetDistance: targetDistance,
      empowered: false,
    });
  }

  #updateProjectiles(targets, deltaTime) {
    for (const projectile of this.#projectiles) {
      const travel = Math.hypot(projectile.vx, projectile.vy) * deltaTime;
      projectile.x += projectile.vx * deltaTime;
      projectile.y += projectile.vy * deltaTime;
      projectile.remaining -= travel;
      for (const enemy of targets) {
        if (enemy.dead || enemy.removed || enemy.exploding || projectile.hitEnemies.has(enemy)) continue;
        if (Math.hypot(enemy.x - projectile.x, enemy.y - projectile.y) > enemy.radius + projectile.radius) continue;
        const wasAlive = !enemy.dead;
        enemy.lastHitDistance = projectile.lastTargetDistance;
        enemy.takeDamage(projectile.damage);
        projectile.hitEnemies.add(enemy);
        if (wasAlive && enemy.dead) {
          this.#onEnemyDefeated?.({ id: enemy.type, name: enemy.name, description: "Ameaça neutralizada: " + enemy.name + ".", enemy });
        }
        projectile.pierce -= 1;
        if (projectile.pierce <= 0) { projectile.remaining = 0; break; }
      }
    }
    this.#projectiles = this.#projectiles.filter((projectile) => projectile.remaining > 0);
  }

  #damageEnemy(enemy, amount, enemyManager) {
    if (!enemy || enemy.dead || enemy.removed || enemy.isAlly) return;
    const wasAlive = !enemy.dead;
    enemy.takeDamage(amount);
    if (wasAlive && enemy.dead) this.#onEnemyDefeated?.({
      id: enemy.type, name: enemy.name, description: "Ameaça neutralizada: " + enemy.name + ".", enemy,
    });
    void enemyManager;
  }

  #registerUnlock(weapon) {
    if (this.#unlocked) return;
    this.#unlocked = true;
    this.#onWeaponUnlocked?.({
      id: weapon.id, name: weapon.name,
      description: "Arma padrão do operador: " + weapon.name + ".",
    });
  }

  render(ctx) {
    for (const projectile of this.#projectiles) {
      ctx.save();
      const color = this.#operatorId === "operator-03" ? "#b19aff" : "#58eaff";
      ctx.shadowColor = color; ctx.shadowBlur = 16;
      ctx.fillStyle = this.#operatorId === "operator-03" ? "#eee6ff" : "#a9f7ff";
      ctx.beginPath(); ctx.arc(projectile.x, projectile.y, projectile.radius, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }

  reset() { this.#projectiles = []; this.#cooldown = 0; this.#unlocked = false; }
  get weapon() { return WEAPONS[this.#operatorId]; }
}