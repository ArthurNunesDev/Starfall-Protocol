import { Progress } from "./Progress.js";
import { Enemy } from "./Enemy.js";
import { drawXpGem } from "./xpGems.js";
import { seedFrom } from "./fx.js";
import { drawCore, drawDropMarker, drawDropStreak, drawImpact, inView } from "./enemyDrops.js";
import { WaveDirector, WAVE_PHASES, bossNumber, bossTitle, isBossWave, pickEnemyType, MAX_WAVES } from "./WaveDirector.js";
import { HazardField } from "./hazards.js";
import { POTION_LIFE, drawPotion, drawPotionBeam, randomPotion } from "./potions.js";
import { BOSS_ROSTER, bossIndex, runSpecialSkills } from "./bosses.js";

// Spawn pelo mapa inteiro: cada inimigo cai do céu num ponto sorteado.
//   anel: logo fora da tela, em volta de um operador (cerca o esquadrão)
//   perto: a uma distância segura, à vista (dá tempo de reagir ao aviso)
//   mapa: qualquer lugar da arena (inimigos vindo de todos os lados)
// Nada cai a menos de SAFE_RADIUS de um operador.
const SPAWN_MODES = Object.freeze([
  { mode: "ring", weight: 0.4, min: 620, max: 960 },
  { mode: "near", weight: 0.25, min: 300, max: 560 },
  { mode: "map", weight: 0.35 },
]);
const SAFE_RADIUS = 260;
const EDGE = 60;
const DROP_TIME = 0.95;
const HORDE_DROP_TIME = 1.7;
const HORDE_DISTANCE = [430, 820];
const IMPACT_TIME = 0.42;
const LANDING_STUN = 0.35;
const HORDE_MARKER_TIME = 3.2;
// Distância em que o caminho é recalculado a cada quadro (longe, a cada poucos quadros).
const PATH_NEAR = 220;
const PATH_MID = 600;
// Inimigos não se empilham: empurrão suave entre vizinhos.
const SEPARATION_CELL = 56;
const SEPARATION_STRENGTH = 0.35;
// No co-op, o convidado só recebe inimigos até esta distância dele.
const NET_RADIUS = 1500;
// Elites (a partir da wave 3) e o Núcleo Estelar que eles soltam: recolher um
// núcleo dá um punhado de experiência para quem recolheu (aprimoramento só vem
// de subir de nível).
const ELITE_FROM_WAVE = 3;
const coreExperience = (wave) => 15 + 3 * Math.max(1, wave);
const CORE_MAGNET = 170;
const CORE_HEAL = 2;
// Poções: raras (a primeira entre 35 e 60 s, depois a cada 55–95 s), no máximo
// duas no mapa ao mesmo tempo.
const POTION_FIRST = [35, 60];
const POTION_EVERY = [55, 95];
const POTION_MAX = 2;
const POTION_PICKUP = 20;

export { xpForLevel } from "./Progress.js";

// Experiência: cada inimigo solta bolinhas pequenas que o operador recolhe.
// Perto do operador elas são puxadas (ímã); no intervalo entre waves, todas vêm sozinhas.
const XP_DROPS = Object.freeze({
  brute: { count: 1, value: 1 },
  spitter: { count: 2, value: 1.5 },
  crawler: { count: 3, value: 2 },
  bloater: { count: 4, value: 2.5 },
  boss: { count: 16, value: 3 },
  mite: { count: 1, value: 0.5 },
  sentinel: { count: 2, value: 1.5 },
  mortar: { count: 3, value: 2 },
  symbiote: { count: 3, value: 2 },
  stalker: { count: 3, value: 2 },
  slime: { count: 1, value: 1 },
});
// Ácaros chegam em bando (por queda) e a Gosma se divide ao morrer.
const MITE_PACK = (wave) => 3 + Math.min(3, Math.floor(wave / 10));
const FX_MAX = 40;
const MAGNET_RADIUS = 115;
const COLLECT_RADIUS = 10;
const MAX_ORBS = 260;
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
  #kills = 0;
  #onEnemyDefeated;
  #mapMultiplier;
  #xpOrbs = [];
  // Experiência de quem joga nesta tela (no solo, o operador; no co-op, o
  // anfitrião). Os convidados têm a própria, presa ao Player (player.progress).
  #progress = new Progress();
  #obstacles = null;
  // Inimigos caindo do céu (ainda não chegaram), impactos e hordas avisadas.
  #drops = [];
  #impacts = [];
  #hordeMarkers = [];
  #hordes = 0;
  #nextDropId = 1;
  #landedIds = new Set();
  #cores = [];
  // Golpes marcados no chão (chefes e elites) e o nome do golpe que o chefe está soltando.
  #hazards = new HazardField();
  #bossCast = null;
  #potions = [];
  #potionTimer = POTION_FIRST[0] + Math.random() * (POTION_FIRST[1] - POTION_FIRST[0]);
  #potionPickups = [];
  #potionsSpawned = 0;
  #nextPotionId = 1;
  #coresCollected = 0;
  // Bombas do Morteiro voando e pulsos de cura do Simbionte (só desenho).
  #fx = [];

  constructor(assets, onEnemyDefeated = null, mapMultiplier = 1) {
    this.#assets = assets;
    this.#onEnemyDefeated = typeof onEnemyDefeated === "function" ? onEnemyDefeated : null;
    this.#mapMultiplier = Number.isFinite(mapMultiplier) ? Math.max(1, mapMultiplier) : 1;
  }

  // Estruturas sólidas do mapa (ou null): rotas, linha de visão e colisão.
  setObstacles(obstacles) { this.#obstacles = obstacles ?? null; }
  // Corpos sólidos que não são estruturas (o Bradley): inimigos não entram neles.
  #blockers = [];
  setBlockers(list) { this.#blockers = Array.isArray(list) ? list : []; }
  // Fumaça do Bradley: projéteis inimigos dentro do círculo somem.
  // Apaga projéteis inimigos num raio; devolve quantos sumiram.
  clearProjectilesIn(x, y, radius) {
    let cleared = 0;
    for (const projectile of this.#projectiles) {
      if (!projectile.reflected && projectile.life > 0 && Math.hypot(projectile.x - x, projectile.y - y) <= radius) { projectile.life = 0; cleared += 1; }
    }
    return cleared;
  }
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
    this.#progress.update(deltaTime);

    const hostiles = this.#enemies.filter((enemy) => !enemy.dead && !enemy.removed && !enemy.isAlly);
    const actions = this.#director.update(deltaTime, {
      alive: hostiles.filter((enemy) => enemy.type !== "boss").length + this.#drops.length,
      bossAlive: hostiles.some((enemy) => enemy.type === "boss"),
    });
    if (actions.waveStarted) this.#announcementTimer = 3;
    if (actions.spawnBoss) this.#spawnBoss(players, world);
    // A leva de abertura cai aos poucos ao longo de ~1,5 s, não toda no mesmo quadro.
    const spread = actions.spawn > 6 ? 1.5 : 0.35;
    for (let i = 0; i < actions.spawn; i += 1) this.#queueDrop(players, world, pickEnemyType(this.wave), Math.random() * spread);
    if (actions.horde > 0) this.#queueHorde(players, world, actions.horde);
    this.#updateDrops(deltaTime);

    for (const enemy of this.#enemies) {
      if (enemy.isAlly && !enemy.dead) {
        enemy.allyTimer = Math.max(0, enemy.allyTimer - deltaTime);
        if (enemy.allyTimer <= 0) {
          // Reanimado: o tempo acabou e ele se desfaz (sem experiência).
          if (enemy.summoned && enemy.type !== "bloater") {
            enemy.dead = true; enemy.removed = true; enemy.defeatReported = true; enemy.killCounted = true;
            this.#addImpact(enemy.x, enemy.y, false);
            continue;
          }
          if (enemy.type === "bloater") {
            if (enemy.summoned) { enemy.defeatReported = true; enemy.killCounted = true; }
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
      if (enemy.flying) { enemy.lineOfSight = true; enemy.pathDirection = null; }
      else if (this.#obstacles && !enemy.dead) {
        // Com muitos inimigos, quem está longe recalcula a rota a cada poucos quadros.
        enemy.pathTimer = (enemy.pathTimer ?? 0) - deltaTime;
        if (enemy.pathTimer <= 0 || taunted) {
          const distance = Math.hypot(target.x - enemy.x, target.y - enemy.y);
          enemy.pathTimer = distance < PATH_NEAR ? 0 : distance < PATH_MID ? 0.08 : 0.2 + Math.random() * 0.1;
          enemy.lineOfSight = this.#obstacles.lineClear(enemy, target, 4);
          enemy.pathDirection = taunted ? null : this.#obstacles.steer(enemy, target, enemy.radius);
        }
      }
      if (enemy.dash) this.#advanceDash(enemy, deltaTime, world);
      else if ((enemy.type === "boss" || enemy.elite) && !enemy.dead) {
        const cast = runSpecialSkills(enemy, deltaTime, {
          target, world,
          add: (spec) => this.#hazards.add(spec),
          summon: (type, point) => this.#queueDropAt(type, point, world),
        });
        if (cast) this.#bossCast = { name: cast, timer: 2.4 };
      }
      for (const event of enemy.update(target, deltaTime, world)) this.#handleEnemyEvent(event, players, world);
      if (this.#obstacles && !enemy.dead && !enemy.flying) this.#obstacles.resolveCircle(enemy, enemy.radius * 0.8);
    }
    this.#separate(world);
    this.#hazards.update(deltaTime, players, (hazard) => this.#onHazardStrike(hazard));
    this.#updatePotions(deltaTime, players, world);
    if (this.#bossCast) { this.#bossCast.timer -= deltaTime; if (this.#bossCast.timer <= 0) this.#bossCast = null; }

    for (const enemy of this.#enemies) {
      // #reportDefeat marca o inimigo; marcar antes aqui impedia as bolinhas de XP de cair.
      if (enemy.dead && !enemy.defeatReported) this.#reportDefeat(enemy);
    }
    this.#updateExperienceOrbs(players, deltaTime);
    this.#updateProjectiles(players, deltaTime, worldEffects);
    this.#ageFx(deltaTime);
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
    if (enemy.summoned) return;
    if (enemy.type === "slime") this.#splitSlime(enemy);
    this.#dropExperience(enemy);
    if (enemy.elite) this.#cores.push({ x: enemy.x, y: enemy.y, vx: (Math.random() - 0.5) * 120, vy: -60 - Math.random() * 60, phase: Math.random() * 6, pulled: false });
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
      // A experiência é individual: vai para quem recolheu a bolinha.
      if (!player || Math.hypot(player.x - orb.x, player.y - orb.y) > player.radius + COLLECT_RADIUS) continue;
      orb.collected = true;
      if (player.orbHeal > 0) player.heal?.(player.orbHeal);
      (player.progress ?? this.#progress).add(orb.value * this.#mapMultiplier * (player.xpGain ?? 1));
    }
    this.#xpOrbs = this.#xpOrbs.filter((orb) => !orb.collected);
    this.#updateCores(players, deltaTime, vacuum);
  }

  // Núcleo Estelar: puxado de mais longe, cura um pouco e dá experiência a quem pegou.
  #updateCores(players, deltaTime, vacuum) {
    if (!this.#cores.length) return;
    for (const core of this.#cores) {
      core.phase += deltaTime * 3;
      const player = nearestPlayer(core, players);
      const distance = player ? Math.hypot(player.x - core.x, player.y - core.y) : Infinity;
      if (player && (vacuum || core.pulled || distance <= CORE_MAGNET * (player.magnetMultiplier ?? 1))) {
        core.pulled = true;
        core.pullSpeed = Math.min(700, (core.pullSpeed ?? 120) + deltaTime * 700);
        const step = Math.min(distance, core.pullSpeed * deltaTime);
        core.x += ((player.x - core.x) / Math.max(0.001, distance)) * step;
        core.y += ((player.y - core.y) / Math.max(0.001, distance)) * step;
      } else {
        core.x += core.vx * deltaTime; core.y += core.vy * deltaTime;
        const drag = Math.exp(-4 * deltaTime); core.vx *= drag; core.vy *= drag;
      }
      if (!player || Math.hypot(player.x - core.x, player.y - core.y) > player.radius + 14) continue;
      core.collected = true;
      player.heal?.(CORE_HEAL);
      (player.progress ?? this.#progress).add(coreExperience(this.wave) * this.#mapMultiplier * (player.xpGain ?? 1));
      this.#coresCollected += 1;
    }
    this.#cores = this.#cores.filter((core) => !core.collected);
  }

  // Reanimação: um inimigo abatido volta como aliado temporário.
  raiseAlly(enemy, duration = 10) {
    if (!enemy || enemy.type === "boss" || enemy.summoned) return null;
    const ally = this.spawn(enemy.type, enemy.x, enemy.y);
    if (!ally) return null;
    ally.summoned = true;
    ally.convertToAlly(duration);
    ally.health = ally.maxHealth * 0.6;
    this.#addImpact(enemy.x, enemy.y, false);
    return ally;
  }

  // Ímã Total: todas as bolinhas do mapa passam a voar até o operador mais próximo.
  attractAllOrbs() {
    for (const orb of this.#xpOrbs) orb.pulled = true;
  }

  // Quantos níveis foram ganhos desde a última consulta (o Game aplica a cura).
  takeLevelUps() {
    return this.#progress.takeLevelUps();
  }

  #spawnBoss(players, world) {
    const corners = [{ x: 140, y: 140 }, { x: world.width - 140, y: 140 }, { x: 140, y: world.height - 140 }, { x: world.width - 140, y: world.height - 140 }];
    const spawnPoint = corners.sort((a, b) => distanceToNearest(b, players) - distanceToNearest(a, players))[0];
    const boss = this.spawn("boss", spawnPoint.x, spawnPoint.y);
    if (!boss) return;
    boss.setVariant(bossIndex(this.wave));
    boss.skillTimer = 3.5;
    const tier = bossNumber(this.wave) - 1;
    boss.maxHealth *= 1 + tier * BOSS_HEALTH_STEP;
    boss.health = boss.maxHealth;
    boss.damage *= 1 + tier * BOSS_DAMAGE_STEP;
    boss.damageMultiplier *= 1 + tier * BOSS_DAMAGE_STEP;
    this.#addImpact(boss.x, boss.y, true);
  }

  // Ponto livre para um inimigo cair, longe o bastante dos operadores.
  #findDropPoint(players, world, mode, min = 0, max = 0, anchor = null) {
    for (let attempt = 0; attempt < 12; attempt += 1) {
      let x; let y;
      if (mode === "map") {
        x = EDGE + Math.random() * (world.width - EDGE * 2);
        y = EDGE + Math.random() * (world.height - EDGE * 2);
      } else {
        const origin = anchor ?? players[Math.floor(Math.random() * players.length)];
        const angle = Math.random() * Math.PI * 2;
        const distance = min + Math.random() * (max - min);
        x = origin.x + Math.cos(angle) * distance;
        y = origin.y + Math.sin(angle) * distance;
        if (x < EDGE || y < EDGE || x > world.width - EDGE || y > world.height - EDGE) continue;
      }
      if (distanceToNearest({ x, y }, players) < SAFE_RADIUS) continue;
      if (this.#obstacles && (this.#obstacles.pointBlocked(x, y) || !this.#obstacles.reachable(x, y))) continue;
      return { x, y };
    }
    // Sem ponto bom (mapa pequeno, operador num canto): qualquer lugar longe do esquadrão.
    if (mode !== "map") return this.#findDropPoint(players, world, "map");
    const far = [{ x: EDGE * 2, y: EDGE * 2 }, { x: world.width - EDGE * 2, y: EDGE * 2 }, { x: EDGE * 2, y: world.height - EDGE * 2 }, { x: world.width - EDGE * 2, y: world.height - EDGE * 2 }]
      .sort((a, b) => distanceToNearest(b, players) - distanceToNearest(a, players))[0];
    return { x: far.x + (Math.random() - 0.5) * 120, y: far.y + (Math.random() - 0.5) * 120 };
  }

  #pickMode() {
    let roll = Math.random();
    for (const option of SPAWN_MODES) {
      roll -= option.weight;
      if (roll <= 0) return option;
    }
    return SPAWN_MODES[SPAWN_MODES.length - 1];
  }

  // Marca o ponto no chão; o inimigo só aparece quando a "estrela" cai.
  #queueDrop(players, world, type, delay = 0) {
    const option = this.#pickMode();
    const point = this.#findDropPoint(players, world, option.mode, option.min, option.max);
    const elite = this.wave >= ELITE_FROM_WAVE && type !== "boss" && Math.random() < Math.min(0.06, 0.022 + this.wave * 0.0012);
    this.#drops.push({ id: this.#nextDropId++, type, x: point.x, y: point.y, timer: DROP_TIME + delay, duration: DROP_TIME + delay, horde: false, elite });
    // Ácaro: o bando cai junto, em volta do mesmo ponto.
    if (type === "mite") {
      for (let i = 0; i < MITE_PACK(this.wave); i += 1) {
        const angle = Math.random() * Math.PI * 2; const distance = 18 + Math.random() * 30;
        const x = Math.max(EDGE, Math.min(world.width - EDGE, point.x + Math.cos(angle) * distance));
        const y = Math.max(EDGE, Math.min(world.height - EDGE, point.y + Math.sin(angle) * distance));
        const timer = DROP_TIME + delay + Math.random() * 0.25;
        this.#drops.push({ id: this.#nextDropId++, type, x, y, timer, duration: timer, horde: false, elite: false });
      }
    }
  }

  // Gosma: ao morrer, nascem duas menores (até a terceira geração).
  #splitSlime(enemy) {
    if (enemy.isAlly || (enemy.generation ?? 0) >= 2 || !this.#assets?.slime) return;
    for (const side of [-1, 1]) {
      const child = new Enemy("slime", enemy.x + side * 14, enemy.y + (Math.random() - 0.5) * 8, this.#assets, this.wave, this.#mapMultiplier);
      child.setGeneration(enemy.generation + 1);
      child.applyStun(0.3);
      this.#obstacles?.resolveCircle(child, child.radius);
      this.#enemies.push(child);
    }
    this.#addImpact(enemy.x, enemy.y, false);
  }

  // Horda: um grupo grande cai junto, num círculo, com aviso maior.
  #queueHorde(players, world, count) {
    const anchor = players[Math.floor(Math.random() * players.length)];
    const center = this.#findDropPoint(players, world, "ring", HORDE_DISTANCE[0], HORDE_DISTANCE[1], anchor);
    const spread = 34 + Math.sqrt(count) * 16;
    // Hordas são principalmente de Brutes, com alguns do tipo da wave.
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const distance = spread * Math.sqrt(Math.random());
      let x = Math.max(EDGE, Math.min(world.width - EDGE, center.x + Math.cos(angle) * distance));
      let y = Math.max(EDGE, Math.min(world.height - EDGE, center.y + Math.sin(angle) * distance * 0.8));
      if (this.#obstacles?.pointBlocked(x, y)) { x = center.x; y = center.y; }
      const type = Math.random() < 0.7 ? "brute" : pickEnemyType(this.wave);
      const duration = HORDE_DROP_TIME + Math.random() * 0.5;
      this.#drops.push({ id: this.#nextDropId++, type, x, y, timer: duration, duration, horde: true });
    }
    this.#hordes += 1;
    this.#hordeMarkers.push({ x: center.x, y: center.y, timer: HORDE_MARKER_TIME });
  }

  #updateDrops(deltaTime) {
    for (const drop of this.#drops) {
      drop.timer -= deltaTime;
      if (drop.timer > 0) continue;
      const enemy = this.spawn(drop.type, drop.x, drop.y);
      if (drop.elite) enemy?.makeElite();
      enemy?.applyStun(LANDING_STUN);
      this.#addImpact(drop.x, drop.y, drop.horde);
    }
    this.#drops = this.#drops.filter((drop) => drop.timer > 0);
    this.#ageEffects(deltaTime);
  }

  #ageEffects(deltaTime) {
    for (const impact of this.#impacts) impact.age += deltaTime;
    this.#impacts = this.#impacts.filter((impact) => impact.age < impact.duration);
    for (const marker of this.#hordeMarkers) marker.timer -= deltaTime;
    this.#hordeMarkers = this.#hordeMarkers.filter((marker) => marker.timer > 0);
  }

  #addImpact(x, y, horde) {
    this.#impacts.push({ x, y, horde, age: 0, duration: IMPACT_TIME, seed: seedFrom(x, y, this.#impacts.length) });
    if (this.#impacts.length > 60) this.#impacts.shift();
  }

  // Poções: nascem raramente num ponto livre do mapa; quem passa por cima bebe.
  #updatePotions(deltaTime, players, world) {
    this.#potionTimer -= deltaTime;
    if (this.#potionTimer <= 0) {
      this.#potionTimer = POTION_EVERY[0] + Math.random() * (POTION_EVERY[1] - POTION_EVERY[0]);
      if (this.#potions.length < POTION_MAX) {
        const point = this.#findDropPoint(players, world, "map");
        this.#potions.push({ id: this.#nextPotionId++, x: point.x, y: point.y, life: POTION_LIFE, seed: Math.random() * 10 });
        this.#potionsSpawned += 1;
      }
    }
    for (const potion of this.#potions) {
      potion.life -= deltaTime;
      if (potion.life <= 0) continue;
      const player = players.find((candidate) => candidate.health > 0
        && Math.hypot(candidate.x - potion.x, candidate.y - potion.y) <= (candidate.radius ?? 15) + POTION_PICKUP);
      if (!player) continue;
      potion.life = 0;
      this.#potionPickups.push({ player, id: randomPotion().id });
      this.#addImpact(potion.x, potion.y, false);
    }
    this.#potions = this.#potions.filter((potion) => potion.life > 0);
  }

  // Quem bebeu o quê desde a última consulta (o Game aplica o efeito).
  takePotionPickups() {
    const list = this.#potionPickups;
    this.#potionPickups = [];
    return list;
  }

  get potions() { return this.#potions; }

  // Coloca uma poção num ponto (usado nos testes e por eventos especiais).
  spawnPotionAt(x, y) {
    this.#potions.push({ id: this.#nextPotionId++, x, y, life: POTION_LIFE, seed: Math.random() * 10 });
    this.#potionsSpawned += 1;
  }

  // Inimigo extra pedido por um golpe do chefe (cai do céu perto dele).
  #queueDropAt(type, point, world) {
    const x = Math.max(EDGE, Math.min(world.width - EDGE, point.x));
    const y = Math.max(EDGE, Math.min(world.height - EDGE, point.y));
    if (this.#obstacles?.pointBlocked(x, y)) return;
    const duration = DROP_TIME + Math.random() * 0.4;
    this.#drops.push({ id: this.#nextDropId++, type, x, y, timer: duration, duration, horde: true, elite: false });
  }

  // Golpe marcado chegou: investida e salto movem quem soltou o golpe.
  #onHazardStrike(hazard) {
    const owner = hazard.owner;
    if (!owner || owner.dead || owner.removed) return;
    if (hazard.onStrike === "dash") {
      owner.dash = { x0: owner.x, y0: owner.y, x1: hazard.endX, y1: hazard.endY, t: 0, duration: 0.28 };
      owner.castLock = Math.max(owner.castLock, 0.32);
    } else if (hazard.onStrike === "blink") {
      owner.x = hazard.x; owner.y = hazard.y;
      this.#obstacles?.resolveCircle(owner, owner.radius);
      this.#addImpact(owner.x, owner.y, true);
      // Espreitador: aparece do lado do alvo e ataca na hora.
      if (owner.type === "stalker") { owner.reveal(1.6); owner.attackTimer = 0; owner.castLock = 0; }
    }
  }

  #advanceDash(enemy, deltaTime, world) {
    const dash = enemy.dash;
    dash.t += deltaTime;
    const progress = Math.min(1, dash.t / dash.duration);
    enemy.x = Math.max(enemy.radius, Math.min(world.width - enemy.radius, dash.x0 + (dash.x1 - dash.x0) * progress));
    enemy.y = Math.max(enemy.radius, Math.min(world.height - enemy.radius, dash.y0 + (dash.y1 - dash.y0) * progress));
    if (progress >= 1) {
      enemy.dash = null;
      this.#addImpact(enemy.x, enemy.y, true);
    }
  }

  // Empurra vizinhos que se sobrepõem (grade espacial; custo linear).
  #separate(world) {
    const list = this.#enemies.filter((enemy) => !enemy.dead && !enemy.removed && !enemy.exploding);
    this.#pushOutOfBlockers(list);
    if (list.length < 2) return;
    const grid = new Map();
    list.forEach((enemy, index) => {
      enemy.separationIndex = index;
      const key = Math.floor(enemy.x / SEPARATION_CELL) * 4096 + Math.floor(enemy.y / SEPARATION_CELL);
      const bucket = grid.get(key);
      if (bucket) bucket.push(enemy); else grid.set(key, [enemy]);
    });
    for (const enemy of list) {
      const column = Math.floor(enemy.x / SEPARATION_CELL);
      const row = Math.floor(enemy.y / SEPARATION_CELL);
      for (let dc = -1; dc <= 1; dc += 1) {
        for (let dr = -1; dr <= 1; dr += 1) {
          const bucket = grid.get((column + dc) * 4096 + row + dr);
          if (!bucket) continue;
          for (const other of bucket) {
            if (other.separationIndex <= enemy.separationIndex) continue;
            const dx = other.x - enemy.x; const dy = other.y - enemy.y;
            const minimum = (enemy.radius + other.radius) * 0.72;
            const distanceSquared = dx * dx + dy * dy;
            if (distanceSquared >= minimum * minimum) continue;
            const distance = Math.sqrt(distanceSquared) || 0.01;
            const nx = distanceSquared > 0.0001 ? dx / distance : Math.cos(enemy.separationIndex);
            const ny = distanceSquared > 0.0001 ? dy / distance : Math.sin(enemy.separationIndex);
            const push = (minimum - distance) * SEPARATION_STRENGTH;
            // O chefe quase não é empurrado; os pequenos abrem espaço para ele.
            const massA = enemy.type === "boss" ? 8 : enemy.radius;
            const massB = other.type === "boss" ? 8 : other.radius;
            const shareA = enemy.type === "boss" ? 0.05 : massB / (massA + massB);
            const shareB = other.type === "boss" ? 0.05 : massA / (massA + massB);
            enemy.x -= nx * push * shareA; enemy.y -= ny * push * shareA;
            other.x += nx * push * shareB; other.y += ny * push * shareB;
          }
        }
      }
    }
    for (const enemy of list) {
      enemy.x = Math.max(enemy.radius, Math.min(world.width - enemy.radius, enemy.x));
      enemy.y = Math.max(enemy.radius, Math.min(world.height - enemy.radius, enemy.y));
    }
  }

  #pushOutOfBlockers(list) {
    for (const blocker of this.#blockers) {
      if (blocker.destroyed) continue;
      for (const enemy of list) {
        const dx = enemy.x - blocker.x; const dy = enemy.y - blocker.y;
        const minimum = blocker.radius + enemy.radius * 0.8;
        const distanceSquared = dx * dx + dy * dy;
        if (distanceSquared >= minimum * minimum) continue;
        const distance = Math.sqrt(distanceSquared) || 0.01;
        enemy.x = blocker.x + (distanceSquared > 0.0001 ? dx / distance : 1) * minimum;
        enemy.y = blocker.y + (distanceSquared > 0.0001 ? dy / distance : 0) * minimum;
      }
    }
  }

  #handleEnemyEvent(event, players, world = null) {
    const { enemy, name, targetX, targetY } = event;
    if (name === "hit_start") {
      for (const player of players) {
        const distance = Math.hypot(player.x - enemy.x, player.y - enemy.y);
        if (distance <= enemy.range + player.radius && (enemy.flying || this.#inSight(enemy, player))) player.takeDamage(enemy.damage);
      }
    } else if (name === "aim") {
      // Vigia: linha de laser marcada no chão (para na primeira parede).
      const angle = Math.atan2(targetY - enemy.y, targetX - enemy.x);
      let length = 640;
      if (this.#obstacles) {
        for (let step = 30; step < length; step += 16) {
          if (this.#obstacles.pointBlocked(enemy.x + Math.cos(angle) * step, enemy.y + Math.sin(angle) * step)) { length = step; break; }
        }
      }
      this.#hazards.add({ shape: "line", x: enemy.x, y: enemy.y, angle, length, width: 18, warn: 0.72, damage: enemy.damage, rgb: "255,70,95", owner: enemy });
    } else if (name === "lob") {
      // Morteiro: bomba em arco até onde o alvo está; o círculo avisa a queda.
      const warn = 1.2;
      this.#hazards.add({ shape: "circle", x: targetX, y: targetY, radius: 70, warn, damage: enemy.damage, rgb: "255,150,60", owner: enemy });
      this.#pushFx({ kind: "shell", x0: enemy.x, y0: enemy.y - 24, x1: targetX, y1: targetY, age: 0, duration: warn });
    } else if (name === "mend") {
      // Simbionte: cura e dá casca a quem está em volta.
      const links = [];
      for (const other of this.#enemies) {
        if (other.dead || other.removed || other.isAlly) continue;
        const distance = Math.hypot(other.x - enemy.x, other.y - enemy.y);
        if (distance > 190 + other.radius) continue;
        const share = other === enemy ? 0.05 : other.type === "boss" ? 0.03 : 0.1;
        other.health = Math.min(other.maxHealth, other.health + other.maxHealth * share);
        if (other !== enemy) {
          other.applyArmor(0.35, 3);
          if (links.length < 10) links.push([Math.round(other.x), Math.round(other.y)]);
        }
      }
      this.#pushFx({ kind: "mend", x: enemy.x, y: enemy.y - 10, r: 190, links, age: 0, duration: 0.7 });
    } else if (name === "phase") {
      // Espreitador: marca um ponto atrás do alvo e teleporta para lá.
      const dx = targetX - enemy.x; const dy = targetY - enemy.y; const d = Math.max(1, Math.hypot(dx, dy));
      let x = targetX + dx / d * 60; let y = targetY + dy / d * 60;
      if (world) { x = Math.max(EDGE, Math.min(world.width - EDGE, x)); y = Math.max(EDGE, Math.min(world.height - EDGE, y)); }
      if (this.#obstacles?.pointBlocked(x, y)) { x = targetX - dx / d * 40; y = targetY - dy / d * 40; }
      this.#hazards.add({ shape: "circle", x, y, radius: 30, warn: 0.6, damage: 0, rgb: "170,110,255", owner: enemy, onStrike: "blink" });
      enemy.castLock = 0.62;
      enemy.castAnimation = "roar";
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

  #pushFx(effect) {
    this.#fx.push(effect);
    if (this.#fx.length > FX_MAX) this.#fx.shift();
  }

  #ageFx(deltaTime) {
    for (const effect of this.#fx) effect.age += deltaTime;
    this.#fx = this.#fx.filter((effect) => effect.age < effect.duration);
  }

  // Bomba do Morteiro (arco com sombra) e pulso de cura do Simbionte.
  #renderFx(ctx, view) {
    for (const effect of this.#fx) {
      const t = Math.min(1, effect.age / effect.duration);
      ctx.save();
      if (effect.kind === "shell") {
        const x = effect.x0 + (effect.x1 - effect.x0) * t;
        const ground = effect.y0 + 24 + (effect.y1 - effect.y0 - 24) * t;
        const height = Math.sin(t * Math.PI) * 170 + (1 - t) * 24;
        if (!inView(view, x, ground, 200)) { ctx.restore(); continue; }
        ctx.fillStyle = "rgba(0, 0, 0, 0.3)";
        ctx.beginPath(); ctx.ellipse(x, ground, 6 + t * 4, 2.5 + t, 0, 0, Math.PI * 2); ctx.fill();
        ctx.shadowColor = "#ff9a3d"; ctx.shadowBlur = 12;
        ctx.fillStyle = "#3a3c42";
        ctx.beginPath(); ctx.arc(x, ground - height, 5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#ffb36b";
        ctx.beginPath(); ctx.arc(x - 1.5, ground - height - 1.5, 1.8, 0, Math.PI * 2); ctx.fill();
      } else if (effect.kind === "mend") {
        if (!inView(view, effect.x, effect.y, effect.r + 40)) { ctx.restore(); continue; }
        const fade = 1 - t;
        ctx.strokeStyle = `rgba(120, 255, 170, ${0.7 * fade})`;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(effect.x, effect.y, effect.r * (0.3 + 0.7 * t), 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = `rgba(170, 255, 200, ${0.8 * fade})`;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([3, 4]);
        for (const [x, y] of effect.links ?? []) {
          ctx.beginPath(); ctx.moveTo(effect.x, effect.y); ctx.lineTo(x, y); ctx.stroke();
          ctx.fillStyle = `rgba(160, 255, 190, ${fade})`;
          ctx.font = "700 11px Rajdhani, sans-serif"; ctx.textAlign = "center";
          ctx.fillText("+", x, y - 26 - t * 10);
        }
        ctx.setLineDash([]);
      }
      ctx.restore();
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
  // "view" (opcional) é a área visível: o que está fora dela não é desenhado.
  get renderables() { return this.#enemies.filter((enemy) => !enemy.removed); }
  renderablesIn(view) {
    const list = this.#enemies.filter((enemy) => !enemy.removed && inView(view, enemy.x, enemy.y, enemy.radius + 60));
    Enemy.crowded = list.length > 24;
    return list;
  }

  renderGroundLayer(ctx, view = null) {
    for (const orb of this.#xpOrbs) if (inView(view, orb.x, orb.y, 20)) this.#renderOrb(ctx, orb);
    for (const core of this.#cores) if (inView(view, core.x, core.y, 40)) drawCore(ctx, core);
    for (const potion of this.#potions) if (inView(view, potion.x, potion.y, 40)) drawPotion(ctx, potion, performance.now() / 1000);
    const time = performance.now() / 1000;
    this.#hazards.renderGround(ctx, view, time);
    for (const drop of this.#drops) if (inView(view, drop.x, drop.y, 60)) drawDropMarker(ctx, drop, time);
  }

  renderAirLayer(ctx, view = null) {
    this.#renderFx(ctx, view);
    for (const projectile of this.#projectiles) this.#renderProjectile(ctx, projectile);
    for (const impact of this.#impacts) if (inView(view, impact.x, impact.y, 80)) drawImpact(ctx, impact);
    this.#hazards.renderAir(ctx, view);
    for (const potion of this.#potions) if (inView(view, potion.x, potion.y - 80, 120)) drawPotionBeam(ctx, potion, performance.now() / 1000);
    // O rastro vem de cima e da direita: folga maior para não sumir na borda.
    for (const drop of this.#drops) if (inView(view, drop.x, drop.y - 150, 260)) drawDropStreak(ctx, drop);
  }

  // Hordas avisadas há pouco (para o HUD apontar onde vão cair).
  get hordeMarkers() { return this.#hordeMarkers; }
  get pendingDrops() { return this.#drops.length; }
  get drops() { return this.#drops; }

  // Cristal de experiência (ver xpGems.js).
  #renderOrb(ctx, orb) {
    drawXpGem(ctx, orb);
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

  render(ctx, view = null) {
    this.renderGroundLayer(ctx, view);
    for (const enemy of this.renderablesIn(view)) enemy.render(ctx);
    this.renderAirLayer(ctx, view);
  }

  // Estado enviado do anfitrião para o convidado a cada snapshot.
  get netState() { return this.netStateFor(null); }

  // "viewer": operador do convidado. Inimigos muito longe dele ficam de fora
  // (com o mapa cheio, isso deixa o snapshot bem menor); o chefe vai sempre.
  netStateFor(viewer) {
    const near = (x, y) => !viewer || Math.hypot(x - viewer.x, y - viewer.y) <= NET_RADIUS;
    return {
      e: this.#enemies.filter((enemy) => !enemy.removed && (enemy.type === "boss" || near(enemy.x, enemy.y))).map((enemy) => enemy.netState),
      d: this.#drops.filter((drop) => near(drop.x, drop.y)).map((drop) => [drop.id, Math.round(drop.x), Math.round(drop.y), Math.round(drop.timer * 100) / 100, Math.round(drop.duration * 100) / 100, drop.horde ? 1 : 0, drop.elite ? 1 : 0]),
      cr: this.#cores.map((core) => [Math.round(core.x), Math.round(core.y)]),
      hd: this.#hazards.netState,
      po: this.#potions.map((potion) => [potion.id, Math.round(potion.x), Math.round(potion.y), Math.round(potion.life * 10) / 10]),
      pn: this.#potionsSpawned,
      bc: this.#bossCast ? [this.#bossCast.name, Math.round(this.#bossCast.timer * 10) / 10] : null,
      cc: this.#coresCollected,
      hm: this.#hordeMarkers.map((marker) => [Math.round(marker.x), Math.round(marker.y), Math.round(marker.timer * 10) / 10]),
      hz: this.#hordes,
      p: this.#projectiles.map((projectile) => [
        Math.round(projectile.x), Math.round(projectile.y), Math.round(projectile.vx), Math.round(projectile.vy), projectile.radius,
      ]),
      o: this.#xpOrbs.map((orb) => [Math.round(orb.x), Math.round(orb.y), orb.value, orb.pulled ? 1 : 0]),
      k: this.#kills,
      el: Math.round(this.#elapsed * 100) / 100,
      an: Math.round(this.#announcementTimer * 100) / 100,
      xp: this.#progress.netState,
      wv: this.#waveWire(),
      hc: Enemy.hitCount,
      fx: this.#fx.filter((effect) => effect.kind === "shell" || near(effect.x, effect.y)).map((effect) => effect.kind === "shell"
        ? ["s", Math.round(effect.x0), Math.round(effect.y0), Math.round(effect.x1), Math.round(effect.y1), Math.round(effect.age * 100) / 100, effect.duration]
        : ["m", Math.round(effect.x), Math.round(effect.y), effect.r, Math.round(effect.age * 100) / 100, effect.duration, effect.links]),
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
      trailX: previousOrbs[index]?.trailX, trailY: previousOrbs[index]?.trailY,
    }));
    // Quedas: o convidado anima o aviso e cria o impacto quando o tempo acaba.
    if (Array.isArray(state.d)) {
      // Quedas que sumiram da lista já caíram no anfitrião: mostra o impacto aqui também.
      const incoming = new Set(state.d.map((data) => data?.[0]));
      for (const drop of this.#drops) {
        if (incoming.has(drop.id) || this.#landedIds.has(drop.id)) continue;
        this.#addImpact(drop.x, drop.y, drop.horde);
        this.#landedIds.add(drop.id);
      }
      this.#drops = state.d.filter((data) => Array.isArray(data) && !this.#landedIds.has(data[0])).map(([id, x, y, timer, duration, horde, elite]) => ({
        id, x: Number(x) || 0, y: Number(y) || 0, timer: Math.max(0, Number(timer) || 0), duration: Math.max(0.1, Number(duration) || DROP_TIME), horde: horde === 1, elite: elite === 1,
      }));
    }
    if (Array.isArray(state.cr)) {
      const previous = this.#cores;
      this.#cores = state.cr.map(([x, y], index) => ({ x: Number(x) || 0, y: Number(y) || 0, phase: previous[index]?.phase ?? Math.random() * 6 }));
    }
    if (Number.isFinite(state.cc)) this.#coresCollected = state.cc;
    this.#hazards.applyNetState(state.hd);
    if (Array.isArray(state.fx)) {
      this.#fx = state.fx.filter(Array.isArray).map((data) => data[0] === "s"
        ? { kind: "shell", x0: data[1], y0: data[2], x1: data[3], y1: data[4], age: Number(data[5]) || 0, duration: Number(data[6]) || 1 }
        : { kind: "mend", x: data[1], y: data[2], r: data[3], age: Number(data[4]) || 0, duration: Number(data[5]) || 0.7, links: Array.isArray(data[6]) ? data[6] : [] });
    }
    if (Array.isArray(state.po)) {
      const seeds = new Map(this.#potions.map((potion) => [potion.id, potion.seed]));
      this.#potions = state.po.map(([id, x, y, life]) => ({ id, x: Number(x) || 0, y: Number(y) || 0, life: Number(life) || 0, seed: seeds.get(id) ?? Math.random() * 10 }));
    }
    if (Number.isFinite(state.pn)) this.#potionsSpawned = state.pn;
    this.#bossCast = Array.isArray(state.bc) ? { name: String(state.bc[0]), timer: Number(state.bc[1]) || 0 } : null;
    if (Array.isArray(state.hm)) {
      this.#hordeMarkers = state.hm.map(([x, y, timer]) => ({ x: Number(x) || 0, y: Number(y) || 0, timer: Math.max(0, Number(timer) || 0) }));
    }
    if (Number.isFinite(state.hz)) this.#hordes = state.hz;
    this.#kills = Number(state.k) || 0;
    this.#elapsed = Math.max(0, Number(state.el) || 0);
    this.#announcementTimer = Math.max(0, Number(state.an) || 0);
    if (Array.isArray(state.xp)) this.#progress.applyNetState(state.xp);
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
    for (const core of this.#cores) core.phase += deltaTime * 3;
    this.#hazards.advanceNet(deltaTime);
    this.#ageFx(deltaTime);
    for (const potion of this.#potions) potion.life = Math.max(0, potion.life - deltaTime);
    if (this.#bossCast) this.#bossCast.timer = Math.max(0, this.#bossCast.timer - deltaTime);
    for (const drop of this.#drops) {
      drop.timer -= deltaTime;
      if (drop.timer > 0) continue;
      this.#addImpact(drop.x, drop.y, drop.horde);
      this.#landedIds.add(drop.id);
    }
    this.#drops = this.#drops.filter((drop) => drop.timer > 0);
    if (this.#landedIds.size > 400) this.#landedIds = new Set([...this.#landedIds].slice(-200));
    this.#ageEffects(deltaTime);
    this.#elapsed += deltaTime;
    this.#announcementTimer = Math.max(0, this.#announcementTimer - deltaTime);
    this.#progress.update(deltaTime);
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
      remaining: this.#director.remaining(this.#enemies.filter((enemy) => !enemy.dead && !enemy.removed && !enemy.isAlly && enemy.type !== "boss").length + this.#drops.length),
      quota: this.#director.plan.quota,
    };
    const boss = this.#enemies.find((enemy) => enemy.type === "boss" && !enemy.dead && !enemy.removed);
    return {
      ...base,
      bossWave: isBossWave(base.wave),
      bossTitle: bossTitle(base.wave),
      boss: boss ? {
        health: boss.health, maxHealth: boss.maxHealth, phaseTwo: boss.phaseTwo,
        rgb: BOSS_ROSTER[boss.variant]?.rgb ?? "243,107,117",
        cast: this.#bossCast?.timer > 0 ? this.#bossCast.name : null,
      } : null,
      maxWaves: MAX_WAVES,
      hordes: this.#hordes,
      hordeMarkers: this.#hordeMarkers,
      potionsSpawned: this.#potionsSpawned,
    };
  }

  get targets() { return this.#enemies.filter((enemy) => !enemy.dead && !enemy.removed && !enemy.isAlly); }
  get allTargets() { return this.#enemies.filter((enemy) => !enemy.dead && !enemy.removed); }
  get count() { return this.#enemies.length; }
  get experienceSnapshot() { const p = this.#progress; return { experience: p.experience, level: p.level, xpToNext: p.xpToNext, wave: this.wave, kills: this.#kills }; }
  get experienceState() { return this.experienceStateFor(this.#progress); }
  // Barra de experiência de um operador (cada um tem o próprio nível).
  experienceStateFor(progress) {
    return { current: Math.floor(progress.experience), required: progress.xpToNext, level: progress.level, multiplier: this.#mapMultiplier, orbs: this.#xpOrbs.length, levelUpTimer: progress.levelUpTimer, cores: this.#coresCollected };
  }
  get progress() { return this.#progress; }
  get level() { return this.#progress.level; }
  restoreExperience(snapshot) {
    if (!snapshot || !Number.isFinite(snapshot.experience) || !Number.isFinite(snapshot.level) || !Number.isFinite(snapshot.xpToNext)) return false;
    this.#progress.restore(snapshot);
    // Partida salva: volta para o começo da wave em que parou.
    if (Number.isFinite(snapshot.wave)) this.#director.begin(snapshot.wave);
    if (Number.isFinite(snapshot.kills)) this.#kills = Math.max(0, Math.floor(snapshot.kills));
    return true;
  }
  get kills() { return this.#kills; }
  get hitCount() { return this.#netHits ?? Enemy.hitCount; }
  get elapsed() { return this.#elapsed; }
  get wave() { return this.#net?.wave ?? this.#director.wave; }
  get waveTimeRemaining() { return this.waveInfo.timeLeft; }
  get announcementRemaining() { return this.#announcementTimer; }
}
