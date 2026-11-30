import { toWireList } from "../net/wire.js";
import { weaponEvolution } from "./WeaponEvolution.js";
import { WEAPONS, defaultWeaponFor, weaponById } from "../data/weapons.js";

// Mira pelo cursor: só atira em quem está até ~40° da direção do mouse e
// ajusta o tiro em no máximo ~7° para acertar quem está quase na linha.
const AIM_CONE = 0.7;
const AIM_ASSIST = 0.12;
function normalizeAngle(angle) { return Math.atan2(Math.sin(angle), Math.cos(angle)); }
const TAU = Math.PI * 2;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
// Armas que agem sem precisar de um alvo na mira.
const UNTARGETED = new Set(["aura", "repair", "mines", "turret"]);
// Coisas da arma que ficam com o operador (somem ao trocar de arma ou cair).
const ATTACHED = new Set(["aura", "drone"]);

// Cores de cada arma por estágio de evolução (original, evolução 5, evolução 10).
const TIER_COLORS = Object.freeze({
  "pulse-rifle": [["#58eaff", "#a9f7ff"], ["#7fb8ff", "#ffffff"], ["#ffcf5a", "#fff6d8"]],
  "shock-cannon": [["#ffb14d", "#ffe2b8"], ["#ff7a3d", "#ffd2b0"], ["#ffd36b", "#fff3c8"]],
  "gauss-rifle": [["#b19aff", "#eee6ff"], ["#c58bff", "#ffffff"], ["#e06bff", "#1a0624"]],
  "arc-emitter": [["#65ead8", "#d8fff8"], ["#8af5ff", "#ffffff"], ["#e0a8ff", "#ffffff"]],
  "nano-lance": [["#a3f05c", "#eaffd6"], ["#7dffb0", "#ffffff"], ["#ffe36b", "#fffbe0"]],
  "gravity-grenade": [["#a27bff", "#efe4ff"], ["#c46bff", "#ffffff"], ["#ff6bd6", "#ffe6f6"]],
  "pulse-field": [["#5ef2d0", "#e0fff7"], ["#5fd8ff", "#ffffff"], ["#ffb85a", "#fff3d8"]],
  "orbital-rain": [["#ff9a4d", "#ffe4c8"], ["#ff6b4d", "#ffffff"], ["#ffd84d", "#fffbe0"]],
  "shockwave": [["#8fb8ff", "#e8f0ff"], ["#ffb06b", "#fff0e0"], ["#ff6b6b", "#ffe0e0"]],
  "continuous-laser": [["#ff5a6e", "#ffe0e6"], ["#ff8a5a", "#ffffff"], ["#ffe36b", "#fffbe0"]],
  "electric-arc": [["#7fd8ff", "#e8f9ff"], ["#b48cff", "#ffffff"], ["#ffffff", "#bfe9ff"]],
  "plasma-blade": [["#ff5ad1", "#ffe3f6"], ["#c45aff", "#ffffff"], ["#5affe0", "#e6fffa"]],
  "portable-turret": [["#9ce86b", "#efffe0"], ["#6bdcff", "#ffffff"], ["#ffd36b", "#fff6d8"]],
  "proximity-mine": [["#ffcf4d", "#fff3c8"], ["#ff8f4d", "#ffffff"], ["#ff4d6b", "#ffe0e6"]],
  "repair-drone": [["#7dffb0", "#e6fff0"], ["#a3f05c", "#ffffff"], ["#fff07a", "#fffbe0"]],
});

const GIANTS = new Set(["boss", "crawler", "bloater"]);

export class WeaponSystem {
  #projectiles = [];
  #effects = [];
  #cooldown = 0;
  #onWeaponUnlocked;
  #onEnemyDefeated;
  #unlocked = false;
  #operatorId;
  #echoShot = false;
  #shotCount = 0;
  #level = 0;
  // Arma em uso (troca na escolha de arma depois de um chefe; a evolução fica).
  #weaponId;
  // Coisas que ficam no mapa: granadas, poços, marcas, torretas, minas, ondas.
  #objects = [];
  #beams = [];
  #anchor = { x: 0, y: 0 };
  #lastPos = null;
  #trail = 0;
  // Últimos modificadores com o operador armado (o que já está no mapa continua
  // com a força certa enquanto ele escolhe uma carta ou está caído).
  #lastMods = null;
  owner;

  constructor({ operatorId = "operator-01", weaponId = null, onWeaponUnlocked = null, onEnemyDefeated = null, owner = "host" } = {}) {
    this.#operatorId = operatorId;
    this.#weaponId = WEAPONS[weaponId] ? weaponId : defaultWeaponFor(operatorId);
    this.owner = owner;
    this.#onWeaponUnlocked = onWeaponUnlocked;
    this.#onEnemyDefeated = onEnemyDefeated;
  }

  get weaponId() { return this.#weaponId; }

  // Troca de arma: o nível de evolução continua o mesmo.
  setWeapon(weaponId) {
    if (!WEAPONS[weaponId] || weaponId === this.#weaponId) return false;
    this.#weaponId = weaponId;
    this.#unlocked = false;
    this.#cooldown = Math.min(this.#cooldown, 0.3);
    this.#objects = this.#objects.filter((item) => item.kind === "grenade" || item.kind === "well");
    this.#beams = [];
    this.#trail = 0;
    return true;
  }

  update(player, enemyManager, deltaTime, mouseWorldPosition = null, modifiers = {}) {
    this.#cooldown = Math.max(0, this.#cooldown - deltaTime);
    this.#effects = this.#effects.filter((effect) => (effect.age += deltaTime) < effect.duration);
    const evolution = weaponEvolution(this.#weaponId, modifiers.weaponLevel ?? this.#level);
    this.#level = evolution.level;
    const base = WEAPONS[this.#weaponId];
    this.#anchor = { x: player.x, y: player.y };
    // Alcance: aprimoramentos e evolução aumentam a mira e o percurso dos tiros.
    const rangeScale = (modifiers.range ?? 1) * evolution.range;
    // Área (poço, aura, onda, bombardeio, minas): aprimoramentos de alcance + evolução.
    const areaScale = (modifiers.range ?? 1) * evolution.area;
    const weapon = {
      ...base,
      targetRange: base.targetRange * rangeScale,
      projectileRange: base.projectileRange ? base.projectileRange * rangeScale : base.projectileRange,
      area: base.area ? base.area * areaScale : base.area,
    };
    // Onda e aura disparam quando há inimigo dentro do raio.
    if (base.mode === "nova" || base.mode === "aura") weapon.targetRange = weapon.area;
    // Modificadores finais deste disparo (aprimoramentos + evolução da arma).
    const mods = {
      ...modifiers,
      damage: (modifiers.damage ?? 1) * evolution.damage,
      critChance: (modifiers.critChance ?? 0) + evolution.crit,
      critMultiplier: Math.max(modifiers.critMultiplier ?? 2, evolution.critMultiplier || 2),
      bonusPierce: (modifiers.bonusPierce ?? 0) + evolution.pierce,
      evolution,
      weaponId: this.#weaponId,
    };
    if (modifiers.paused !== true) this.#lastMods = mods;
    const targets = (enemyManager?.targets ?? []).filter((enemy) => !enemy.dead && !enemy.removed && !enemy.exploding && !enemy.isAlly);
    // Com estruturas no mapa, a arma só mira em quem está à vista.
    const obstacles = enemyManager?.obstacles ?? null;
    const visible = obstacles
      ? targets.filter((enemy) => Math.hypot(enemy.x - player.x, enemy.y - player.y) <= weapon.targetRange + 160 && obstacles.lineClear(player, enemy, 2))
      : targets;
    // Mira pelo cursor: a arma aponta exatamente para o mouse e só escolhe
    // inimigos que estejam nessa direção. Sem cursor (ou no modo automático),
    // continua mirando sozinha no mais próximo.
    const manual = modifiers.aimMode === "mouse" && mouseWorldPosition
      && Math.hypot(mouseWorldPosition.x - player.x, mouseWorldPosition.y - player.y) > 4;
    const aimAngle = manual ? Math.atan2(mouseWorldPosition.y - player.y, mouseWorldPosition.x - player.x) : null;
    let target = manual
      ? this.#selectAimedTarget(player, visible, weapon.targetRange, aimAngle, mouseWorldPosition)
      : this.#selectTarget(player, visible, weapon.targetRange, mouseWorldPosition);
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

    if (manual) player.setFacingAngle(aimAngle, deltaTime, true);
    else {
      const aimTarget = target ?? mouseWorldPosition;
      if (aimTarget) player.setFacingAngle(Math.atan2(aimTarget.y - player.y, aimTarget.x - player.x), deltaTime);
    }
    if (modifiers.paused === true) this.#objects = this.#objects.filter((item) => !ATTACHED.has(item.kind));
    this.#updateObjects(player, targets, enemyManager, obstacles, deltaTime, this.#lastMods ?? mods);
    this.#beams = this.#beams.filter((item) => (item.age += deltaTime) < 0.16);
    // Armas que não precisam de alvo: aura, reparo, minas e torretas.
    if (modifiers.paused !== true && this.#fireUntargeted(player, targets, weapon, enemyManager, mods, modifiers, deltaTime)) {
      this.#updateProjectiles(targets, deltaTime, obstacles, enemyManager);
      return;
    }
    if (modifiers.paused === true || this.#cooldown > 0 || !target) {
      this.#updateProjectiles(targets, deltaTime, obstacles, enemyManager);
      return;
    }

    // No modo cursor o tiro sai para onde a arma aponta; só corrige alguns
    // graus quando o inimigo está quase na linha (ajuda leve de mira).
    const targetAngle = Math.atan2(target.y - player.y, target.x - player.x);
    const angle = manual && Math.abs(normalizeAngle(targetAngle - aimAngle)) > AIM_ASSIST ? aimAngle : targetAngle;
    this.#cooldown = weapon.fireInterval / Math.max(0.1, (modifiers.fireRate ?? 1) * evolution.fireRate);
    // Disparo Eco: chance de atirar de novo logo em seguida (o eco não ecoa).
    const isEcho = this.#echoShot;
    if (!this.#echoShot && (modifiers.echo ?? 0) > 0 && Math.random() < modifiers.echo) {
      this.#cooldown = 0.12;
      this.#echoShot = true;
    } else this.#echoShot = false;
    mods.isEcho = isEcho;
    this.#shotCount += 1;
    // Aprimoramentos que contam disparos (Gatilho de Ritmo); o laser conta 1 a cada 5 pulsos.
    if (weapon.mode !== "beam" || this.#shotCount % 5 === 0) modifiers.onFire?.(player);
    if (weapon.mode === "cone" || weapon.mode === "slash") this.#fireCone(player, visible, weapon, angle, enemyManager, mods);
    else if (weapon.mode === "chain") this.#fireChain(player, target, visible, targets, weapon, enemyManager, obstacles, mods);
    else if (weapon.mode === "grenade") this.#throwGrenades(player, target, visible, weapon, mods);
    else if (weapon.mode === "orbital") this.#markOrbital(player, target, visible, weapon, mods);
    else if (weapon.mode === "nova") this.#fireNova(player, targets, weapon, enemyManager, mods);
    else if (weapon.mode === "beam") this.#fireBeam(player, target, visible, targets, weapon, enemyManager, obstacles, mods, angle);
    else this.#fireProjectiles(player, weapon, mods, angle, target);
    if (["projectile", "piercing", "cone", "chain", "slash"].includes(weapon.mode)) this.#fireExtraTargets(player, target, visible, targets, weapon, enemyManager, obstacles, mods);
    this.#registerUnlock(base);
    this.#updateProjectiles(targets, deltaTime, obstacles, enemyManager);
  }

  // Disparo Múltiplo / Arsenal Estelar: o mesmo disparo sai também nos
  // inimigos mais próximos depois do alvo principal, com parte do dano.
  #fireExtraTargets(player, target, visible, targets, weapon, enemyManager, obstacles, mods) {
    const extra = Math.floor(mods.multishot ?? 0);
    if (extra <= 0) return;
    const others = visible
      .filter((enemy) => enemy !== target && Math.hypot(enemy.x - player.x, enemy.y - player.y) <= weapon.targetRange)
      .sort((a, b) => Math.hypot(a.x - player.x, a.y - player.y) - Math.hypot(b.x - player.x, b.y - player.y))
      .slice(0, extra);
    if (!others.length) return;
    const extraMods = { ...mods, damage: (mods.damage ?? 1) * (mods.multishotDamage ?? 0.75), extraShot: true };
    for (const other of others) {
      const angle = Math.atan2(other.y - player.y, other.x - player.x);
      if (weapon.mode === "cone" || weapon.mode === "slash") this.#fireCone(player, visible, weapon, angle, enemyManager, extraMods);
      else if (weapon.mode === "chain") this.#fireChain(player, other, [other], targets, weapon, enemyManager, obstacles, extraMods);
      else this.#fireProjectiles(player, weapon, extraMods, angle, other);
    }
  }

  // Inimigo mais alinhado com a mira (dentro do cone), preferindo o que está
  // sob o cursor e, em empate de ângulo, o mais perto.
  #selectAimedTarget(player, targets, range, aimAngle, mouse) {
    let best = null; let bestScore = Infinity;
    for (const enemy of targets) {
      const d = Math.hypot(enemy.x - player.x, enemy.y - player.y);
      if (d > range) continue;
      if (Math.hypot(enemy.x - mouse.x, enemy.y - mouse.y) <= Math.max(enemy.radius, 18)) return enemy;
      // Inimigo colado no operador: o ângulo varia muito, então o cone alarga.
      const cone = AIM_CONE + Math.min(0.6, (enemy.radius ?? 14) / Math.max(d, 1));
      const difference = Math.abs(normalizeAngle(Math.atan2(enemy.y - player.y, enemy.x - player.x) - aimAngle));
      if (difference > cone) continue;
      const score = difference + (d / range) * 0.25;
      if (score < bestScore) { bestScore = score; best = enemy; }
    }
    return best;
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

  // Dano final de um acerto: executor, caçador de gigantes, distância e crítico.
  #finalDamage(amount, enemy, modifiers, distance = 0) {
    let damage = amount;
    if ((modifiers.execute ?? 0) > 0 && enemy.health < enemy.maxHealth * 0.35) damage *= 1 + modifiers.execute;
    if ((modifiers.giant ?? 0) > 0 && GIANTS.has(enemy.type)) damage *= 1 + modifiers.giant;
    if ((modifiers.farBonus ?? 0) > 0 && distance >= 250) damage *= 1 + modifiers.farBonus;
    const crit = (modifiers.isEcho && modifiers.echoCrit) || ((modifiers.critChance ?? 0) > 0 && Math.random() < modifiers.critChance);
    if (crit) damage *= modifiers.critMultiplier ?? 2;
    return { damage, crit };
  }

  // Aplica o acerto, os efeitos da evolução e avisa os aprimoramentos.
  #hit(enemy, amount, modifiers, enemyManager, distance = 0, proc = true) {
    if (!enemy || enemy.dead || enemy.removed || enemy.isAlly) return false;
    const evolution = modifiers.evolution;
    const wasAlive = !enemy.dead;
    const hit = this.#finalDamage(amount, enemy, modifiers, distance);
    enemy.takeDamage(hit.damage, { owner: this.owner, crit: hit.crit });
    if (evolution?.stun > 0) enemy.applyStun(evolution.stun);
    if (evolution?.chill > 0) enemy.applyChill?.(evolution.chill, 2);
    if (evolution?.shock > 0) enemy.applyBurn?.(evolution.shock * (modifiers.damage ?? 1), 3, this.owner, "shock");
    if (evolution?.mark > 0) enemy.applyDamageTakenMultiplier(1 + evolution.mark, 3, "void-mark");
    if (proc) modifiers.onHit?.(enemy, hit.damage, hit.crit, evolution, this.#weaponId);
    if (wasAlive && enemy.dead) {
      if (evolution?.killRefund > 0) this.#cooldown = Math.max(0, this.#cooldown - evolution.killRefund);
      this.#onEnemyDefeated?.({ id: enemy.type, name: enemy.name, description: "Ameaça neutralizada: " + enemy.name + ".", enemy });
    }
    void enemyManager;
    return true;
  }

  #fireCone(player, targets, weapon, angle, enemyManager, modifiers) {
    const evolution = modifiers.evolution;
    const slash = weapon.mode === "slash";
    const halfAngle = Math.min(Math.PI, ((weapon.arc ?? 60) / 2) * (Math.PI / 180) * evolution.cone * (1 + 0.3 * (modifiers.bonusPierce ?? 0)));
    const damage = weapon.damage * (modifiers.damage ?? 1);
    // Lâminas Gêmeas: o golpe sai na frente e atrás.
    const angles = slash && evolution.double > 0 && halfAngle < Math.PI * 0.99 ? [angle, angle + Math.PI] : [angle];
    const hitSet = new Set();
    for (const swing of angles) {
      this.#effects.push({ type: slash ? "slash" : "cone", x: player.x, y: player.y, angle: swing, half: halfAngle, age: 0, duration: slash ? 0.24 : 0.2, tier: evolution.tier, range: weapon.targetRange, weapon: this.#weaponId });
      for (const enemy of targets) {
        if (hitSet.has(enemy)) continue;
        const dx = enemy.x - player.x; const dy = enemy.y - player.y; const d = Math.hypot(dx, dy);
        if (d > weapon.targetRange + enemy.radius) continue;
        const delta = Math.atan2(Math.sin(Math.atan2(dy, dx) - swing), Math.cos(Math.atan2(dy, dx) - swing));
        if (Math.abs(delta) > halfAngle) continue;
        hitSet.add(enemy);
        this.#hit(enemy, damage, modifiers, enemyManager, d);
        const push = (weapon.knock ?? 60) * evolution.knock;
        if (d > 0 && enemy.type !== "boss") { enemy.x += dx / d * push; enemy.y += dy / d * push; }
      }
    }
    // Martelo Tectônico: onda ao redor com metade do dano.
    if (evolution.nova > 0 && !modifiers.extraShot) {
      this.#effects.push({ type: "nova", x: player.x, y: player.y, age: 0, duration: 0.35, tier: evolution.tier, range: weapon.targetRange });
      for (const enemy of targets) {
        if (hitSet.has(enemy)) continue;
        const d = Math.hypot(enemy.x - player.x, enemy.y - player.y);
        if (d <= weapon.targetRange + enemy.radius) this.#hit(enemy, damage * evolution.nova, modifiers, enemyManager, d);
      }
    }
  }

  #fireChain(player, firstTarget, visible, targets, weapon, enemyManager, obstacles, modifiers) {
    const evolution = modifiers.evolution;
    const hit = new Set();
    const segments = [];
    const jumps = (weapon.jumps ?? 4) + (modifiers.bonusPierce ?? 0) + evolution.jumps;
    const jumpRange = (weapon.jumpRange ?? 115) * (1 + evolution.jumpRange);
    // Arco Bifurcado / Tempestade: o raio começa em mais de um alvo.
    const starts = [firstTarget, ...visible
      .filter((enemy) => enemy !== firstTarget && Math.hypot(enemy.x - player.x, enemy.y - player.y) <= weapon.targetRange)
      .sort((a, b) => Math.hypot(a.x - player.x, a.y - player.y) - Math.hypot(b.x - player.x, b.y - player.y))
      .slice(0, evolution.forks - 1)];
    for (const start of starts) {
      segments.push({ x1: player.x, y1: player.y - 10, x2: start.x, y2: start.y });
      let current = start;
      for (let jump = 0; jump < jumps && current; jump += 1) {
        const previous = current;
        hit.add(current);
        this.#hit(current, weapon.damage * (modifiers.damage ?? 1) * Math.pow(evolution.falloff, jump), modifiers, enemyManager);
        let next = null; let nearest = Infinity;
        for (const candidate of targets) {
          if (hit.has(candidate)) continue;
          const d = Math.hypot(candidate.x - current.x, candidate.y - current.y);
          if (d <= jumpRange && d < nearest && (!obstacles || obstacles.lineClear(current, candidate, 0))) { nearest = d; next = candidate; }
        }
        current = next;
        if (current) segments.push({ x1: previous.x, y1: previous.y, x2: current.x, y2: current.y });
      }
    }
    if (segments.length) this.#effects.push({ type: "chain", segments, age: 0, duration: 0.2, tier: evolution.tier, weapon: this.#weaponId });
  }

  #fireProjectiles(player, weapon, modifiers, angle, target) {
    const evolution = modifiers.evolution;
    const targetDistance = Math.hypot(target.x - player.x, target.y - player.y);
    const rangeMultiplier = this.#weaponId === "gauss-rifle"
      ? 1 + Math.min(1, Math.max(0, targetDistance - 150) * 0.01) : 1;
    const star = evolution.charged > 0 && this.#shotCount % evolution.charged === 0;
    const count = star ? 1 : evolution.projectiles;
    const speed = weapon.projectileSpeed * evolution.speed;
    for (let i = 0; i < count; i += 1) {
      const offset = i - (count - 1) / 2;
      // Leque (fuzil) ou trilhos paralelos (Lança do Vazio).
      const shotAngle = evolution.parallel ? angle : angle + offset * 0.14;
      const side = evolution.parallel ? offset * 14 : 0;
      const nx = -Math.sin(angle); const ny = Math.cos(angle);
      this.#projectiles.push({
        x: player.x + Math.cos(shotAngle) * 25 + nx * side, y: player.y + Math.sin(shotAngle) * 25 + ny * side,
        vx: Math.cos(shotAngle) * speed * (star ? 0.8 : 1), vy: Math.sin(shotAngle) * speed * (star ? 0.8 : 1),
        originX: player.x, originY: player.y,
        damage: weapon.damage * (modifiers.damage ?? 1) * rangeMultiplier * (star ? 3 : 1),
        radius: star ? 9 : weapon.projectileRadius * evolution.size, remaining: weapon.projectileRange,
        pierce: star ? 1 : modifiers.focus ? 999 : (weapon.pierce ?? 1) + (modifiers.bonusPierce ?? 0),
        ricochet: evolution.ricochet,
        star,
        tier: evolution.tier,
        weapon: this.#weaponId,
        modifiers,
        hitEnemies: new Set(),
        empowered: modifiers.ultimateTier !== null && modifiers.ultimateTier !== undefined,
        buffTier: modifiers.ultimateTier ?? null,
      });
    }
  }

  #updateProjectiles(targets, deltaTime, obstacles = null, enemyManager = null) {
    for (const projectile of this.#projectiles) {
      const travel = Math.hypot(projectile.vx, projectile.vy) * deltaTime;
      projectile.x += projectile.vx * deltaTime; projectile.y += projectile.vy * deltaTime;
      projectile.remaining -= travel;
      if (obstacles?.pointBlocked(projectile.x, projectile.y)) { projectile.remaining = 0; continue; }
      for (const enemy of targets) {
        if (enemy.dead || enemy.removed || enemy.exploding || projectile.hitEnemies.has(enemy)) continue;
        if (Math.hypot(enemy.x - projectile.x, enemy.y - projectile.y) > enemy.radius + projectile.radius) continue;
        const distance = Math.hypot(enemy.x - projectile.originX, enemy.y - projectile.originY);
        enemy.lastHitDistance = distance;
        this.#hit(enemy, projectile.damage, projectile.modifiers ?? {}, enemyManager, distance);
        projectile.hitEnemies.add(enemy);
        // Estrela do Canhão Estelar: explode em área no primeiro acerto.
        if (projectile.star) {
          this.#effects.push({ type: "starburst", x: projectile.x, y: projectile.y, age: 0, duration: 0.45, tier: 2, range: 95 });
          for (const other of targets) {
            if (other === enemy || other.dead) continue;
            if (Math.hypot(other.x - projectile.x, other.y - projectile.y) <= 95 + other.radius) this.#hit(other, projectile.damage * 0.5, projectile.modifiers ?? {}, enemyManager);
          }
        }
        projectile.pierce -= 1;
        if (projectile.pierce > 0) continue;
        // Ricochete: procura outro inimigo perto e muda de direção.
        if (projectile.ricochet > 0) {
          const next = targets.filter((other) => !other.dead && !projectile.hitEnemies.has(other)
            && Math.hypot(other.x - projectile.x, other.y - projectile.y) <= 220)
            .sort((a, b) => Math.hypot(a.x - projectile.x, a.y - projectile.y) - Math.hypot(b.x - projectile.x, b.y - projectile.y))[0];
          if (next) {
            const speed = Math.hypot(projectile.vx, projectile.vy);
            const a = Math.atan2(next.y - projectile.y, next.x - projectile.x);
            projectile.vx = Math.cos(a) * speed; projectile.vy = Math.sin(a) * speed;
            projectile.remaining = 260; projectile.ricochet -= 1; projectile.pierce = 1;
            break;
          }
        }
        projectile.remaining = 0;
        break;
      }
    }
    this.#projectiles = this.#projectiles.filter((projectile) => projectile.remaining > 0);
  }

  // ---------- Armas novas ----------

  // Aura, drone, minas e torretas: agem sozinhos, sem alvo na mira.
  #fireUntargeted(player, targets, weapon, enemyManager, mods, modifiers, deltaTime) {
    const mode = weapon.mode;
    const moved = this.#lastPos ? distance(player, this.#lastPos) : 0;
    this.#lastPos = { x: player.x, y: player.y };
    if (!UNTARGETED.has(mode)) return false;
    const evolution = mods.evolution;
    const rate = Math.max(0.1, (modifiers.fireRate ?? 1) * evolution.fireRate);
    this.#registerUnlock(WEAPONS[this.#weaponId]);
    if (mode === "aura") this.#attached("aura", { r: weapon.area, tier: evolution.tier });
    if (mode === "repair") this.#attached("drone", { tier: evolution.tier });
    if (mode === "mines" && moved > 12 * deltaTime) this.#trail += moved;
    if (this.#cooldown > 0) return true;

    if (mode === "aura") {
      const inside = targets.filter((enemy) => distance(enemy, player) <= weapon.area + enemy.radius);
      if (!inside.length) return true;
      this.#cooldown = weapon.fireInterval / rate;
      this.#shotCount += 1;
      if (this.#shotCount % 2 === 0) modifiers.onFire?.(player);
      // Campo de Repulsão: cada pulso empurra um pouco.
      const push = Math.max(0, evolution.knock - 1) * 40;
      for (const enemy of inside) {
        const d = distance(enemy, player);
        this.#hit(enemy, weapon.damage * (mods.damage ?? 1), mods, enemyManager, d);
        if (push > 0 && d > 0.001 && !GIANTS.has(enemy.type)) {
          enemy.x += (enemy.x - player.x) / d * push; enemy.y += (enemy.y - player.y) / d * push;
        }
      }
      this.#effects.push({ type: "pulse", x: player.x, y: player.y, range: weapon.area, age: 0, duration: 0.35, tier: evolution.tier, weapon: this.#weaponId });
      return true;
    }

    if (mode === "repair") {
      const squad = (Array.isArray(modifiers.squad) && modifiers.squad.length ? modifiers.squad : [player])
        .filter((ally) => ally && ally.health > 0 && ally.health < ally.maxHealth && distance(ally, player) <= weapon.targetRange)
        .sort((a, b) => a.health / a.maxHealth - b.health / b.maxHealth);
      if (!squad.length) return true;
      this.#cooldown = weapon.fireInterval / rate;
      this.#shotCount += 1;
      const drone = this.#dronePosition(player);
      // Enxame de Reparo: cura todos os feridos por perto de uma vez.
      for (const ally of evolution.double > 0 ? squad : squad.slice(0, 1)) {
        const before = ally.health;
        ally.heal(ally.maxHealth * (weapon.heal ?? 0.04) * evolution.heal * (modifiers.weaponHeal ?? 1));
        // Drone Restaurador: um pouco de escudo junto (até 15).
        if (evolution.shield > 0) ally.addShield(Math.min(evolution.shield, Math.max(0, 15 - (ally.shield ?? 0))));
        const healed = Math.round((ally.health - before) * 10) / 10;
        this.#effects.push({ type: "repair", x1: drone.x, y1: drone.y, x2: ally.x, y2: ally.y, x: ally.x, y: ally.y - 34, amount: healed, age: 0, duration: 0.8, tier: evolution.tier, weapon: this.#weaponId });
      }
      return true;
    }

    if (mode === "mines") {
      // Só solta mina andando (a cada ~30 px de caminho).
      if (this.#trail < 30) return true;
      this.#trail = 0;
      this.#cooldown = weapon.fireInterval / rate;
      this.#shotCount += 1;
      const max = (weapon.count ?? 8) + evolution.count;
      const mines = this.#objects.filter((item) => item.kind === "mine");
      for (let i = 0; i <= mines.length - max; i += 1) mines[i].done = true;
      this.#objects = this.#objects.filter((item) => !item.done);
      this.#objects.push({
        kind: "mine", x: player.x, y: player.y + 6, r: weapon.area, trigger: weapon.targetRange, life: weapon.life ?? 20,
        damage: weapon.damage, nova: evolution.nova, age: 0, tier: evolution.tier, weapon: this.#weaponId,
      });
      return true;
    }

    // Torreta: só monta quando há inimigo por perto.
    if (!targets.some((enemy) => distance(enemy, player) <= weapon.targetRange + 120)) return true;
    this.#cooldown = weapon.fireInterval / rate;
    this.#shotCount += 1;
    const max = (weapon.count ?? 2) + evolution.count;
    const turrets = this.#objects.filter((item) => item.kind === "turret");
    for (let i = 0; i <= turrets.length - max; i += 1) turrets[i].done = true;
    this.#objects = this.#objects.filter((item) => !item.done);
    // Monta do lado de onde estão os inimigos (com um pouco de variação).
    const nearest = targets.reduce((best, enemy) => !best || distance(enemy, player) < distance(best, player) ? enemy : best, null);
    const side = (nearest ? Math.atan2(nearest.y - player.y, nearest.x - player.x) : 0) + (Math.random() - 0.5) * 1.6;
    const life = (weapon.life ?? 9) * evolution.duration;
    this.#objects.push({
      kind: "turret", x: player.x + Math.cos(side) * 44, y: player.y + Math.sin(side) * 44, life, range: weapon.targetRange,
      damage: weapon.damage, interval: weapon.turretInterval ?? 0.6, cd: 0.35, shots: evolution.double > 0 ? 2 : 1,
      angle: side, age: 0, tier: evolution.tier, weapon: this.#weaponId,
    });
    this.#effects.push({ type: "pulse", x: player.x + Math.cos(side) * 44, y: player.y + Math.sin(side) * 44, range: 30, age: 0, duration: 0.3, tier: evolution.tier, weapon: this.#weaponId });
    return true;
  }

  // Cria (ou atualiza) a aura/drone que acompanha o operador.
  #attached(kind, data) {
    let item = this.#objects.find((entry) => entry.kind === kind);
    if (!item) { item = { kind, age: 0, weapon: this.#weaponId }; this.#objects.push(item); }
    Object.assign(item, data);
    return item;
  }

  #dronePosition(owner) {
    const drone = this.#objects.find((item) => item.kind === "drone");
    const t = (drone?.age ?? 0) * 2.2;
    return { x: owner.x + Math.cos(t) * 30, y: owner.y - 52 + Math.sin(t) * 5 };
  }

  // Pontos de mira: o alvo, depois os inimigos perto dele; faltando, pontos em volta.
  #spreadTargets(player, target, visible, range, count, spread) {
    const spots = [{ x: target.x, y: target.y }];
    const others = visible
      .filter((enemy) => enemy !== target && distance(enemy, player) <= range)
      .sort((a, b) => distance(a, target) - distance(b, target));
    for (const enemy of others) {
      if (spots.length >= count) break;
      if (spots.every((spot) => distance(spot, enemy) > spread)) spots.push({ x: enemy.x, y: enemy.y });
    }
    while (spots.length < count) {
      const angle = Math.random() * TAU; const d = spread * (0.8 + Math.random() * 0.6);
      spots.push({ x: target.x + Math.cos(angle) * d, y: target.y + Math.sin(angle) * d });
    }
    return spots;
  }

  // Granada de Gravidade: voa até o alvo e abre um poço.
  #throwGrenades(player, target, visible, weapon, mods) {
    const evolution = mods.evolution;
    const count = 1 + evolution.count + Math.floor(mods.multishot ?? 0);
    for (const spot of this.#spreadTargets(player, target, visible, weapon.targetRange, count, weapon.area * 1.2)) {
      this.#objects.push({
        kind: "grenade", sx: player.x, sy: player.y, x: player.x, y: player.y, tx: spot.x, ty: spot.y, flight: 0.42,
        r: weapon.area, life: (weapon.wellTime ?? 1.6) * evolution.duration, pull: (weapon.pull ?? 240) * evolution.pull,
        damage: weapon.damage, nova: evolution.nova, age: 0, tier: evolution.tier, weapon: this.#weaponId,
      });
    }
  }

  // Chuva Orbital: marca o chão; o bombardeio cai depois de um tempo.
  #markOrbital(player, target, visible, weapon, mods) {
    const evolution = mods.evolution;
    const count = (weapon.count ?? 3) + evolution.count + Math.floor(mods.multishot ?? 0);
    const delay = (weapon.delay ?? 0.8) / Math.max(0.2, evolution.speed);
    this.#spreadTargets(player, target, visible, weapon.targetRange, count, weapon.area * 0.9).forEach((spot, index) => {
      this.#objects.push({
        kind: "mark", x: spot.x, y: spot.y, r: weapon.area, delay: delay + index * 0.12,
        damage: weapon.damage, age: 0, tier: evolution.tier, weapon: this.#weaponId,
      });
    });
  }

  // Onda de Choque: pulso em volta do operador que empurra.
  #fireNova(player, targets, weapon, enemyManager, mods) {
    const evolution = mods.evolution;
    this.#blast(player.x, player.y, weapon.area, weapon.damage, mods, enemyManager, targets, { knock: (weapon.knock ?? 70) * evolution.knock, type: "nova" });
    // Ruptura: uma segunda onda logo depois.
    if (evolution.double > 0) {
      this.#objects.push({ kind: "echo", r: weapon.area, damage: weapon.damage, knock: (weapon.knock ?? 70) * evolution.knock, delay: 0.3, age: 0, tier: evolution.tier, weapon: this.#weaponId });
    }
  }

  // Explosão em área: fere (e empurra) todos no raio.
  #blast(x, y, r, damage, mods, enemyManager, targets, { knock = 0, type = "blast", proc = true, skip = null } = {}) {
    const evolution = mods.evolution;
    this.#effects.push({ type, x, y, range: r, age: 0, duration: type === "nova" ? 0.4 : 0.45, tier: evolution?.tier ?? 0, weapon: this.#weaponId });
    const hits = [];
    for (const enemy of targets) {
      if (enemy.dead || enemy.removed || skip?.has(enemy)) continue;
      const dx = enemy.x - x; const dy = enemy.y - y; const d = Math.hypot(dx, dy);
      if (d > r + enemy.radius) continue;
      hits.push(enemy);
      this.#hit(enemy, damage * (mods.damage ?? 1), mods, enemyManager, d, proc);
      if (knock > 0 && d > 0.001 && enemy.type !== "boss") {
        const push = knock * (GIANTS.has(enemy.type) ? 0.3 : 1);
        enemy.x += dx / d * push; enemy.y += dy / d * push;
      }
    }
    return hits;
  }

  // Laser Contínuo: feixe ligado no alvo (ou na direção do cursor), fere a cada pulso.
  #fireBeam(player, target, visible, targets, weapon, enemyManager, obstacles, mods, angle) {
    const evolution = mods.evolution;
    const width = (weapon.width ?? 8) * evolution.size;
    const range = weapon.targetRange;
    // Efeitos de acerto (aprimoramentos) só a cada 5 pulsos, como os disparos normais.
    const proc = this.#shotCount % 5 === 0;
    const through = evolution.pierce > 0 || mods.focus;
    const extraPierce = Math.max(0, (mods.bonusPierce ?? 0) - evolution.pierce);
    const aims = [angle];
    const extra = evolution.count + Math.floor(mods.multishot ?? 0);
    if (extra > 0) {
      for (const other of visible
        .filter((enemy) => enemy !== target && distance(enemy, player) <= range)
        .sort((a, b) => distance(a, player) - distance(b, player))
        .slice(0, extra)) aims.push(Math.atan2(other.y - player.y, other.x - player.x));
    }
    for (const aim of aims) {
      const dx = Math.cos(aim); const dy = Math.sin(aim);
      const along = [];
      for (const enemy of targets) {
        const px = enemy.x - player.x; const py = enemy.y - player.y;
        const t = px * dx + py * dy;
        if (t < 0 || t > range + enemy.radius) continue;
        if (Math.abs(px * dy - py * dx) > enemy.radius + width / 2) continue;
        if (obstacles && !obstacles.lineClear(player, enemy, 2)) continue;
        along.push({ enemy, t });
      }
      along.sort((a, b) => a.t - b.t);
      const hits = through ? along : along.slice(0, 1 + extraPierce);
      const end = !through && hits.length ? Math.min(range, hits[hits.length - 1].t) : range;
      for (const { enemy, t } of hits) this.#hit(enemy, weapon.damage * (mods.damage ?? 1), mods, enemyManager, t, proc);
      this.#beams.push({ x1: player.x + dx * 22, y1: player.y + dy * 22, x2: player.x + dx * end, y2: player.y + dy * end, width, tier: evolution.tier, age: 0 });
    }
  }

  // Granadas, poços, marcas, minas, torretas e ondas que ficam no mapa.
  #updateObjects(player, targets, enemyManager, obstacles, deltaTime, mods) {
    if (!this.#objects.length) return;
    const rate = Math.max(0.1, (mods.fireRate ?? 1) * (mods.evolution?.fireRate ?? 1));
    for (const item of this.#objects) {
      item.age = (item.age ?? 0) + deltaTime;
      if (item.kind === "grenade") {
        const progress = Math.min(1, item.age / item.flight);
        item.x = item.sx + (item.tx - item.sx) * progress;
        item.y = item.sy + (item.ty - item.sy) * progress;
        if (progress >= 1) {
          Object.assign(item, { kind: "well", x: item.tx, y: item.ty, age: 0, tick: 0, ticks: 0 });
          this.#effects.push({ type: "pulse", x: item.x, y: item.y, range: item.r, age: 0, duration: 0.3, tier: item.tier, weapon: item.weapon });
        }
      } else if (item.kind === "well") {
        // Puxa para o centro (chefes e gigantes resistem) e fere a cada 0,4 s.
        for (const enemy of targets) {
          const dx = item.x - enemy.x; const dy = item.y - enemy.y; const d = Math.hypot(dx, dy);
          if (d > item.r * 1.4 + enemy.radius || d < 6) continue;
          const resist = enemy.type === "boss" ? 0.15 : GIANTS.has(enemy.type) ? 0.35 : 1;
          const step = Math.min(d - 5, item.pull * resist * deltaTime);
          enemy.x += dx / d * step; enemy.y += dy / d * step;
        }
        item.tick -= deltaTime;
        if (item.tick <= 0) {
          item.tick = 0.4;
          for (const enemy of targets) {
            const d = distance(enemy, item);
            if (!enemy.dead && d <= item.r + enemy.radius) this.#hit(enemy, item.damage * 0.3 * (mods.damage ?? 1), mods, enemyManager, d, item.ticks === 0);
          }
          item.ticks += 1;
        }
        if (item.age >= item.life) {
          item.done = true;
          // Colapso Estelar: o poço implode no fim.
          if (item.nova > 0) this.#blast(item.x, item.y, item.r * 1.1, item.damage * item.nova, mods, enemyManager, targets, { type: "implode" });
        }
      } else if (item.kind === "mark") {
        if (item.age >= item.delay) {
          item.done = true;
          this.#blast(item.x, item.y, item.r, item.damage, mods, enemyManager, targets, { type: "orbital" });
        }
      } else if (item.kind === "echo") {
        if (item.age >= item.delay) {
          item.done = true;
          this.#blast(player.x, player.y, item.r, item.damage, mods, enemyManager, targets, { knock: item.knock, type: "nova" });
        }
      } else if (item.kind === "mine") {
        if (item.age >= item.life) { item.done = true; continue; }
        if (item.age < 0.4) continue;
        const touched = targets.some((enemy) => !enemy.dead && distance(enemy, item) <= item.trigger + enemy.radius);
        if (!touched) continue;
        item.done = true;
        const hit = new Set(this.#blast(item.x, item.y, item.r, item.damage, mods, enemyManager, targets, { type: "orbital" }));
        // Minas de Fragmentação: estilhaços ferem mais longe.
        if (item.nova > 0) {
          this.#blast(item.x, item.y, item.r * 2, item.damage * item.nova, mods, enemyManager, targets, { type: "fragments", proc: false, skip: hit });
        }
      } else if (item.kind === "turret") {
        if (item.age >= item.life) { item.done = true; continue; }
        item.cd -= deltaTime;
        if (item.cd > 0) continue;
        const aims = targets
          .filter((enemy) => !enemy.dead && distance(enemy, item) <= item.range + enemy.radius && (!obstacles || obstacles.lineClear(item, enemy, 2)))
          .sort((a, b) => distance(a, item) - distance(b, item))
          .slice(0, item.shots);
        if (!aims.length) { item.cd = 0.15; continue; }
        item.cd = item.interval / rate;
        item.angle = Math.atan2(aims[0].y - item.y, aims[0].x - item.x);
        for (const enemy of aims) {
          this.#hit(enemy, item.damage * (mods.damage ?? 1), mods, enemyManager, distance(enemy, item));
          this.#effects.push({ type: "tracer", x1: item.x + Math.cos(item.angle) * 17, y1: item.y - 8 + Math.sin(item.angle) * 17, x2: enemy.x, y2: enemy.y, age: 0, duration: 0.12, tier: item.tier, weapon: item.weapon });
        }
      }
    }
    this.#objects = this.#objects.filter((item) => !item.done);
  }

  // ---------- Desenho das armas novas ----------

  #renderObjects(ctx, owner) {
    const anchor = owner ?? this.#anchor;
    for (const item of this.#objects) {
      const [color, core] = this.#colors(item.tier, item.weapon);
      ctx.save();
      if (item.kind === "grenade") {
        const progress = Math.min(1, item.age / (item.flight || 0.42));
        const x = item.sx + (item.tx - item.sx) * progress;
        const y = item.sy + (item.ty - item.sy) * progress;
        const lift = Math.sin(progress * Math.PI) * 46;
        ctx.fillStyle = "rgba(0,0,0,0.3)";
        ctx.beginPath(); ctx.ellipse(x, y + 4, 6, 3, 0, 0, TAU); ctx.fill();
        ctx.shadowColor = color; ctx.shadowBlur = 16; ctx.fillStyle = color;
        ctx.beginPath(); ctx.arc(x, y - lift, 6, 0, TAU); ctx.fill();
        ctx.fillStyle = core; ctx.beginPath(); ctx.arc(x, y - lift, 2.5, 0, TAU); ctx.fill();
      } else if (item.kind === "well") {
        const life = Math.max(0.01, item.life || 1.6);
        const fade = Math.min(1, (life - item.age) / 0.25, item.age / 0.12);
        const r = item.r * (0.92 + 0.08 * Math.sin(item.age * 9));
        ctx.globalAlpha = Math.max(0, fade);
        const gradient = ctx.createRadialGradient(item.x, item.y, r * 0.1, item.x, item.y, r);
        gradient.addColorStop(0, "rgba(8,4,22,0.85)");
        gradient.addColorStop(0.35, "rgba(30,12,60,0.45)");
        gradient.addColorStop(1, "rgba(30,12,60,0)");
        ctx.fillStyle = gradient; ctx.beginPath(); ctx.arc(item.x, item.y, r, 0, TAU); ctx.fill();
        ctx.strokeStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 14; ctx.lineWidth = 2.5;
        for (let arm = 0; arm < 3; arm += 1) {
          const start = item.age * 5 + arm * (TAU / 3);
          ctx.beginPath(); ctx.arc(item.x, item.y, r * (0.35 + 0.18 * arm), start, start + 1.4); ctx.stroke();
        }
        ctx.globalAlpha = Math.max(0, fade) * 0.55; ctx.lineWidth = 1.5; ctx.setLineDash([6, 8]);
        ctx.beginPath(); ctx.arc(item.x, item.y, item.r, -item.age * 2, TAU - item.age * 2); ctx.stroke();
        ctx.setLineDash([]); ctx.globalAlpha = Math.max(0, fade);
        ctx.fillStyle = core; ctx.beginPath(); ctx.arc(item.x, item.y, 4, 0, TAU); ctx.fill();
      } else if (item.kind === "mark") {
        const progress = Math.min(1, item.age / Math.max(0.05, item.delay));
        ctx.strokeStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 10; ctx.lineWidth = 2;
        ctx.globalAlpha = 0.5 + 0.4 * progress;
        ctx.setLineDash([5, 6]);
        ctx.beginPath(); ctx.arc(item.x, item.y, item.r, item.age * 1.5, item.age * 1.5 + TAU); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = color; ctx.globalAlpha = 0.12 + 0.22 * progress;
        ctx.beginPath(); ctx.arc(item.x, item.y, item.r * progress, 0, TAU); ctx.fill();
        ctx.globalAlpha = 0.8;
        for (let i = 0; i < 4; i += 1) {
          const a = i * (Math.PI / 2) + item.age * 1.5;
          ctx.beginPath(); ctx.moveTo(item.x + Math.cos(a) * item.r * 0.55, item.y + Math.sin(a) * item.r * 0.55);
          ctx.lineTo(item.x + Math.cos(a) * item.r * 0.85, item.y + Math.sin(a) * item.r * 0.85); ctx.stroke();
        }
        // Feixe descendo do céu nos últimos instantes.
        if (progress > 0.55) {
          const beam = (progress - 0.55) / 0.45;
          ctx.globalAlpha = 0.25 + 0.6 * beam; ctx.fillStyle = core;
          const w = 3 + beam * 9;
          ctx.fillRect(item.x - w / 2, item.y - 420, w, 420);
        }
      } else if (item.kind === "mine") {
        const armed = item.age >= 0.4;
        const blink = armed ? 0.5 + 0.5 * Math.sin(item.age * (item.life - item.age < 3 ? 22 : 7)) : 0.2;
        ctx.translate(item.x, item.y);
        ctx.fillStyle = "#20252e"; ctx.strokeStyle = color; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(7, 0); ctx.lineTo(0, 7); ctx.lineTo(-7, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.shadowColor = color; ctx.shadowBlur = 10 * blink; ctx.fillStyle = color; ctx.globalAlpha = 0.35 + 0.65 * blink;
        ctx.beginPath(); ctx.arc(0, 0, 2.6, 0, TAU); ctx.fill();
      } else if (item.kind === "turret") {
        const left = Math.max(0, 1 - item.age / Math.max(0.1, item.life));
        ctx.translate(item.x, item.y);
        ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(0, 8, 16, 6, 0, 0, TAU); ctx.fill();
        // Tripé.
        ctx.strokeStyle = "#566573"; ctx.lineWidth = 2.5;
        for (const leg of [-1, 0, 1]) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(leg * 13, 9 - Math.abs(leg) * 2); ctx.stroke(); }
        ctx.fillStyle = "#1c2430"; ctx.strokeStyle = color; ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < 6; i += 1) { const a = i * (TAU / 6) + Math.PI / 6; ctx.lineTo(Math.cos(a) * 12, Math.sin(a) * 9 - 4); }
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.save(); ctx.translate(0, -8); ctx.rotate(item.angle ?? 0);
        ctx.fillStyle = "#2e3a4a"; ctx.fillRect(-5, -5, 10, 10);
        ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 8; ctx.fillRect(3, -2.2, 15, 4.4);
        ctx.restore();
        ctx.strokeStyle = color; ctx.globalAlpha = 0.7; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, -2, 19, -Math.PI / 2, -Math.PI / 2 + TAU * left); ctx.stroke();
      } else if (item.kind === "aura") {
        const r = item.r ?? 120;
        const gradient = ctx.createRadialGradient(anchor.x, anchor.y, r * 0.5, anchor.x, anchor.y, r);
        gradient.addColorStop(0, "rgba(0,0,0,0)");
        gradient.addColorStop(1, color + "2e");
        ctx.fillStyle = gradient; ctx.beginPath(); ctx.arc(anchor.x, anchor.y, r, 0, TAU); ctx.fill();
        ctx.strokeStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 12; ctx.lineWidth = 2; ctx.globalAlpha = 0.55;
        ctx.setLineDash([14, 10]);
        ctx.beginPath(); ctx.arc(anchor.x, anchor.y, r, item.age * 0.8, item.age * 0.8 + TAU); ctx.stroke();
        ctx.setLineDash([]);
      } else if (item.kind === "drone") {
        const t = item.age * 2.2;
        const x = anchor.x + Math.cos(t) * 30; const y = anchor.y - 52 + Math.sin(t) * 5;
        ctx.fillStyle = "rgba(0,0,0,0.22)"; ctx.beginPath(); ctx.ellipse(x, anchor.y + 14, 8, 3, 0, 0, TAU); ctx.fill();
        // Braços e hélices.
        ctx.strokeStyle = "#8fa3ad"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(x - 13, y - 5); ctx.lineTo(x + 13, y - 5); ctx.stroke();
        ctx.strokeStyle = "#e6f6ee"; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.75;
        const spin = Math.abs(Math.cos(item.age * 40)) * 6 + 2;
        for (const side of [-1, 1]) {
          ctx.beginPath(); ctx.moveTo(x + side * 13 - spin, y - 7); ctx.lineTo(x + side * 13 + spin, y - 7); ctx.stroke();
        }
        ctx.globalAlpha = 1; ctx.fillStyle = "#26323a"; ctx.strokeStyle = color; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(x, y, 10, 6.5, 0, 0, TAU); ctx.fill(); ctx.stroke();
        // Cruz de reparo acesa.
        ctx.shadowColor = color; ctx.shadowBlur = 12; ctx.fillStyle = color;
        ctx.fillRect(x - 1.2, y - 3.6, 2.4, 7.2); ctx.fillRect(x - 3.6, y - 1.2, 7.2, 2.4);
      }
      ctx.restore();
    }
    for (const beam of this.#beams) {
      const [color, core] = this.#colors(beam.tier, this.#weaponId);
      const fade = Math.max(0, 1 - (beam.age ?? 0) / 0.16);
      const width = beam.width ?? 8;
      ctx.save(); ctx.lineCap = "round";
      ctx.globalAlpha = 0.3 * fade; ctx.strokeStyle = color; ctx.lineWidth = width * 2.2;
      ctx.beginPath(); ctx.moveTo(beam.x1, beam.y1); ctx.lineTo(beam.x2, beam.y2); ctx.stroke();
      ctx.globalAlpha = 0.85 * fade; ctx.shadowColor = color; ctx.shadowBlur = 16; ctx.lineWidth = width;
      ctx.beginPath(); ctx.moveTo(beam.x1, beam.y1); ctx.lineTo(beam.x2, beam.y2); ctx.stroke();
      ctx.globalAlpha = fade; ctx.strokeStyle = core; ctx.lineWidth = Math.max(1.5, width * 0.35);
      ctx.beginPath(); ctx.moveTo(beam.x1, beam.y1); ctx.lineTo(beam.x2, beam.y2); ctx.stroke();
      ctx.fillStyle = core; ctx.beginPath(); ctx.arc(beam.x2, beam.y2, width * 0.7, 0, TAU); ctx.fill();
      ctx.restore();
    }
  }

  // Efeitos das armas novas; devolve false para os que o desenho antigo cuida.
  #renderNewEffect(ctx, effect) {
    const types = ["slash", "pulse", "orbital", "implode", "tracer", "repair", "fragments"];
    if (!types.includes(effect.type)) return false;
    const [color, core] = this.#colors(effect.tier, effect.weapon);
    const fade = Math.max(0, 1 - effect.age / effect.duration);
    const t = 1 - fade;
    ctx.save();
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 16;
    if (effect.type === "slash") {
      const half = effect.half ?? Math.PI / 3;
      const full = half >= Math.PI * 0.99;
      const sweep = Math.min(1, t * 2.2);
      const start = full ? effect.angle + sweep * TAU * 0.25 : effect.angle - half;
      const end = full ? start + TAU : effect.angle - half + 2 * half * sweep;
      const outer = effect.range; const inner = effect.range * 0.45;
      ctx.globalAlpha = 0.55 * fade;
      ctx.beginPath(); ctx.arc(effect.x, effect.y, outer, start, end); ctx.arc(effect.x, effect.y, inner, end, start, true); ctx.closePath(); ctx.fill();
      ctx.globalAlpha = fade; ctx.strokeStyle = core; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(effect.x, effect.y, outer, start, end); ctx.stroke();
    } else if (effect.type === "pulse") {
      ctx.globalAlpha = 0.8 * fade; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(effect.x, effect.y, effect.range * (0.55 + 0.45 * t), 0, TAU); ctx.stroke();
      ctx.globalAlpha = 0.12 * fade;
      ctx.beginPath(); ctx.arc(effect.x, effect.y, effect.range * (0.55 + 0.45 * t), 0, TAU); ctx.fill();
    } else if (effect.type === "orbital") {
      ctx.globalAlpha = 0.35 * fade;
      ctx.beginPath(); ctx.arc(effect.x, effect.y, effect.range * (0.5 + 0.5 * t), 0, TAU); ctx.fill();
      ctx.globalAlpha = fade; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(effect.x, effect.y, effect.range * (0.5 + 0.5 * t), 0, TAU); ctx.stroke();
      ctx.fillStyle = core; ctx.globalAlpha = Math.max(0, 1 - t * 2.5);
      ctx.beginPath(); ctx.arc(effect.x, effect.y, effect.range * 0.45, 0, TAU); ctx.fill();
    } else if (effect.type === "implode") {
      ctx.globalAlpha = fade; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(effect.x, effect.y, Math.max(2, effect.range * (1.2 - t)), 0, TAU); ctx.stroke();
      ctx.fillStyle = core; ctx.globalAlpha = t > 0.6 ? (1 - t) * 2.5 : 0;
      ctx.beginPath(); ctx.arc(effect.x, effect.y, effect.range * 0.6, 0, TAU); ctx.fill();
    } else if (effect.type === "tracer") {
      ctx.globalAlpha = fade; ctx.lineWidth = 2; ctx.strokeStyle = core;
      ctx.beginPath(); ctx.moveTo(effect.x1, effect.y1); ctx.lineTo(effect.x2, effect.y2); ctx.stroke();
    } else if (effect.type === "repair") {
      if (t < 0.4) {
        ctx.globalAlpha = (1 - t / 0.4) * 0.9; ctx.lineWidth = 2.5; ctx.setLineDash([4, 5]);
        ctx.beginPath(); ctx.moveTo(effect.x1, effect.y1); ctx.lineTo(effect.x2, effect.y2); ctx.stroke();
        ctx.setLineDash([]);
      }
      if ((effect.amount ?? 0) > 0.05) {
        ctx.globalAlpha = fade; ctx.shadowBlur = 0;
        ctx.font = "bold 13px 'Press Start 2P', monospace"; ctx.textAlign = "center";
        ctx.fillStyle = "#0b1a10"; ctx.fillText(`+${effect.amount}`, effect.x + 1, effect.y - t * 18 + 1);
        ctx.fillStyle = "#7dffb0"; ctx.fillText(`+${effect.amount}`, effect.x, effect.y - t * 18);
      }
    } else if (effect.type === "fragments") {
      ctx.globalAlpha = fade; ctx.lineWidth = 2; ctx.strokeStyle = core;
      for (let i = 0; i < 10; i += 1) {
        const a = i * (TAU / 10) + 0.3;
        const d1 = effect.range * (0.3 + 0.6 * t); const d2 = d1 + 10;
        ctx.beginPath(); ctx.moveTo(effect.x + Math.cos(a) * d1, effect.y + Math.sin(a) * d1);
        ctx.lineTo(effect.x + Math.cos(a) * d2, effect.y + Math.sin(a) * d2); ctx.stroke();
      }
    }
    ctx.restore();
    return true;
  }

  #registerUnlock(weapon) {
    if (this.#unlocked) return;
    this.#unlocked = true;
    this.#onWeaponUnlocked?.({ id: weapon.id, name: weapon.name, description: weapon.description ?? weapon.name });
  }

  #colors(tier, weaponId = this.#weaponId) {
    return (TIER_COLORS[weaponId] ?? TIER_COLORS["pulse-rifle"])[Math.max(0, Math.min(2, tier ?? 0))];
  }

  render(ctx, owner = null) {
    this.#renderObjects(ctx, owner);
    for (const effect of this.#effects) {
      if (this.#renderNewEffect(ctx, effect)) continue;
      const [color, core] = this.#colors(effect.tier, effect.weapon);
      const fade = Math.max(0, 1 - effect.age / effect.duration);
      ctx.save(); ctx.globalAlpha = fade;
      ctx.strokeStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 18; ctx.lineWidth = 3 + (effect.tier ?? 0) * 1.5;
      if (effect.type === "cone") {
        const half = effect.half ?? Math.PI / 6;
        ctx.beginPath(); ctx.moveTo(effect.x, effect.y);
        ctx.arc(effect.x, effect.y, effect.range, effect.angle - half, effect.angle + half);
        ctx.closePath();
        if ((effect.tier ?? 0) > 0) { ctx.fillStyle = color; ctx.globalAlpha = fade * 0.18; ctx.fill(); ctx.globalAlpha = fade; }
        ctx.stroke();
      } else if (effect.type === "chain") {
        for (const segment of effect.segments) {
          ctx.beginPath(); ctx.moveTo(segment.x1, segment.y1); ctx.lineTo(segment.x2, segment.y2); ctx.stroke();
          if ((effect.tier ?? 0) > 0) {
            ctx.strokeStyle = core; ctx.lineWidth = 1.2;
            ctx.beginPath(); ctx.moveTo(segment.x1, segment.y1); ctx.lineTo(segment.x2, segment.y2); ctx.stroke();
            ctx.strokeStyle = color; ctx.lineWidth = 3 + effect.tier * 1.5;
          }
        }
      } else if (effect.type === "nova" || effect.type === "starburst") {
        const t = 1 - fade;
        ctx.beginPath(); ctx.arc(effect.x, effect.y, effect.range * (0.3 + 0.7 * t), 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = color; ctx.globalAlpha = fade * 0.25;
        ctx.beginPath(); ctx.arc(effect.x, effect.y, effect.range * (0.3 + 0.7 * t), 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
    for (const projectile of this.#projectiles) {
      ctx.save();
      const [tierColor, tierCore] = this.#colors(projectile.tier, projectile.weapon);
      const color = projectile.buffTier === "green" ? "#39ff88" : projectile.buffTier === "red" ? "#ff3158" : tierColor;
      const core = projectile.buffTier === "green" ? "#e5ffef" : projectile.buffTier === "red" ? "#fff0f3" : tierCore;
      // Rastro: mais longo nas armas evoluídas.
      const trail = projectile.star ? 0.06 : 0.012 + (projectile.tier ?? 0) * 0.012;
      if (trail > 0.012 || projectile.star) {
        ctx.strokeStyle = color; ctx.globalAlpha = 0.55; ctx.lineCap = "round";
        ctx.lineWidth = projectile.radius * 1.4;
        ctx.beginPath(); ctx.moveTo(projectile.x - projectile.vx * trail, projectile.y - projectile.vy * trail); ctx.lineTo(projectile.x, projectile.y); ctx.stroke();
        ctx.globalAlpha = 1;
      }
      ctx.shadowColor = color; ctx.shadowBlur = projectile.empowered || projectile.star ? 26 : 16;
      ctx.fillStyle = projectile.star ? color : core;
      ctx.beginPath(); ctx.arc(projectile.x, projectile.y, projectile.radius, 0, Math.PI * 2); ctx.fill();
      if (projectile.star) {
        ctx.fillStyle = "#ffffff";
        ctx.beginPath(); ctx.arc(projectile.x, projectile.y, projectile.radius * 0.45, 0, Math.PI * 2); ctx.fill();
      }
      if (projectile.empowered) {
        ctx.strokeStyle = color; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(projectile.x, projectile.y, projectile.radius + 3, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    }
  }

  reset() {
    this.#projectiles = []; this.#effects = []; this.#cooldown = 0; this.#unlocked = false; this.#shotCount = 0; this.#level = 0;
    this.#objects = []; this.#beams = []; this.#lastPos = null; this.#trail = 0; this.#lastMods = null;
  }

  // Multijogador: só o necessário para desenhar disparos e efeitos no convidado.
  get netState() {
    return {
      lv: this.#level,
      wid: this.#weaponId,
      an: { x: Math.round(this.#anchor.x), y: Math.round(this.#anchor.y) },
      o: toWireList(this.#objects),
      bm: this.#beams.map((item) => ({ x1: Math.round(item.x1), y1: Math.round(item.y1), x2: Math.round(item.x2), y2: Math.round(item.y2), w: item.width, t: item.tier, age: item.age })),
      p: this.#projectiles.map((projectile) => ({
        x: Math.round(projectile.x), y: Math.round(projectile.y),
        vx: Math.round(projectile.vx), vy: Math.round(projectile.vy),
        radius: projectile.radius, remaining: Math.round(projectile.remaining),
        empowered: projectile.empowered, buffTier: projectile.buffTier, tier: projectile.tier, star: projectile.star, weapon: projectile.weapon,
      })),
      e: toWireList(this.#effects),
      sc: this.#shotCount,
    };
  }

  applyNetState(state) {
    if (!state) return;
    if (Number.isFinite(state.lv)) this.#level = state.lv;
    if (Number.isFinite(state.sc)) this.#shotCount = state.sc;
    if (state.wid && WEAPONS[state.wid]) this.#weaponId = state.wid;
    if (state.an) this.#anchor = state.an;
    this.#objects = Array.isArray(state.o) ? state.o : [];
    this.#beams = Array.isArray(state.bm) ? state.bm.map((item) => ({ x1: item.x1, y1: item.y1, x2: item.x2, y2: item.y2, width: item.w, tier: item.t, age: item.age })) : [];
    this.#projectiles = Array.isArray(state.p) ? state.p.map((projectile) => ({ ...projectile, hitEnemies: new Set() })) : [];
    this.#effects = Array.isArray(state.e) ? state.e : [];
  }

  advanceNet(deltaTime) {
    for (const projectile of this.#projectiles) {
      projectile.x += projectile.vx * deltaTime;
      projectile.y += projectile.vy * deltaTime;
    }
    this.#effects = this.#effects.filter((effect) => (effect.age += deltaTime) < effect.duration);
    for (const item of this.#objects) item.age = (item.age ?? 0) + deltaTime;
    this.#beams = this.#beams.filter((item) => (item.age += deltaTime) < 0.16);
  }

  get level() { return this.#level; }
  // Total de disparos (os sons da partida tocam quando ele aumenta).
  get shotCount() { return this.#shotCount; }
  // Nome muda nas evoluções (nível 5 e 10).
  get weapon() {
    const base = WEAPONS[this.#weaponId];
    const evolution = weaponEvolution(this.#weaponId, this.#level);
    return evolution.level > 0 ? { ...base, name: `${evolution.name}${evolution.tier === 0 || evolution.level % 5 ? ` +${evolution.level}` : ""}` } : base;
  }
}
