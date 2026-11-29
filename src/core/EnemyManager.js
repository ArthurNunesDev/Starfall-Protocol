import { Enemy } from "./Enemy.js";
import { WaveDirector, WAVE_PHASES, bossNumber, bossTitle, isBossWave, pickEnemyType, MAX_WAVES } from "./WaveDirector.js";

const SPAWN_GRID_COLUMNS = 5;
const SPAWN_GRID_ROWS = 4;
const SPAWN_JITTER = 75;

// Experiência: cada inimigo solta bolinhas pequenas que o operador recolhe.
// Perto do operador elas são puxadas (ímã); no intervalo entre waves, todas vêm sozinhas.
const XP_DROPS = Object.freeze({
  brute: { count: 1, value: 1 },
  spitter: { count: 2, value: 1.5 },
  crawler: { count: 3, value: 2 },
  bloater: { count: 4, value: 2.5 },
  boss: { count: 16, value: 3 },
});
const MAGNET_RADIUS = 115;
const COLLECT_RADIUS = 10;
const MAX_ORBS = 260;
const LEVEL_UP_BANNER = 2.6;
// Chefes ficam mais fortes a cada aparição.
const BOSS_HEALTH_STEP = 0.55;
const BOSS_DAMAGE_STEP = 0.15;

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
  #director = new WaveDirector();
  #netHits = null;
  #net = null;
  #announcementTimer = 0;
  #levelUpTimer = 0;
  #pendingLevelUps = 0;
  #kills = 0;
  #onEnemyDefeated;
  #mapMultiplier;
  #xpOrbs = [];
  #experience = 0;
  #level = 1;
  #xpToNext = 10;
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
    const enemy = new Enemy(type, x, y, this.#assets, this.wave, this.#mapMultiplier);
    this.#obstacles?.resolveCircle(enemy, enemy.radius);
    this.#enemies.push(enemy);
    return enemy;
  }

  // A primeira leva também é controlada pelo relógio de waves.
  spawnInitialWave() {
    this.#announcementTimer = 3;
  }

  // Aceita um jogador ou uma lista (multijogador); jogadores abatidos são ignorados.
  update(playerOrPlayers, deltaTime, world, elapsedTime = this.#elapsed + deltaTime, worldEffects = []) {
    const players = (Array.isArray(playerOrPlayers) ? playerOrPlayers : [playerOrPlayers])
      .filter((candidate) => candidate && candidate.health > 0);
    if (players.length === 0) return;
    this.#obstacles?.updateFlow(players, deltaTime);
    this.#elapsed = Math.max(0, elapsedTime);
    this.#announcementTimer = Math.max(0, this.#announcementTimer - deltaTime);
    this.#levelUpTimer = Math.max(0, this.#levelUpTimer - deltaTime);

    const hostiles = this.#enemies.filter((enemy) => !enemy.dead && !enemy.removed && !enemy.isAlly);
    const actions = this.#director.update(deltaTime, {
      alive: hostiles.filter((enemy) => enemy.type !== "boss").length,
      bossAlive: hostiles.some((enemy) => enemy.type === "boss"),
    });
    if (actions.waveStarted) this.#announcementTimer = 3;
    if (actions.spawnBoss) this.#spawnBoss(players, world);
    for (let i = 0; i < actions.spawn; i += 1) this.#spawnAtMapPoint(players, world, pickEnemyType(this.wave));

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
      // #reportDefeat marca o inimigo; marcar antes aqui impedia as bolinhas de XP de cair.
      if (enemy.dead && !enemy.defeatReported) this.#reportDefeat(enemy);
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
    this.#dropExperience(enemy);
    this.#onEnemyDefeated?.(enemy);
  }

  #dropExperience(enemy) {
    const drop = XP_DROPS[enemy.type] ?? XP_DROPS.brute;
    for (let i = 0; i < drop.count; i += 1) {
      // As bolinhas "pulam" do inimigo e se espalham um pouco antes de parar.
      const angle = Math.random() * Math.PI * 2;
      const speed = drop.count === 1 ? 40 + Math.random() * 40 : 70 + Math.random() * (enemy.type === "boss" ? 220 : 110);
      this.#xpOrbs.push({
        x: enemy.x, y: enemy.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        value: drop.value, phase: Math.random() * Math.PI * 2, pulled: false, collected: false,
      });
    }
    // Muitas bolinhas no chão: junta as mais antigas para não pesar.
    while (this.#xpOrbs.length > MAX_ORBS) {
      const oldest = this.#xpOrbs.shift();
      const next = this.#xpOrbs[0];
      if (next) next.value += oldest.value;
    }
  }

  #updateExperienceOrbs(players, deltaTime) {
    const vacuum = this.#director.phase === "break";
    for (const orb of this.#xpOrbs) {
      if (orb.collected) continue;
      orb.phase += deltaTime * 4;
      const player = nearestPlayer(orb, players);
      const distance = player ? Math.hypot(player.x - orb.x, player.y - orb.y) : Infinity;
      if (player && (vacuum || orb.pulled || distance <= MAGNET_RADIUS * (player.magnetMultiplier ?? 1))) {
        orb.pulled = true;
        orb.pullSpeed = Math.min(vacuum ? 900 : 640, (orb.pullSpeed ?? 160) + deltaTime * 900);
        const step = Math.min(distance, orb.pullSpeed * deltaTime);
        orb.x += ((player.x - orb.x) / Math.max(0.001, distance)) * step;
        orb.y += ((player.y - orb.y) / Math.max(0.001, distance)) * step;
      } else {
        orb.x += orb.vx * deltaTime;
        orb.y += orb.vy * deltaTime;
        const drag = Math.exp(-5 * deltaTime);
        orb.vx *= drag;
        orb.vy *= drag;
      }
      // A experiência é do esquadrão: qualquer operador pode recolher a bolinha.
      if (!player || Math.hypot(player.x - orb.x, player.y - orb.y) > player.radius + COLLECT_RADIUS) continue;
      orb.collected = true;
      if (player.orbHeal > 0) player.heal?.(player.orbHeal);
      this.#experience += orb.value * this.#mapMultiplier * (player.xpGain ?? 1);
      while (this.#experience >= this.#xpToNext) {
        this.#experience -= this.#xpToNext;
        this.#level += 1;
        this.#xpToNext = 10 + this.#level * 5;
        this.#pendingLevelUps += 1;
        this.#levelUpTimer = LEVEL_UP_BANNER;
      }
    }
    this.#xpOrbs = this.#xpOrbs.filter((orb) => !orb.collected);
  }

  // Ímã Total: todas as bolinhas do mapa passam a voar até o operador mais próximo.
  attractAllOrbs() {
    for (const orb of this.#xpOrbs) orb.pulled = true;
  }

  // Quantos níveis foram ganhos desde a última consulta (o Game aplica a cura).
  takeLevelUps() {
    const count = this.#pendingLevelUps;
    this.#pendingLevelUps = 0;
    return count;
  }

  #spawnBoss(players, world) {
    const corners = [{ x: 140, y: 140 }, { x: world.width - 140, y: 140 }, { x: 140, y: world.height - 140 }, { x: world.width - 140, y: world.height - 140 }];
    const spawnPoint = corners.sort((a, b) => distanceToNearest(b, players) - distanceToNearest(a, players))[0];
    const boss = this.spawn("boss", spawnPoint.x, spawnPoint.y);
    if (!boss) return;
    const tier = bossNumber(this.wave) - 1;
    boss.maxHealth *= 1 + tier * BOSS_HEALTH_STEP;
    boss.health = boss.maxHealth;
    boss.damage *= 1 + tier * BOSS_DAMAGE_STEP;
    boss.damageMultiplier *= 1 + tier * BOSS_DAMAGE_STEP;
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

  // Bolinha pequena de experiência: núcleo claro, halo suave e um leve flutuar.
  #renderOrb(ctx, orb) {
    const big = orb.value >= 2.5;
    const mid = orb.value >= 1.5;
    const color = big ? "255, 208, 112" : mid ? "126, 240, 176" : "120, 236, 255";
    const size = big ? 3.5 : mid ? 3 : 2.5;
    const bob = orb.pulled ? 0 : Math.sin(orb.phase) * 1.5;
    const x = orb.x;
    const y = orb.y + bob;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = `rgba(${color}, ${0.18 + Math.sin(orb.phase * 1.3) * 0.06})`;
    ctx.beginPath(); ctx.arc(x, y, size * 3.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = `rgba(${color}, .55)`;
    ctx.beginPath(); ctx.arc(x, y, size * 1.7, 0, Math.PI * 2); ctx.fill();
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "rgba(4, 10, 20, .55)";
    ctx.beginPath(); ctx.arc(x, y, size + 1, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = `rgb(${color})`;
    ctx.beginPath(); ctx.arc(x, y, size, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgba(255, 255, 255, .9)";
    ctx.fillRect(x - size * 0.45, y - size * 0.55, size * 0.6, size * 0.6);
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
    for (const orb of this.#xpOrbs) this.#renderOrb(ctx, orb);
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
      o: this.#xpOrbs.map((orb) => [Math.round(orb.x), Math.round(orb.y), orb.value, orb.pulled ? 1 : 0]),
      k: this.#kills,
      el: Math.round(this.#elapsed * 100) / 100,
      an: Math.round(this.#announcementTimer * 100) / 100,
      xp: [Math.round(this.#experience * 100) / 100, this.#level, this.#xpToNext, Math.round(this.#levelUpTimer * 100) / 100],
      wv: this.#waveWire(),
      hc: Enemy.hitCount,
    };
  }

  // Convidado: reconstrói a cena a partir do snapshot, reaproveitando os inimigos já criados.
  applyNetState(state) {
    if (!state || !Array.isArray(state.e)) return;
    if (Number.isFinite(state.hc)) this.#netHits = state.hc;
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
    this.#xpOrbs = (Array.isArray(state.o) ? state.o : []).map(([x, y, value, pulled], index) => ({
      x: Number(x) || 0, y: Number(y) || 0, value: Number(value) || 1, pulled: pulled === 1, phase: previousOrbs[index]?.phase ?? 0, collected: false,
    }));
    this.#kills = Number(state.k) || 0;
    this.#elapsed = Math.max(0, Number(state.el) || 0);
    this.#announcementTimer = Math.max(0, Number(state.an) || 0);
    if (Array.isArray(state.xp)) {
      this.#experience = Number(state.xp[0]) || 0;
      this.#level = Number(state.xp[1]) || 1;
      this.#xpToNext = Number(state.xp[2]) || 10;
      this.#levelUpTimer = Math.max(0, Number(state.xp[3]) || 0);
    }
    if (Array.isArray(state.wv)) {
      const [wave, phase, timeLeft, remaining, quota] = state.wv;
      this.#net = {
        wave: Math.max(1, Math.min(MAX_WAVES, Number(wave) || 1)),
        phase: WAVE_PHASES[phase] ?? "combat",
        timeLeft: Math.max(0, Number(timeLeft) || 0),
        remaining: Math.max(0, Number(remaining) || 0),
        quota: Math.max(1, Number(quota) || 1),
      };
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
    this.#levelUpTimer = Math.max(0, this.#levelUpTimer - deltaTime);
    if (this.#net) this.#net.timeLeft = Math.max(0, this.#net.timeLeft - deltaTime);
  }

  #waveWire() {
    const info = this.waveInfo;
    return [info.wave, WAVE_PHASES.indexOf(info.phase), Math.round(info.timeLeft * 10) / 10, info.remaining, info.quota];
  }

  // Tudo que o HUD precisa saber sobre a wave atual (no convidado, vem da rede).
  get waveInfo() {
    const base = this.#net ?? {
      wave: this.#director.wave,
      phase: this.#director.phase,
      timeLeft: this.#director.timeLeft,
      remaining: this.#director.remaining(this.#enemies.filter((enemy) => !enemy.dead && !enemy.removed && !enemy.isAlly && enemy.type !== "boss").length),
      quota: this.#director.plan.quota,
    };
    const boss = this.#enemies.find((enemy) => enemy.type === "boss" && !enemy.dead && !enemy.removed);
    return {
      ...base,
      bossWave: isBossWave(base.wave),
      bossTitle: bossTitle(base.wave),
      boss: boss ? { health: boss.health, maxHealth: boss.maxHealth, phaseTwo: boss.phaseTwo } : null,
      maxWaves: MAX_WAVES,
    };
  }

  get targets() { return this.#enemies.filter((enemy) => !enemy.dead && !enemy.removed && !enemy.isAlly); }
  get allTargets() { return this.#enemies.filter((enemy) => !enemy.dead && !enemy.removed); }
  get count() { return this.#enemies.length; }
  get experienceSnapshot() { return { experience: this.#experience, level: this.#level, xpToNext: this.#xpToNext, wave: this.wave, kills: this.#kills }; }
  get experienceState() { return { current: Math.floor(this.#experience), required: this.#xpToNext, level: this.#level, multiplier: this.#mapMultiplier, orbs: this.#xpOrbs.length, levelUpTimer: this.#levelUpTimer }; }
  get level() { return this.#level; }
  restoreExperience(snapshot) {
    if (!snapshot || !Number.isFinite(snapshot.experience) || !Number.isFinite(snapshot.level) || !Number.isFinite(snapshot.xpToNext)) return false;
    this.#experience = Math.max(0, snapshot.experience);
    this.#level = Math.max(1, Math.floor(snapshot.level));
    this.#xpToNext = Math.max(1, snapshot.xpToNext);
    // Partida salva: volta para o começo da wave em que parou.
    if (Number.isFinite(snapshot.wave)) this.#director.begin(snapshot.wave);
    if (Number.isFinite(snapshot.kills)) this.#kills = Math.max(0, Math.floor(snapshot.kills));
    while (this.#experience >= this.#xpToNext) {
      this.#experience -= this.#xpToNext;
      this.#level += 1;
      this.#xpToNext = 10 + this.#level * 5;
    }
    return true;
  }
  get kills() { return this.#kills; }
  get hitCount() { return this.#netHits ?? Enemy.hitCount; }
  get elapsed() { return this.#elapsed; }
  get wave() { return this.#net?.wave ?? this.#director.wave; }
  get waveTimeRemaining() { return this.waveInfo.timeLeft; }
  get announcementRemaining() { return this.#announcementTimer; }
}
