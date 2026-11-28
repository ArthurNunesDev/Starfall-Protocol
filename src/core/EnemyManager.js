import { Enemy } from "./Enemy.js";

const WAVE_DURATION = 45;
const MAX_WAVES = 100;
const FIRST_WAVE_TYPES = ["brute"];
const SPAWN_GRID_COLUMNS = 5;
const SPAWN_GRID_ROWS = 4;
const SPAWN_JITTER = 75;
const WAVE_UNLOCKS = Object.freeze([
  { wave: 1, types: FIRST_WAVE_TYPES },
  { wave: 15, types: ["brute", "spitter"] },
  { wave: 35, types: ["brute", "spitter", "crawler"] },
  { wave: 50, types: ["brute", "spitter", "crawler", "bloater"] },
]);

export class EnemyManager {
  #assets;
  #enemies = [];
  #projectiles = [];
  #elapsed = 0;
  #wave = 1;
  #spawnTimer = 0;
  #announcementTimer = 0;
  #kills = 0;
  #onEnemyDefeated;
  #mapMultiplier;
  #xpOrbs = [];
  #experience = 0;
  #level = 1;
  #xpToNext = 10;
  #lastBossWave = 0;

  constructor(assets, onEnemyDefeated = null, mapMultiplier = 1) {
    this.#assets = assets;
    this.#onEnemyDefeated = typeof onEnemyDefeated === "function" ? onEnemyDefeated : null;
    this.#mapMultiplier = Number.isFinite(mapMultiplier) ? Math.max(1, mapMultiplier) : 1;
  }

  spawn(type, x, y) {
    if (!this.#assets?.[type]) return null;
    const enemy = new Enemy(type, x, y, this.#assets, this.#wave, this.#mapMultiplier);
    this.#enemies.push(enemy);
    return enemy;
  }

  // A primeira leva também é controlada pelo relógio de waves.
  spawnInitialWave() {
    this.#spawnTimer = 0;
    this.#announcementTimer = 3;
  }

  update(player, deltaTime, world, elapsedTime = this.#elapsed + deltaTime, worldEffects = []) {
    this.#elapsed = Math.max(0, elapsedTime);
    const previousWave = this.#wave;
    this.#wave = Math.min(MAX_WAVES, Math.floor(this.#elapsed / WAVE_DURATION) + 1);

    if (this.#wave !== previousWave) {
      this.#spawnTimer = 0;
      this.#announcementTimer = 3;
      if (this.#wave >= 10 && this.#wave % 10 === 0 && this.#lastBossWave !== this.#wave) {
        this.#lastBossWave = this.#wave;
        const corners = [{ x: 100, y: 100 }, { x: world.width - 100, y: 100 }, { x: 100, y: world.height - 100 }, { x: world.width - 100, y: world.height - 100 }];
        const spawnPoint = corners.sort((a, b) => Math.hypot(b.x - player.x, b.y - player.y) - Math.hypot(a.x - player.x, a.y - player.y))[0];
        this.spawn("boss", spawnPoint.x, spawnPoint.y);
      }
    }
    this.#announcementTimer = Math.max(0, this.#announcementTimer - deltaTime);

    if (this.#wave <= MAX_WAVES && this.#elapsed < MAX_WAVES * WAVE_DURATION) {
      this.#spawnTimer -= deltaTime;
      if (this.#spawnTimer <= 0) {
        this.#spawnGroup(player, world);
        this.#spawnTimer = this.#getSpawnInterval(this.#wave);
      }
    }

    for (const enemy of this.#enemies) {
      if (enemy.isAlly && !enemy.dead) {
        enemy.allyTimer = Math.max(0, enemy.allyTimer - deltaTime);
        if (enemy.allyTimer <= 0) {
          if (enemy.type === "bloater") {
            this.#reportDefeat(enemy);
            for (const target of this.#enemies) {
              if (target === enemy || target.isAlly || target.dead) continue;
              if (Math.hypot(target.x - enemy.x, target.y - enemy.y) <= 145 + target.radius) {
                const alive = !target.dead; target.takeDamage(enemy.damage);
                if (alive && target.dead) this.#reportDefeat(target);
              }
            }
            enemy.isAlly = false; enemy.dead = true; enemy.removed = true;
          } else {
            enemy.isAlly = false;
            enemy.allyTimer = 0;
            enemy.applyStun(1);
          }
          continue;
        }
        let target = null;
        for (const candidate of this.#enemies) {
          if (candidate === enemy || candidate.isAlly || candidate.dead || candidate.removed) continue;
          if (!target || Math.hypot(candidate.x - enemy.x, candidate.y - enemy.y) < Math.hypot(target.x - enemy.x, target.y - enemy.y)) target = candidate;
        }
        if (target) {
          const dx = target.x - enemy.x; const dy = target.y - enemy.y; const d = Math.max(0.001, Math.hypot(dx, dy));
          if (d > enemy.range) {
            enemy.x = Math.max(enemy.radius, Math.min(world.width - enemy.radius, enemy.x + dx / d * enemy.speed * deltaTime));
            enemy.y = Math.max(enemy.radius, Math.min(world.height - enemy.radius, enemy.y + dy / d * enemy.speed * deltaTime));
          }
          else {
            const alive = !target.dead; target.takeDamage(enemy.damage * deltaTime);
            if (alive && target.dead) this.#reportDefeat(target);
          }
        }
        continue;
      }
      if (enemy.type === "crawler") {
        for (const wall of worldEffects) {
          const dx = enemy.x - wall.x; const dy = enemy.y - wall.y;
          const localX = dx * Math.cos(wall.angle) + dy * Math.sin(wall.angle);
          const localY = -dx * Math.sin(wall.angle) + dy * Math.cos(wall.angle);
          if (Math.abs(localX) <= wall.width / 2 + enemy.radius && Math.abs(localY) <= enemy.radius + 8) {
            wall.trappedIds ??= new Set();
            if (wall.trappedIds.has(enemy) || wall.trappedIds.size < 2) {
              wall.trappedIds.add(enemy);
              enemy.setTrapped(0.15);
            }
            break;
          }
        }
      }
      const target = enemy.tauntTimer > 0 && enemy.tauntTarget ? enemy.tauntTarget : player;
      for (const event of enemy.update(target, deltaTime, world)) this.#handleEnemyEvent(event, player);
    }

    for (const enemy of this.#enemies) {
      if (enemy.dead && !enemy.defeatReported) {
        enemy.defeatReported = true;
        this.#reportDefeat(enemy);
      }
    }
    this.#updateExperienceOrbs(player, deltaTime);
    this.#updateProjectiles(player, deltaTime, worldEffects);
    this.#enemies = this.#enemies.filter((enemy) => {
      if (!enemy.removed) return true;
      if (enemy.dead && !enemy.killCounted) {
        enemy.killCounted = true;
        this.#kills += 1;
      }
      return false;
    });
  }

  #reportDefeat(enemy) {
    if (!enemy || enemy.defeatReported) return;
    enemy.defeatReported = true;
    const values = { brute: 1, spitter: 3, crawler: 6, bloater: 10, boss: 50 };
    this.#xpOrbs.push({ x: enemy.x, y: enemy.y, value: values[enemy.type] ?? 1, phase: Math.random() * Math.PI * 2, collected: false });
    this.#onEnemyDefeated?.(enemy);
  }

  #updateExperienceOrbs(player, deltaTime) {
    for (const orb of this.#xpOrbs) {
      if (orb.collected) continue;
      orb.phase += deltaTime * 3;
      if (Math.hypot(player.x - orb.x, player.y - orb.y) > player.radius + 18) continue;
      orb.collected = true;
      this.#experience += orb.value * this.#mapMultiplier;
      while (this.#experience >= this.#xpToNext) {
        this.#experience -= this.#xpToNext;
        this.#level += 1;
        this.#xpToNext = 10 + this.#level * 5;
      }
    }
    this.#xpOrbs = this.#xpOrbs.filter((orb) => !orb.collected);
  }

  #getAvailableTypes(wave) {
    let available = FIRST_WAVE_TYPES;
    for (const unlock of WAVE_UNLOCKS) {
      if (wave >= unlock.wave) available = unlock.types;
    }
    return available;
  }

  #getSpawnInterval(wave) {
    // Reduz linearmente de 2 s na wave 1 para 0,1 s na wave 100.
    const progress = (wave - 1) / (MAX_WAVES - 1);
    return 2 - progress * 1.9;
  }

  #getGroupSize(wave) {
    // Cresce linearmente de 1 inimigo na wave 1 para 100 na wave 100.
    const progress = (wave - 1) / (MAX_WAVES - 1);
    return 1 + Math.floor(progress * 99);
  }

  #spawnGroup(player, world) {
    const availableTypes = this.#getAvailableTypes(this.#wave);
    const groupSize = this.#getGroupSize(this.#wave);

    for (let i = 0; i < groupSize; i += 1) {
      const type = availableTypes[Math.floor(Math.random() * availableTypes.length)];
      this.#spawnAtMapPoint(player, world, type);
    }
  }

  #spawnAtMapPoint(player, world, type) {
    const pointIndex = Math.floor(Math.random() * SPAWN_GRID_COLUMNS * SPAWN_GRID_ROWS);
    const column = pointIndex % SPAWN_GRID_COLUMNS;
    const row = Math.floor(pointIndex / SPAWN_GRID_COLUMNS);
    const cellWidth = world.width / SPAWN_GRID_COLUMNS;
    const cellHeight = world.height / SPAWN_GRID_ROWS;

    const anchorX = cellWidth * (column + 0.5);
    const anchorY = cellHeight * (row + 0.5);
    let x = Math.max(
      50,
      Math.min(world.width - 50, anchorX + (Math.random() * 2 - 1) * SPAWN_JITTER),
    );
    let y = Math.max(
      50,
      Math.min(world.height - 50, anchorY + (Math.random() * 2 - 1) * SPAWN_JITTER),
    );

    // Evita que um ponto de spawn apareça praticamente sobre o operador.
    if (Math.hypot(player.x - x, player.y - y) < 180) {
      x = world.width - x;
      y = world.height - y;
    }

    this.spawn(type, x, y);
  }

  #handleEnemyEvent(event, player) {
    const { enemy, name, targetX, targetY } = event;
    if (name === "hit_start") {
      const distance = Math.hypot(player.x - enemy.x, player.y - enemy.y);
      if (distance <= enemy.range + player.radius) player.takeDamage(enemy.damage);
    } else if (name === "spit" || name === "volley") {
      const count = name === "volley" ? 3 : 1;
      const baseAngle = Math.atan2(targetY - enemy.y, targetX - enemy.x);
      for (let i = 0; i < count; i += 1) {
        const spread = count === 1 ? 0 : (i - 1) * 0.16;
        this.#projectiles.push({
          x: enemy.x,
          y: enemy.y,
          vx: Math.cos(baseAngle + spread) * (name === "volley" ? 270 : 230),
          vy: Math.sin(baseAngle + spread) * (name === "volley" ? 270 : 230),
          damage: name === "volley" ? 13 * (enemy.damageMultiplier ?? 1) : enemy.damage,
          radius: name === "volley" ? 8 : 6,
          sourceType: enemy.type,
          life: 3.2,
        });
      }
    } else if (name === "blast") {
      const distance = Math.hypot(player.x - enemy.x, player.y - enemy.y);
      if (distance <= 145 + player.radius) player.takeDamage(enemy.damage);
    }
  }

  #updateProjectiles(player, deltaTime, worldEffects = []) {
    for (const projectile of this.#projectiles) {
      projectile.x += projectile.vx * deltaTime;
      projectile.y += projectile.vy * deltaTime;
      projectile.life -= deltaTime;
      if (projectile.life <= 0) continue;
      const blocked = projectile.sourceType === "spitter" && worldEffects.some((wall) => {
        const dx = projectile.x - wall.x; const dy = projectile.y - wall.y;
        const localX = dx * Math.cos(wall.angle) + dy * Math.sin(wall.angle);
        const localY = -dx * Math.sin(wall.angle) + dy * Math.cos(wall.angle);
        return Math.abs(localX) <= wall.width / 2 && Math.abs(localY) <= 10;
      });
      if (blocked) { projectile.life = 0; continue; }
      if (Math.hypot(player.x - projectile.x, player.y - projectile.y) <= projectile.radius + player.radius) {
        if (player.reflectProjectiles) {
          let target = null;
          for (const enemy of this.#enemies) {
            if (enemy.dead || enemy.isAlly || enemy.exploding) continue;
            if (!target || Math.hypot(enemy.x - player.x, enemy.y - player.y) < Math.hypot(target.x - player.x, target.y - player.y)) target = enemy;
          }
          if (target) {
            const angle = Math.atan2(target.y - projectile.y, target.x - projectile.x);
            projectile.vx = Math.cos(angle) * 420; projectile.vy = Math.sin(angle) * 420;
            projectile.life = 1.5; projectile.reflected = true;
          } else projectile.life = 0;
        } else { player.takeDamage(projectile.damage); projectile.life = 0; }
      }
    }
    this.#projectiles = this.#projectiles.filter((projectile) => projectile.life > 0);
  }

  render(ctx) {
    for (const orb of this.#xpOrbs) {
      const pulse = Math.sin(orb.phase) * 2;
      ctx.save();
      ctx.translate(orb.x, orb.y);
      ctx.rotate(Math.PI / 4);
      ctx.shadowColor = "#65e8ff";
      ctx.shadowBlur = 16;
      ctx.fillStyle = "#8cf3ff";
      ctx.fillRect(-5 - pulse * 0.25, -5 - pulse * 0.25, 10 + pulse * 0.5, 10 + pulse * 0.5);
      ctx.restore();
    }
    for (const projectile of this.#projectiles) {
      ctx.save();
      ctx.shadowColor = "#ff7c82";
      ctx.shadowBlur = 14;
      ctx.fillStyle = "#ff9a84";
      ctx.beginPath();
      ctx.arc(projectile.x, projectile.y, projectile.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    for (const enemy of this.#enemies) enemy.render(ctx);
  }

  get targets() { return this.#enemies.filter((enemy) => !enemy.dead && !enemy.removed && !enemy.isAlly); }
  get allTargets() { return this.#enemies.filter((enemy) => !enemy.dead && !enemy.removed); }
  get count() { return this.#enemies.length; }
  get experienceSnapshot() { return { experience: this.#experience, level: this.#level, xpToNext: this.#xpToNext }; }
  get experienceState() { return { current: Math.floor(this.#experience), required: this.#xpToNext, level: this.#level, multiplier: this.#mapMultiplier, orbs: this.#xpOrbs.length }; }
  restoreExperience(snapshot) {
    if (!snapshot || !Number.isFinite(snapshot.experience) || !Number.isFinite(snapshot.level) || !Number.isFinite(snapshot.xpToNext)) return false;
    this.#experience = Math.max(0, snapshot.experience);
    this.#level = Math.max(1, Math.floor(snapshot.level));
    this.#xpToNext = Math.max(1, snapshot.xpToNext);
    while (this.#experience >= this.#xpToNext) {
      this.#experience -= this.#xpToNext;
      this.#level += 1;
      this.#xpToNext = 10 + this.#level * 5;
    }
    return true;
  }
  get kills() { return this.#kills; }
  get elapsed() { return this.#elapsed; }
  get wave() { return this.#wave; }
  get waveTimeRemaining() {
    if (this.#elapsed >= MAX_WAVES * WAVE_DURATION) return 0;
    return WAVE_DURATION - (this.#elapsed % WAVE_DURATION);
  }
  get announcementRemaining() { return this.#announcementTimer; }
}
