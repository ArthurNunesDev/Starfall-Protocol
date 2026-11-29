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

function nearestPlayer(point, players) {
  let nearest = players[0];
  let nearestDistance = Infinity;
  for (const player of players) {
    const distance = Math.hypot(player.x - point.x, player.y - point.y);
    if (distance < nearestDistance) { nearest = player; nearestDistance = distance; }
  }
  return nearest;
}

function distanceToNearest(point, players) {
  const player = nearestPlayer(point, players);
  return player ? Math.hypot(player.x - point.x, player.y - point.y) : Infinity;
}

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
  #obstacles = null;

  constructor(assets, onEnemyDefeated = null, mapMultiplier = 1) {
    this.#assets = assets;
    this.#onEnemyDefeated = typeof onEnemyDefeated === "function" ? onEnemyDefeated : null;
    this.#mapMultiplier = Number.isFinite(mapMultiplier) ? Math.max(1, mapMultiplier) : 1;
  }

  // Estruturas sólidas do mapa (ou null): rotas, linha de visão e colisão.
  setObstacles(obstacles) { this.#obstacles = obstacles ?? null; }
  get obstacles() { return this.#obstacles; }

  spawn(type, x, y) {
    if (!this.#assets?.[type]) return null;
    const enemy = new Enemy(type, x, y, this.#assets, this.#wave, this.#mapMultiplier);
    this.#obstacles?.resolveCircle(enemy, enemy.radius);
    this.#enemies.push(enemy);
    return enemy;
  }

  // A primeira leva também é controlada pelo relógio de waves.
  spawnInitialWave() {
    this.#spawnTimer = 0;
    this.#announcementTimer = 3;
  }

  // Aceita um jogador ou uma lista (multijogador); jogadores abatidos são ignorados.
  update(playerOrPlayers, deltaTime, world, elapsedTime = this.#elapsed + deltaTime, worldEffects = []) {
    const players = (Array.isArray(playerOrPlayers) ? playerOrPlayers : [playerOrPlayers])
      .filter((candidate) => candidate && candidate.health > 0);
    if (players.length === 0) return;
    this.#obstacles?.updateFlow(players, deltaTime);
    this.#elapsed = Math.max(0, elapsedTime);
    const previousWave = this.#wave;
    this.#wave = Math.min(MAX_WAVES, Math.floor(this.#elapsed / WAVE_DURATION) + 1);

    if (this.#wave !== previousWave) {
      this.#spawnTimer = 0;
      this.#announcementTimer = 3;
      if (this.#wave >= 10 && this.#wave % 10 === 0 && this.#lastBossWave !== this.#wave) {
        this.#lastBossWave = this.#wave;
        const corners = [{ x: 100, y: 100 }, { x: world.width - 100, y: 100 }, { x: 100, y: world.height - 100 }, { x: world.width - 100, y: world.height - 100 }];
        const spawnPoint = corners.sort((a, b) => distanceToNearest(b, players) - distanceToNearest(a, players))[0];
        this.spawn("boss", spawnPoint.x, spawnPoint.y);
      }
    }
    this.#announcementTimer = Math.max(0, this.#announcementTimer - deltaTime);

    if (this.#wave <= MAX_WAVES && this.#elapsed < MAX_WAVES * WAVE_DURATION) {
      this.#spawnTimer -= deltaTime;
      if (this.#spawnTimer <= 0) {
        this.#spawnGroup(players, world);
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
            this.#obstacles?.resolveCircle(enemy, enemy.radius * 0.8);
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
      const taunted = enemy.tauntTimer > 0 && enemy.tauntTarget;
      const target = taunted ? enemy.tauntTarget : nearestPlayer(enemy, players);
      if (this.#obstacles && !enemy.dead) {
        enemy.lineOfSight = this.#obstacles.lineClear(enemy, target, 4);
        enemy.pathDirection = taunted ? null : this.#obstacles.steer(enemy, target, enemy.radius);
      }
      for (const event of enemy.update(target, deltaTime, world)) this.#handleEnemyEvent(event, players);
      if (this.#obstacles && !enemy.dead) this.#obstacles.resolveCircle(enemy, enemy.radius * 0.8);
    }

    for (const enemy of this.#enemies) {
      if (enemy.dead && !enemy.defeatReported) {
        enemy.defeatReported = true;
        this.#reportDefeat(enemy);
      }
    }
    this.#updateExperienceOrbs(players, deltaTime);
    this.#updateProjectiles(players, deltaTime, worldEffects);
    this.#enemies = this.#enemies.filter((enemy) => {
      if (!enemy.removed) return true;
      if (enemy.dead && !enemy.killCounted) {
        enemy.killCounted = true;
        this.#kills += 1;
      }
      return false;
    });
  }

  #inSight(from, to) {
    return !this.#obstacles || this.#obstacles.lineClear(from, to, 0);
  }

  #reportDefeat(enemy) {
    if (!enemy || enemy.defeatReported) return;
    enemy.defeatReported = true;
    const values = { brute: 1, spitter: 3, crawler: 6, bloater: 10, boss: 50 };
    this.#xpOrbs.push({ x: enemy.x, y: enemy.y, value: values[enemy.type] ?? 1, phase: Math.random() * Math.PI * 2, collected: false });
    this.#onEnemyDefeated?.(enemy);
  }

  #updateExperienceOrbs(players, deltaTime) {
    for (const orb of this.#xpOrbs) {
      if (orb.collected) continue;
      orb.phase += deltaTime * 3;
      // A experiência é do esquadrão: qualquer operador pode coletar o orbe.
      if (!players.some((player) => Math.hypot(player.x - orb.x, player.y - orb.y) <= player.radius + 18)) continue;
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

  #spawnGroup(players, world) {
    const availableTypes = this.#getAvailableTypes(this.#wave);
    const groupSize = this.#getGroupSize(this.#wave);

    for (let i = 0; i < groupSize; i += 1) {
      const type = availableTypes[Math.floor(Math.random() * availableTypes.length)];
      this.#spawnAtMapPoint(players, world, type);
    }
  }

  #spawnAtMapPoint(players, world, type) {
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
    if (distanceToNearest({ x, y }, players) < 180) {
      x = world.width - x;
      y = world.height - y;
    }

    this.spawn(type, x, y);
  }

  #handleEnemyEvent(event, players) {
    const { enemy, name, targetX, targetY } = event;
    if (name === "hit_start") {
      for (const player of players) {
        const distance = Math.hypot(player.x - enemy.x, player.y - enemy.y);
        if (distance <= enemy.range + player.radius && this.#inSight(enemy, player)) player.takeDamage(enemy.damage);
      }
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
      for (const player of players) {
        const distance = Math.hypot(player.x - enemy.x, player.y - enemy.y);
        if (distance <= 145 + player.radius && this.#inSight(enemy, player)) player.takeDamage(enemy.damage);
      }
    }
  }

  #updateProjectiles(players, deltaTime, worldEffects = []) {
    for (const projectile of this.#projectiles) {
      projectile.x += projectile.vx * deltaTime;
      projectile.y += projectile.vy * deltaTime;
      projectile.life -= deltaTime;
      if (projectile.life <= 0) continue;
      // Estruturas servem de cobertura: o projétil para na parede.
      if (this.#obstacles?.pointBlocked(projectile.x, projectile.y)) { projectile.life = 0; continue; }
      const blocked = projectile.sourceType === "spitter" && worldEffects.some((wall) => {
        const dx = projectile.x - wall.x; const dy = projectile.y - wall.y;
        const localX = dx * Math.cos(wall.angle) + dy * Math.sin(wall.angle);
        const localY = -dx * Math.sin(wall.angle) + dy * Math.cos(wall.angle);
        return Math.abs(localX) <= wall.width / 2 && Math.abs(localY) <= 10;
      });
      if (blocked) { projectile.life = 0; continue; }
      const player = players.find((candidate) =>
        Math.hypot(candidate.x - projectile.x, candidate.y - projectile.y) <= projectile.radius + candidate.radius);
      if (player) {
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

  // Para mapas com cenário: o Renderer desenha cada parte numa etapa diferente
  // (orbes no chão, inimigos ordenados com as estruturas, projéteis por cima).
  get renderables() { return this.#enemies.filter((enemy) => !enemy.removed); }

  renderGroundLayer(ctx) {
    for (const orb of this.#xpOrbs) this.#renderOrb(ctx, orb);
  }

  renderAirLayer(ctx) {
    for (const projectile of this.#projectiles) this.#renderProjectile(ctx, projectile);
  }

  #renderOrb(ctx, orb) {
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

  #renderProjectile(ctx, projectile) {
    ctx.save();
    ctx.shadowColor = "#ff7c82";
    ctx.shadowBlur = 14;
    ctx.fillStyle = "#ff9a84";
    ctx.beginPath();
    ctx.arc(projectile.x, projectile.y, projectile.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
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

  // Estado enviado do anfitrião para o convidado a cada snapshot.
  get netState() {
    return {
      e: this.#enemies.filter((enemy) => !enemy.removed).map((enemy) => enemy.netState),
      p: this.#projectiles.map((projectile) => [
        Math.round(projectile.x), Math.round(projectile.y), Math.round(projectile.vx), Math.round(projectile.vy), projectile.radius,
      ]),
      o: this.#xpOrbs.map((orb) => [Math.round(orb.x), Math.round(orb.y), orb.value]),
      k: this.#kills,
      el: Math.round(this.#elapsed * 100) / 100,
      an: Math.round(this.#announcementTimer * 100) / 100,
      xp: [Math.round(this.#experience * 100) / 100, this.#level, this.#xpToNext],
    };
  }

  // Convidado: reconstrói a cena a partir do snapshot, reaproveitando os inimigos já criados.
  applyNetState(state) {
    if (!state || !Array.isArray(state.e)) return;
    const existing = new Map(this.#enemies.map((enemy) => [enemy.netId, enemy]));
    const enemies = [];
    for (const data of state.e) {
      if (!Array.isArray(data)) continue;
      const current = existing.get(data[0]);
      if (current) {
        current.applyNetState(data);
        enemies.push(current);
      } else {
        const created = Enemy.fromNetState(data, this.#assets);
        if (created) enemies.push(created);
      }
    }
    this.#enemies = enemies;
    this.#projectiles = (Array.isArray(state.p) ? state.p : []).map(([x, y, vx, vy, radius]) => ({
      x: Number(x) || 0, y: Number(y) || 0, vx: Number(vx) || 0, vy: Number(vy) || 0, radius: Number(radius) || 6, life: 1,
    }));
    const previousOrbs = this.#xpOrbs;
    this.#xpOrbs = (Array.isArray(state.o) ? state.o : []).map(([x, y], index) => ({
      x: Number(x) || 0, y: Number(y) || 0, value: 0, phase: previousOrbs[index]?.phase ?? 0, collected: false,
    }));
    this.#kills = Number(state.k) || 0;
    this.#elapsed = Math.max(0, Number(state.el) || 0);
    this.#wave = Math.min(MAX_WAVES, Math.floor(this.#elapsed / WAVE_DURATION) + 1);
    this.#announcementTimer = Math.max(0, Number(state.an) || 0);
    if (Array.isArray(state.xp)) {
      this.#experience = Number(state.xp[0]) || 0;
      this.#level = Number(state.xp[1]) || 1;
      this.#xpToNext = Number(state.xp[2]) || 10;
    }
  }

  // Convidado: anima a cena entre snapshots para o movimento não parecer travado.
  advanceNet(deltaTime) {
    for (const enemy of this.#enemies) enemy.advanceNet(deltaTime);
    for (const projectile of this.#projectiles) {
      projectile.x += projectile.vx * deltaTime;
      projectile.y += projectile.vy * deltaTime;
    }
    for (const orb of this.#xpOrbs) orb.phase += deltaTime * 3;
    this.#elapsed += deltaTime;
    this.#announcementTimer = Math.max(0, this.#announcementTimer - deltaTime);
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
