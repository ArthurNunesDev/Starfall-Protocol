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
const byDistance = (from) => (a, b) => distance(a, from) - distance(b, from);

// Cores de cada arma por estágio de evolução (original, evolução 5, evolução 10).
const TIER_COLORS = Object.freeze({
  "pulse-rifle": [["#58eaff", "#a9f7ff"], ["#7fb8ff", "#ffffff"], ["#ffcf5a", "#fff6d8"]],
  "shock-cannon": [["#ffb14d", "#ffe2b8"], ["#ff7a3d", "#ffd2b0"], ["#ffd36b", "#fff3c8"]],
  "gauss-rifle": [["#b19aff", "#eee6ff"], ["#c58bff", "#ffffff"], ["#e06bff", "#1a0624"]],
  "arc-emitter": [["#65ead8", "#d8fff8"], ["#8af5ff", "#ffffff"], ["#e0a8ff", "#ffffff"]],
  "nano-lance": [["#a3f05c", "#eaffd6"], ["#7dffb0", "#ffffff"], ["#ffe36b", "#fffbe0"]],
  "plasma-shotgun": [["#ff5ad1", "#ffe3f6"], ["#b06bff", "#ffffff"], ["#5affe0", "#e6fffa"]],
  "rotary-minigun": [["#ffd84d", "#fff6c8"], ["#ffb04d", "#ffffff"], ["#ff6b4d", "#fff0e0"]],
  "rocket-launcher": [["#ff8a3d", "#ffe2b8"], ["#ff5a3d", "#ffffff"], ["#ffd23d", "#fffbe0"]],
  "sniper-rifle": [["#ff4d5e", "#ffe0e4"], ["#ff8a4d", "#ffffff"], ["#ffe36b", "#ffffff"]],
  "flamethrower": [["#ff8a2a", "#ffe08a"], ["#4da6ff", "#e0f2ff"], ["#ff4d2a", "#fff0a0"]],
  "disc-launcher": [["#5ef2d0", "#e0fff7"], ["#7fd8ff", "#ffffff"], ["#c08bff", "#ffffff"]],
  "twin-pistols": [["#ffcf5a", "#fff6d8"], ["#8ff2ff", "#ffffff"], ["#ff9af0", "#ffffff"]],
  "cryo-cannon": [["#8fe6ff", "#ffffff"], ["#6bb8ff", "#ffffff"], ["#d8f6ff", "#ffffff"]],
  "pulse-crossbow": [["#9cf55a", "#efffe0"], ["#5af5b0", "#ffffff"], ["#fff05a", "#ffffff"]],
  "mag-harpoon": [["#6b9cff", "#e0eaff"], ["#ff5a7a", "#ffe0e8"], ["#c06bff", "#ffffff"]],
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
  // Coisas que ficam no mapa: virotes cravados e poças de fogo.
  #objects = [];
  #anchor = { x: 0, y: 0 };
  // Metralhadora Rotativa: quanto os canos já giraram (0 a 1).
  #spin = 0;
  // Recuo da arma no desenho (segundos que faltam) e qual pistola atirou.
  #recoil = 0;
  #side = 0;
  // Rifle de Precisão: ponto da mira laser e quanto falta para o tiro (0 a 1).
  #sight = null;
  #interval = 1;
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
    // Virotes já cravados ainda explodem; o resto é da arma antiga.
    this.#objects = this.#objects.filter((item) => item.kind === "bolt");
    this.#spin = 0;
    this.#sight = null;
    return true;
  }

  update(player, enemyManager, deltaTime, mouseWorldPosition = null, modifiers = {}) {
    this.#cooldown = Math.max(0, this.#cooldown - deltaTime);
    this.#recoil = Math.max(0, this.#recoil - deltaTime);
    this.#effects = this.#effects.filter((effect) => (effect.age += deltaTime) < effect.duration);
    const evolution = weaponEvolution(this.#weaponId, modifiers.weaponLevel ?? this.#level);
    this.#level = evolution.level;
    const base = WEAPONS[this.#weaponId];
    this.#anchor = { x: player.x, y: player.y };
    // Alcance: aprimoramentos e evolução aumentam a mira e o percurso dos tiros.
    const rangeScale = (modifiers.range ?? 1) * evolution.range;
    // Área das explosões: aprimoramentos de alcance + evolução.
    const areaScale = (modifiers.range ?? 1) * evolution.area;
    const weapon = {
      ...base,
      targetRange: base.targetRange * rangeScale,
      projectileRange: base.projectileRange ? base.projectileRange * rangeScale : base.projectileRange,
      area: base.area ? base.area * areaScale : base.area,
    };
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
    // Espreitador invisível não entra na mira (mas tiros e explosões ainda acertam).
    const visible = obstacles
      ? targets.filter((enemy) => !enemy.cloaked && Math.hypot(enemy.x - player.x, enemy.y - player.y) <= weapon.targetRange + 160 && obstacles.lineClear(player, enemy, 2))
      : targets.filter((enemy) => !enemy.cloaked);
    // Mira pelo cursor: a arma aponta exatamente para o mouse e só escolhe
    // inimigos que estejam nessa direção. Sem cursor (ou no modo automático),
    // continua mirando sozinha no mais próximo.
    const manual = modifiers.aimMode === "mouse" && mouseWorldPosition
      && Math.hypot(mouseWorldPosition.x - player.x, mouseWorldPosition.y - player.y) > 4;
    const aimAngle = manual ? Math.atan2(mouseWorldPosition.y - player.y, mouseWorldPosition.x - player.x) : null;
    let target = manual
      ? this.#selectAimedTarget(player, visible, weapon.targetRange, aimAngle, mouseWorldPosition)
      : this.#selectTarget(player, visible, weapon.targetRange, mouseWorldPosition);
    // Rifle de Precisão: mira no inimigo mais forte à vista (o do cursor tem prioridade).
    if (base.mode === "sniper" && !manual) target = this.#selectStrongest(player, visible, weapon.targetRange, mouseWorldPosition) ?? target;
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
    this.#updateObjects(targets, enemyManager, deltaTime, this.#lastMods ?? mods);
    const armed = modifiers.paused !== true;
    // Metralhadora: os canos aceleram enquanto há alvo e desaceleram sem ele.
    if (base.mode === "minigun") {
      this.#spin = armed && target
        ? Math.min(1, this.#spin + deltaTime * evolution.spin / (base.spinUp ?? 1.4))
        : Math.max(0, this.#spin - deltaTime / 0.8);
    }
    this.#sight = base.mode === "sniper" && armed && target
      ? { x: Math.round(target.x), y: Math.round(target.y), r: Math.round((1 - Math.min(1, this.#cooldown / Math.max(0.01, this.#interval))) * 100) / 100 }
      : null;
    if (!armed || this.#cooldown > 0 || !target) {
      this.#updateProjectiles(targets, deltaTime, obstacles, enemyManager);
      return;
    }

    // No modo cursor o tiro sai para onde a arma aponta; só corrige alguns
    // graus quando o inimigo está quase na linha (ajuda leve de mira).
    const targetAngle = Math.atan2(target.y - player.y, target.x - player.x);
    const angle = manual && Math.abs(normalizeAngle(targetAngle - aimAngle)) > AIM_ASSIST ? aimAngle : targetAngle;
    const interval = base.mode === "minigun"
      ? base.fireInterval + ((base.minInterval ?? 0.1) - base.fireInterval) * this.#spin
      : weapon.fireInterval;
    this.#cooldown = interval / Math.max(0.1, (modifiers.fireRate ?? 1) * evolution.fireRate);
    this.#interval = this.#cooldown;
    this.#recoil = 0.12;
    // Disparo Eco: chance de atirar de novo logo em seguida (o eco não ecoa).
    const isEcho = this.#echoShot;
    if (!this.#echoShot && (modifiers.echo ?? 0) > 0 && Math.random() < modifiers.echo) {
      this.#cooldown = 0.12;
      this.#echoShot = true;
    } else this.#echoShot = false;
    mods.isEcho = isEcho;
    this.#shotCount += 1;
    // Aprimoramentos que contam disparos (Gatilho de Ritmo); armas muito rápidas
    // (metralhadora, lança-chamas) contam 1 a cada alguns tiros.
    if (this.#shotCount % (base.procEvery ?? 1) === 0) modifiers.onFire?.(player);
    this.#fireMode(player, target, visible, targets, weapon, enemyManager, obstacles, mods, angle);
    this.#fireExtraTargets(player, target, visible, targets, weapon, enemyManager, obstacles, mods);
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
      this.#fireMode(player, other, weapon.mode === "chain" ? [other] : visible, targets, weapon, enemyManager, obstacles, extraMods, angle);
    }
  }

  // Um disparo da arma em uso, do jeito dela.
  #fireMode(player, target, visible, targets, weapon, enemyManager, obstacles, mods, angle) {
    switch (weapon.mode) {
      case "cone": return this.#fireCone(player, visible, weapon, angle, enemyManager, mods);
      case "chain": return this.#fireChain(player, target, visible, targets, weapon, enemyManager, obstacles, mods);
      case "spread": return this.#fireSpread(player, weapon, mods, angle);
      case "minigun": return this.#fireMinigun(player, weapon, mods, angle);
      case "rocket": return this.#fireRockets(player, target, visible, weapon, mods, angle);
      case "sniper": return this.#fireSniper(player, targets, weapon, enemyManager, obstacles, mods, angle);
      case "flame": return this.#fireFlame(player, visible, weapon, enemyManager, mods, angle);
      case "disc": return this.#fireDiscs(player, weapon, mods, angle);
      case "dual": return this.#firePistols(player, target, visible, weapon, mods, angle);
      case "cryo": return this.#fireCryo(player, weapon, mods, angle);
      case "bolt": return this.#fireBolts(player, weapon, mods, angle);
      case "harpoon": return this.#fireHarpoons(player, weapon, mods, angle);
      default: return this.#fireProjectiles(player, weapon, mods, angle, target);
    }
  }

  // Inimigo com mais vida à vista (o que está sob o cursor vem primeiro).
  #selectStrongest(player, targets, range, mouse) {
    let best = null;
    for (const enemy of targets) {
      if (distance(enemy, player) > range) continue;
      if (mouse && distance(enemy, mouse) <= Math.max(enemy.radius, 18)) return enemy;
      if (!best || enemy.health > best.health) best = enemy;
    }
    return best;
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
    if (evolution?.burn > 0) enemy.applyBurn?.(evolution.burn * (modifiers.damage ?? 1), 3, this.owner, "fire");
    if (evolution?.mark > 0) enemy.applyDamageTakenMultiplier(1 + evolution.mark, 3, "void-mark");
    if (proc) modifiers.onHit?.(enemy, hit.damage, hit.crit, evolution, this.#weaponId);
    if (wasAlive && enemy.dead) {
      if (evolution?.killRefund > 0) this.#cooldown = Math.max(0, this.#cooldown - evolution.killRefund);
      this.#onEnemyDefeated?.({ id: enemy.type, name: enemy.name, description: enemy.description ?? "Ameaça neutralizada: " + enemy.name + ".", enemy });
    }
    void enemyManager;
    return true;
  }

  #fireCone(player, targets, weapon, angle, enemyManager, modifiers) {
    const evolution = modifiers.evolution;
    const halfAngle = Math.min(Math.PI, ((weapon.arc ?? 60) / 2) * (Math.PI / 180) * evolution.cone * (1 + 0.3 * (modifiers.bonusPierce ?? 0)));
    const damage = weapon.damage * (modifiers.damage ?? 1);
    const hitSet = new Set();
    for (const swing of [angle]) {
      this.#effects.push({ type: "cone", x: player.x, y: player.y, angle: swing, half: halfAngle, age: 0, duration: 0.2, tier: evolution.tier, range: weapon.targetRange, weapon: this.#weaponId });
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
    const spawned = [];
    for (const projectile of this.#projectiles) {
      if (projectile.remaining <= 0) continue;
      if (projectile.kind === "rocket") this.#steerRocket(projectile, deltaTime);
      // Disco e arpão voltando para a mão do operador.
      if (projectile.returning && this.#steerHome(projectile, deltaTime, targets, enemyManager)) continue;
      const startX = projectile.x; const startY = projectile.y;
      const travel = Math.hypot(projectile.vx, projectile.vy) * deltaTime;
      projectile.x += projectile.vx * deltaTime; projectile.y += projectile.vy * deltaTime;
      if (projectile.kind === "harpoon" && projectile.returning) this.#dragHooked(projectile, projectile.x - startX, projectile.y - startY);
      if (!projectile.returning) projectile.remaining -= travel;
      const blocked = !projectile.returning && obstacles?.pointBlocked(projectile.x, projectile.y);
      if (blocked || projectile.remaining <= 0) {
        this.#endFlight(projectile, targets, enemyManager, spawned);
        if (projectile.remaining <= 0 || blocked) continue;
      }
      if (projectile.kind === "harpoon" && projectile.returning) continue;
      const seen = projectile.returning ? projectile.returnHits : projectile.hitEnemies;
      for (const enemy of targets) {
        if (enemy.dead || enemy.removed || enemy.exploding || seen.has(enemy)) continue;
        if (Math.hypot(enemy.x - projectile.x, enemy.y - projectile.y) > enemy.radius + projectile.radius) continue;
        if (this.#impact(projectile, enemy, targets, enemyManager, spawned)) break;
      }
    }
    this.#projectiles = this.#projectiles.filter((projectile) => projectile.remaining > 0).concat(spawned);
  }

  // Acerto de um projétil; devolve true quando ele para de procurar alvos neste quadro.
  #impact(projectile, enemy, targets, enemyManager, spawned) {
    const mods = projectile.modifiers ?? {};
    const distanceFromOrigin = Math.hypot(enemy.x - projectile.originX, enemy.y - projectile.originY);
    enemy.lastHitDistance = distanceFromOrigin;
    if (projectile.returning) projectile.returnHits.add(enemy);
    else projectile.hitEnemies.add(enemy);
    switch (projectile.kind) {
      case "rocket":
        this.#hit(enemy, projectile.damage, mods, enemyManager, distanceFromOrigin);
        this.#explodeRocket(projectile, targets, enemyManager, enemy);
        return true;
      case "cryo":
        this.#hit(enemy, projectile.damage, mods, enemyManager, distanceFromOrigin);
        enemy.applyChill?.(projectile.chillAmount ?? 0.4, 2.5);
        this.#shatter(projectile, enemy, spawned);
        projectile.pierce -= 1;
        if (projectile.pierce <= 0) projectile.remaining = 0;
        return projectile.pierce <= 0;
      case "bolt":
        this.#hit(enemy, projectile.damage, mods, enemyManager, distanceFromOrigin);
        this.#stickBolt(projectile, enemy);
        projectile.remaining = 0;
        return true;
      case "disc":
        this.#hit(enemy, projectile.damage, mods, enemyManager, distanceFromOrigin);
        if (projectile.returning) return false;
        this.#bounceDisc(projectile, targets);
        return true;
      case "harpoon":
        this.#hit(enemy, projectile.damage * (projectile.hooked.length ? 0.75 : 1), mods, enemyManager, distanceFromOrigin);
        if (enemy.type !== "boss" && !enemy.dead) projectile.hooked.push({ enemy, dragged: 0 });
        projectile.pierce -= 1;
        if (projectile.pierce <= 0) this.#startReturn(projectile);
        return projectile.pierce <= 0;
      default:
        break;
    }
    this.#hit(enemy, projectile.damage, mods, enemyManager, distanceFromOrigin, projectile.proc !== false);
    // Escopeta: cada bola empurra; na Aniquiladora, explode em volta.
    if (projectile.knock > 0 && enemy.type !== "boss") {
      const speed = Math.hypot(projectile.vx, projectile.vy) || 1;
      const push = projectile.knock * (GIANTS.has(enemy.type) ? 0.35 : 1);
      enemy.x += projectile.vx / speed * push; enemy.y += projectile.vy / speed * push;
    }
    if (projectile.burst > 0) {
      this.#blast(enemy.x, enemy.y, 36, projectile.damage * projectile.burst, mods, enemyManager, targets, { type: "explosion", proc: false, skip: new Set([enemy]) });
    }
    if (projectile.kind === "shard") enemy.applyChill?.(projectile.chillAmount ?? 0.2, 1.5);
    // Estrela do Canhão Estelar: explode em área no primeiro acerto.
    if (projectile.star) {
      this.#effects.push({ type: "starburst", x: projectile.x, y: projectile.y, age: 0, duration: 0.45, tier: 2, range: 95 });
      for (const other of targets) {
        if (other === enemy || other.dead) continue;
        if (Math.hypot(other.x - projectile.x, other.y - projectile.y) <= 95 + other.radius) this.#hit(other, projectile.damage * 0.5, mods, enemyManager);
      }
    }
    projectile.pierce -= 1;
    if (projectile.pierce > 0) return false;
    // Ricochete: procura outro inimigo perto e muda de direção.
    if (projectile.ricochet > 0) {
      const next = targets.filter((other) => !other.dead && !projectile.hitEnemies.has(other)
        && Math.hypot(other.x - projectile.x, other.y - projectile.y) <= 220)
        .sort(byDistance(projectile))[0];
      if (next) {
        const speed = Math.hypot(projectile.vx, projectile.vy);
        const a = Math.atan2(next.y - projectile.y, next.x - projectile.x);
        projectile.vx = Math.cos(a) * speed; projectile.vy = Math.sin(a) * speed;
        projectile.remaining = 260; projectile.ricochet -= 1; projectile.pierce = 1;
        return true;
      }
    }
    projectile.remaining = 0;
    return true;
  }

  // Fim do percurso (ou parede): foguete explode, esfera se estilhaça,
  // virote crava no chão, disco e arpão voltam.
  #endFlight(projectile, targets, enemyManager, spawned) {
    if (projectile.kind === "rocket") this.#explodeRocket(projectile, targets, enemyManager, null);
    else if (projectile.kind === "cryo") { this.#shatter(projectile, null, spawned); projectile.remaining = 0; }
    else if (projectile.kind === "bolt") { this.#stickBolt(projectile, null); projectile.remaining = 0; }
    else if (projectile.kind === "disc" || projectile.kind === "harpoon") this.#startReturn(projectile);
    else projectile.remaining = 0;
  }

  // ---------- Armas novas ----------

  // Projétil comum das armas novas (cada uma muda o que precisa em props).
  #spawn(player, angle, weapon, mods, props = {}) {
    const evolution = mods.evolution;
    const speed = (props.speed ?? weapon.projectileSpeed) * evolution.speed;
    const projectile = {
      x: player.x + Math.cos(angle) * 26, y: player.y + Math.sin(angle) * 26,
      vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      originX: player.x, originY: player.y,
      damage: weapon.damage * (mods.damage ?? 1),
      radius: (weapon.projectileRadius ?? 4) * evolution.size,
      remaining: weapon.projectileRange ?? weapon.targetRange,
      pierce: mods.focus ? 999 : (weapon.pierce ?? 1) + (mods.bonusPierce ?? 0),
      ricochet: 0,
      tier: evolution.tier,
      weapon: this.#weaponId,
      kind: weapon.mode,
      modifiers: mods,
      hitEnemies: new Set(),
      empowered: mods.ultimateTier !== null && mods.ultimateTier !== undefined,
      buffTier: mods.ultimateTier ?? null,
      ...props,
    };
    delete projectile.speed;
    this.#projectiles.push(projectile);
    return projectile;
  }

  #muzzle(player, angle, size = 1, side = 0) {
    const nx = -Math.sin(angle); const ny = Math.cos(angle);
    this.#effects.push({
      type: "muzzle", x: player.x + Math.cos(angle) * 30 + nx * side, y: player.y + Math.sin(angle) * 30 + ny * side,
      angle, size, age: 0, duration: 0.09, tier: this.#lastMods?.evolution?.tier ?? 0, weapon: this.#weaponId,
    });
  }

  // Escopeta de Plasma: leque de bolas que empurram.
  #fireSpread(player, weapon, mods, angle) {
    const evolution = mods.evolution;
    const pellets = (weapon.pellets ?? 6) + evolution.count;
    const arc = ((weapon.arc ?? 42) * Math.PI / 180) * evolution.cone;
    for (let i = 0; i < pellets; i += 1) {
      const t = pellets === 1 ? 0 : i / (pellets - 1) - 0.5;
      this.#spawn(player, angle + t * arc + (Math.random() - 0.5) * 0.05, weapon, mods, {
        speed: weapon.projectileSpeed * (0.9 + Math.random() * 0.2),
        knock: (weapon.knock ?? 12) * evolution.knock, burst: evolution.nova, proc: i % 2 === 0,
      });
    }
    this.#muzzle(player, angle, 1.5);
  }

  // Metralhadora Rotativa: balas rápidas com um pouco de dispersão.
  #fireMinigun(player, weapon, mods, angle) {
    const evolution = mods.evolution;
    const count = evolution.projectiles;
    for (let i = 0; i < count; i += 1) {
      const side = (i - (count - 1) / 2) * 9;
      const projectile = this.#spawn(player, angle + (Math.random() - 0.5) * 0.14, weapon, mods, {
        ricochet: evolution.ricochet, proc: this.#shotCount % (weapon.procEvery ?? 3) === 0,
      });
      projectile.x += -Math.sin(angle) * side; projectile.y += Math.cos(angle) * side;
    }
    this.#muzzle(player, angle, 0.8);
  }

  // Lança-Foguetes: foguetes que aceleram e procuram o alvo.
  #fireRockets(player, target, visible, weapon, mods, angle) {
    const evolution = mods.evolution;
    const count = 1 + evolution.count;
    const aims = [target, ...visible
      .filter((enemy) => enemy !== target && distance(enemy, player) <= weapon.targetRange)
      .sort(byDistance(player))
      .slice(0, count - 1)];
    for (let i = 0; i < count; i += 1) {
      const launch = angle + (i - (count - 1) / 2) * 0.4;
      this.#spawn(player, launch, weapon, mods, {
        aim: aims[i] ?? target, maxSpeed: (weapon.maxSpeed ?? 720) * evolution.speed,
        turn: 1.4 + evolution.homing * 1.8, area: weapon.area, splash: weapon.splash ?? 0.6, pierce: 1, smoke: 0,
      });
    }
    this.#muzzle(player, angle, 1.3);
  }

  #steerRocket(rocket, deltaTime) {
    let speed = Math.hypot(rocket.vx, rocket.vy);
    speed = Math.min(rocket.maxSpeed ?? 720, speed + 900 * deltaTime);
    let heading = Math.atan2(rocket.vy, rocket.vx);
    const aim = rocket.aim;
    if (aim && !aim.dead && !aim.removed) {
      const wanted = Math.atan2(aim.y - rocket.y, aim.x - rocket.x);
      const turn = Math.max(-1, Math.min(1, normalizeAngle(wanted - heading))) * (rocket.turn ?? 1.4) * deltaTime * 2.2;
      heading += turn;
    }
    rocket.vx = Math.cos(heading) * speed; rocket.vy = Math.sin(heading) * speed;
    rocket.smoke = (rocket.smoke ?? 0) - deltaTime;
    if (rocket.smoke <= 0) {
      rocket.smoke = 0.035;
      this.#effects.push({ type: "smoke", x: rocket.x - Math.cos(heading) * 10, y: rocket.y - Math.sin(heading) * 10, age: 0, duration: 0.5, tier: rocket.tier, weapon: rocket.weapon });
    }
  }

  #explodeRocket(rocket, targets, enemyManager, direct) {
    if (rocket.exploded) return;
    rocket.exploded = true;
    rocket.remaining = 0;
    this.#blast(rocket.x, rocket.y, rocket.area ?? 75, rocket.damage * (rocket.splash ?? 0.6), rocket.modifiers ?? {}, enemyManager, targets, {
      type: "explosion", skip: direct ? new Set([direct]) : null, weapon: rocket.weapon, tier: rocket.tier,
    });
  }

  // Rifle de Precisão: tiro instantâneo que atravessa os inimigos na linha.
  #fireSniper(player, targets, weapon, enemyManager, obstacles, mods, angle) {
    const evolution = mods.evolution;
    const dx = Math.cos(angle); const dy = Math.sin(angle);
    const range = weapon.targetRange + 80;
    const along = [];
    for (const enemy of targets) {
      const px = enemy.x - player.x; const py = enemy.y - player.y;
      const t = px * dx + py * dy;
      if (t < 0 || t > range + enemy.radius) continue;
      if (Math.abs(px * dy - py * dx) > enemy.radius + 3) continue;
      if (obstacles && !obstacles.lineClear(player, enemy, 2)) continue;
      along.push({ enemy, t });
    }
    along.sort((a, b) => a.t - b.t);
    const max = mods.focus ? Infinity : 1 + (weapon.pierce ?? 2) + (mods.bonusPierce ?? 0);
    const hits = along.slice(0, max);
    let end = range;
    if (hits.length && hits.length >= max) end = hits[hits.length - 1].t;
    // O tiro para na primeira parede.
    if (obstacles) {
      for (let step = 30; step < end; step += 14) {
        if (obstacles.pointBlocked(player.x + dx * step, player.y + dy * step)) { end = step; break; }
      }
    }
    for (const { enemy, t } of hits) if (t <= end + enemy.radius) this.#hit(enemy, weapon.damage * (mods.damage ?? 1), mods, enemyManager, t);
    this.#effects.push({
      type: "rail", x1: player.x + dx * 34, y1: player.y + dy * 34, x2: player.x + dx * end, y2: player.y + dy * end,
      age: 0, duration: 0.4, tier: evolution.tier, weapon: this.#weaponId,
    });
    this.#muzzle(player, angle, 1.6);
  }

  // Lança-Chamas: jato contínuo em cone que queima.
  #fireFlame(player, visible, weapon, enemyManager, mods, angle) {
    const evolution = mods.evolution;
    const range = weapon.targetRange;
    const half = ((weapon.arc ?? 40) / 2) * (Math.PI / 180) * evolution.cone;
    const proc = this.#shotCount % (weapon.procEvery ?? 5) === 0;
    const burn = (weapon.burn ?? 0.25) * (1 + evolution.burn) * (mods.damage ?? 1);
    for (const enemy of visible) {
      const dx = enemy.x - player.x; const dy = enemy.y - player.y; const d = Math.hypot(dx, dy);
      if (d > range + enemy.radius) continue;
      const delta = Math.abs(normalizeAngle(Math.atan2(dy, dx) - angle));
      if (delta > half + Math.min(0.8, enemy.radius / Math.max(d, 1))) continue;
      this.#hit(enemy, weapon.damage * (mods.damage ?? 1), mods, enemyManager, d, proc);
      enemy.applyBurn?.(burn, 2, this.owner, "fire");
    }
    const muzzleX = player.x + Math.cos(angle) * 30; const muzzleY = player.y + Math.sin(angle) * 30;
    for (let i = 0; i < 3; i += 1) {
      const a = angle + (Math.random() - 0.5) * half * 1.7;
      const speed = range * (2.1 + Math.random() * 0.7);
      this.#effects.push({
        type: "flame", x: muzzleX, y: muzzleY, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
        size: 0.7 + Math.random() * 0.6, age: 0, duration: 0.36 + Math.random() * 0.1, tier: evolution.tier, weapon: this.#weaponId,
      });
    }
    // Inferno: poças de fogo no chão (até 6).
    if (evolution.count > 0 && this.#shotCount % 6 === 0) {
      const d = range * (0.45 + Math.random() * 0.45);
      const pools = this.#objects.filter((item) => item.kind === "fire");
      if (pools.length >= 6) pools[0].done = true;
      this.#objects = this.#objects.filter((item) => !item.done);
      this.#objects.push({
        kind: "fire", x: player.x + Math.cos(angle) * d, y: player.y + Math.sin(angle) * d, r: 36, life: 2.6, tick: 0,
        damage: weapon.damage * 2 * (mods.damage ?? 1), age: 0, tier: evolution.tier, weapon: this.#weaponId, mods,
      });
    }
  }

  // Lançador de Discos: serra que ricocheteia entre inimigos e volta.
  #fireDiscs(player, weapon, mods, angle) {
    const evolution = mods.evolution;
    const count = evolution.projectiles;
    for (let i = 0; i < count; i += 1) {
      this.#spawn(player, angle + (i - (count - 1) / 2) * 0.35, weapon, mods, {
        bounces: (weapon.bounces ?? 3) + evolution.ricochet, returning: false, pierce: 1, ricochet: 0,
      });
    }
  }

  #bounceDisc(disc, targets) {
    if (disc.bounces > 0) {
      const next = targets
        .filter((enemy) => !enemy.dead && !disc.hitEnemies.has(enemy) && distance(enemy, disc) <= 240)
        .sort(byDistance(disc))[0];
      if (next) {
        const speed = Math.hypot(disc.vx, disc.vy);
        const a = Math.atan2(next.y - disc.y, next.x - disc.x);
        disc.vx = Math.cos(a) * speed; disc.vy = Math.sin(a) * speed;
        disc.bounces -= 1;
        disc.remaining = 280;
        return;
      }
    }
    this.#startReturn(disc);
  }

  #startReturn(projectile) {
    if (projectile.returning) return;
    projectile.returning = true;
    projectile.returnHits = new Set();
    projectile.remaining = 1;
    projectile.homeTime = 0;
  }

  // Volta para o operador; devolve true quando chegou (e some).
  #steerHome(projectile, deltaTime, targets, enemyManager) {
    const home = this.#anchor;
    const dx = home.x - projectile.x; const dy = home.y - projectile.y; const d = Math.hypot(dx, dy);
    projectile.homeTime = (projectile.homeTime ?? 0) + deltaTime;
    if (d < 26 || projectile.homeTime > 2.5) {
      projectile.remaining = 0;
      if (projectile.kind === "harpoon") this.#reelIn(projectile, targets, enemyManager);
      return true;
    }
    const speed = projectile.kind === "harpoon" ? 820 : Math.max(620, Math.hypot(projectile.vx, projectile.vy));
    projectile.vx = dx / d * speed; projectile.vy = dy / d * speed;
    return false;
  }

  // Pistolas Gêmeas: alternadas (ou juntas), a segunda em outro inimigo.
  #firePistols(player, target, visible, weapon, mods, angle) {
    const evolution = mods.evolution;
    const second = visible
      .filter((enemy) => enemy !== target && distance(enemy, player) <= weapon.targetRange)
      .sort(byDistance(player))[0] ?? target;
    const sides = evolution.double > 0 ? [-1, 1] : [this.#side === 0 ? -1 : 1];
    this.#side = 1 - this.#side;
    for (const side of sides) {
      const aim = side === 1 ? second : target;
      const a = aim === target ? angle : Math.atan2(aim.y - player.y, aim.x - player.x);
      const projectile = this.#spawn(player, a, weapon, mods, {});
      projectile.x += -Math.sin(angle) * side * 8; projectile.y += Math.cos(angle) * side * 8;
      this.#muzzle(player, a, 0.8, side * 8);
    }
    // Duelista Estelar: a cada 8 tiros, uma roda de 8 balas.
    if (evolution.charged > 0 && this.#shotCount % evolution.charged === 0) {
      for (let i = 0; i < 8; i += 1) this.#spawn(player, angle + i * (TAU / 8), weapon, mods, { proc: false });
    }
  }

  // Canhão Criogênico: esfera lenta que deixa lento e se estilhaça.
  #fireCryo(player, weapon, mods, angle) {
    const evolution = mods.evolution;
    this.#spawn(player, angle, weapon, mods, {
      pierce: 1 + evolution.pierce, shards: (weapon.shards ?? 5) + evolution.count,
      shardDamage: (weapon.shardDamage ?? 0.3) * (mods.damage ?? 1), chillAmount: (weapon.chill ?? 0.4) + evolution.chill,
    });
    this.#muzzle(player, angle, 1.2);
  }

  #shatter(orb, enemy, spawned) {
    const mods = orb.modifiers ?? {};
    const evolution = mods.evolution ?? {};
    // As lascas só congelam no Zero Absoluto.
    const shardMods = { ...mods, evolution: { ...evolution, stun: evolution.double > 0 ? evolution.stun * 0.5 : 0, chill: 0 } };
    const count = orb.shards ?? 5;
    const offset = Math.random() * TAU;
    for (let i = 0; i < count; i += 1) {
      const a = offset + i * (TAU / count);
      spawned.push({
        x: orb.x, y: orb.y, vx: Math.cos(a) * 430, vy: Math.sin(a) * 430, originX: orb.x, originY: orb.y,
        damage: orb.shardDamage ?? 0.3, radius: 3, remaining: 130, pierce: 1, ricochet: 0, tier: orb.tier, weapon: orb.weapon,
        kind: "shard", chillAmount: (orb.chillAmount ?? 0.4) * 0.5, modifiers: shardMods, proc: false,
        hitEnemies: new Set(enemy ? [enemy] : []),
      });
    }
    this.#effects.push({ type: "frost", x: orb.x, y: orb.y, range: 46, age: 0, duration: 0.4, tier: orb.tier, weapon: orb.weapon });
  }

  // Besta de Pulso: virotes que cravam e explodem depois.
  #fireBolts(player, weapon, mods, angle) {
    const evolution = mods.evolution;
    const count = evolution.projectiles;
    for (let i = 0; i < count; i += 1) {
      this.#spawn(player, angle + (i - (count - 1) / 2) * 0.16, weapon, mods, {
        pierce: 1, area: weapon.area, blast: (weapon.blastDamage ?? 1) * (mods.damage ?? 1),
        fuse: (weapon.fuse ?? 0.9) / Math.max(0.2, evolution.speed), nova: evolution.nova,
      });
    }
  }

  #stickBolt(bolt, enemy) {
    this.#objects.push({
      kind: "bolt", target: enemy, ox: enemy ? bolt.x - enemy.x : 0, oy: enemy ? bolt.y - enemy.y : 0,
      x: bolt.x, y: bolt.y, angle: Math.atan2(bolt.vy, bolt.vx), fuse: bolt.fuse ?? 0.9, area: bolt.area ?? 62,
      blast: bolt.blast ?? 1, nova: bolt.nova ?? 0, age: 0, tier: bolt.tier, weapon: bolt.weapon, mods: bolt.modifiers,
    });
  }

  // Arpão Magnético: atravessa, prende e arrasta os inimigos ao recolher.
  #fireHarpoons(player, weapon, mods, angle) {
    const evolution = mods.evolution;
    const count = evolution.projectiles;
    for (let i = 0; i < count; i += 1) {
      this.#spawn(player, angle + (i - (count - 1) / 2) * 0.3, weapon, mods, {
        pierce: (weapon.pierce ?? 3) + (mods.bonusPierce ?? 0), hooked: [], returning: false,
        pull: (weapon.pull ?? 110) * evolution.pull, nova: evolution.nova,
      });
    }
    this.#muzzle(player, angle, 1.1);
  }

  #dragHooked(harpoon, moveX, moveY) {
    const step = Math.hypot(moveX, moveY);
    if (step <= 0) return;
    for (const hook of harpoon.hooked) {
      const enemy = hook.enemy;
      if (enemy.dead || enemy.removed) continue;
      const limit = harpoon.pull * (GIANTS.has(enemy.type) ? 0.5 : 1);
      if (hook.dragged >= limit || distance(enemy, this.#anchor) < 52) continue;
      const move = Math.min(step, limit - hook.dragged);
      enemy.x += moveX / step * move; enemy.y += moveY / step * move;
      hook.dragged += move;
    }
  }

  #reelIn(harpoon, targets, enemyManager) {
    harpoon.hooked = [];
    // Ímã Colossal: pulso magnético em volta do operador.
    if (harpoon.nova > 0) {
      this.#blast(this.#anchor.x, this.#anchor.y, 110, harpoon.damage * harpoon.nova, harpoon.modifiers ?? {}, enemyManager, targets, {
        type: "explosion", knock: 30, weapon: harpoon.weapon, tier: harpoon.tier,
      });
    }
  }

  // Explosão em área: fere (e empurra) todos no raio. "amount" já é o dano final.
  #blast(x, y, r, amount, mods, enemyManager, targets, { knock = 0, type = "explosion", proc = true, skip = null, weapon = this.#weaponId, tier = null } = {}) {
    this.#effects.push({ type, x, y, range: r, age: 0, duration: 0.45, tier: tier ?? mods.evolution?.tier ?? 0, weapon });
    const hits = [];
    for (const enemy of targets) {
      if (enemy.dead || enemy.removed || skip?.has(enemy)) continue;
      const dx = enemy.x - x; const dy = enemy.y - y; const d = Math.hypot(dx, dy);
      if (d > r + enemy.radius) continue;
      hits.push(enemy);
      this.#hit(enemy, amount, mods, enemyManager, d, proc);
      if (knock > 0 && d > 0.001 && enemy.type !== "boss") {
        const push = knock * (GIANTS.has(enemy.type) ? 0.3 : 1);
        enemy.x += dx / d * push; enemy.y += dy / d * push;
      }
    }
    return hits;
  }

  // Virotes cravados (explodem no tempo) e poças de fogo.
  #updateObjects(targets, enemyManager, deltaTime, mods) {
    if (!this.#objects.length) return;
    for (const item of this.#objects) {
      item.age = (item.age ?? 0) + deltaTime;
      if (item.kind === "bolt") {
        if (item.target && !item.target.dead && !item.target.removed) {
          item.x = item.target.x + item.ox; item.y = item.target.y + item.oy;
        }
        if (item.age < item.fuse) continue;
        item.done = true;
        const blastMods = item.mods ?? mods;
        this.#blast(item.x, item.y, item.area, item.blast, blastMods, enemyManager, targets, { type: "explosion", weapon: item.weapon, tier: item.tier });
        // Besta Supernova: explosões menores em volta.
        for (let i = 0; i < (item.nova ?? 0); i += 1) {
          const a = item.angle + Math.PI / 2 + i * (TAU / item.nova);
          this.#blast(item.x + Math.cos(a) * item.area, item.y + Math.sin(a) * item.area, item.area * 0.6, item.blast * 0.5, blastMods, enemyManager, targets, {
            type: "explosion", proc: false, weapon: item.weapon, tier: item.tier,
          });
        }
      } else if (item.kind === "fire") {
        if (item.age >= item.life) { item.done = true; continue; }
        item.tick -= deltaTime;
        if (item.tick > 0) continue;
        item.tick = 0.4;
        for (const enemy of targets) {
          if (!enemy.dead && distance(enemy, item) <= item.r + enemy.radius) this.#hit(enemy, item.damage, item.mods ?? mods, enemyManager, 0, false);
        }
      }
    }
    this.#objects = this.#objects.filter((item) => !item.done);
  }

  // ---------- Desenho das armas novas ----------

  // Virotes cravados, poças de fogo e a mira laser do Rifle de Precisão.
  #renderObjects(ctx, owner) {
    const anchor = owner ?? this.#anchor;
    for (const item of this.#objects) {
      const [color, core] = this.#colors(item.tier, item.weapon);
      ctx.save();
      if (item.kind === "bolt") {
        const progress = Math.min(1, item.age / Math.max(0.05, item.fuse ?? 0.9));
        const blink = 0.5 + 0.5 * Math.sin(item.age * (10 + progress * 30));
        // Aviso do raio da explosão, enchendo até estourar.
        ctx.globalAlpha = 0.18 + 0.3 * progress;
        ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.setLineDash([4, 5]);
        ctx.beginPath(); ctx.arc(item.x, item.y, (item.area ?? 62) * progress, 0, TAU); ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        ctx.translate(item.x, item.y); ctx.rotate(item.angle ?? 0);
        ctx.fillStyle = "#3b4a3a"; ctx.fillRect(-14, -1, 12, 2);
        ctx.fillStyle = core; ctx.fillRect(-16, -3, 3, 2); ctx.fillRect(-16, 1, 3, 2);
        ctx.shadowColor = color; ctx.shadowBlur = 8 + 14 * blink * progress;
        ctx.fillStyle = color; ctx.beginPath(); ctx.arc(0, 0, 3 + 2 * blink * progress, 0, TAU); ctx.fill();
      } else if (item.kind === "fire") {
        const life = Math.max(0.1, item.life ?? 2.6);
        const fade = Math.min(1, (life - item.age) / 0.4, item.age / 0.15);
        ctx.globalAlpha = Math.max(0, fade);
        const gradient = ctx.createRadialGradient(item.x, item.y, 2, item.x, item.y, item.r);
        gradient.addColorStop(0, "rgba(255, 210, 90, 0.55)");
        gradient.addColorStop(0.6, "rgba(255, 110, 40, 0.3)");
        gradient.addColorStop(1, "rgba(120, 30, 10, 0)");
        ctx.fillStyle = gradient;
        ctx.beginPath(); ctx.ellipse(item.x, item.y, item.r, item.r * 0.65, 0, 0, TAU); ctx.fill();
        // Línguas de fogo.
        for (let i = 0; i < 5; i += 1) {
          const fx = item.x + Math.cos(i * 1.7) * item.r * 0.5;
          const fy = item.y + Math.sin(i * 2.3) * item.r * 0.3;
          const h = 8 + 6 * Math.abs(Math.sin(item.age * 9 + i));
          ctx.fillStyle = i % 2 ? color : core;
          ctx.beginPath(); ctx.moveTo(fx - 3, fy); ctx.quadraticCurveTo(fx, fy - h * 1.4, fx + 3, fy); ctx.fill();
        }
      }
      ctx.restore();
    }
    // Mira laser: fica mais forte quando o tiro está quase pronto.
    if (this.#sight && WEAPONS[this.#weaponId]?.mode === "sniper") {
      const ready = this.#sight.r ?? 0;
      const angle = Math.atan2(this.#sight.y - anchor.y, this.#sight.x - anchor.x);
      const startX = anchor.x + Math.cos(angle) * 36; const startY = anchor.y + Math.sin(angle) * 36;
      ctx.save();
      ctx.strokeStyle = `rgba(255, 60, 80, ${0.18 + 0.5 * ready})`;
      ctx.lineWidth = 1 + ready;
      ctx.beginPath(); ctx.moveTo(startX, startY); ctx.lineTo(this.#sight.x, this.#sight.y); ctx.stroke();
      ctx.fillStyle = `rgba(255, 80, 100, ${0.5 + 0.5 * ready})`;
      ctx.shadowColor = "#ff3050"; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.arc(this.#sight.x, this.#sight.y, 2.5 + ready * 1.5, 0, TAU); ctx.fill();
      ctx.strokeStyle = `rgba(255, 90, 110, ${0.3 + 0.5 * ready})`; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(this.#sight.x, this.#sight.y, 12 - ready * 5, 0, TAU); ctx.stroke();
      ctx.restore();
    }
  }

  // Efeitos das armas novas; devolve false para os que o desenho antigo cuida.
  #renderNewEffect(ctx, effect) {
    const types = ["muzzle", "rail", "explosion", "smoke", "flame", "frost"];
    if (!types.includes(effect.type)) return false;
    const [color, core] = this.#colors(effect.tier, effect.weapon);
    const fade = Math.max(0, 1 - effect.age / effect.duration);
    const t = 1 - fade;
    ctx.save();
    if (effect.type === "muzzle") {
      ctx.translate(effect.x, effect.y); ctx.rotate(effect.angle ?? 0);
      const size = (effect.size ?? 1) * (1 - t * 0.4);
      ctx.globalAlpha = fade; ctx.fillStyle = core; ctx.shadowColor = color; ctx.shadowBlur = 14;
      ctx.beginPath(); ctx.moveTo(0, -4 * size); ctx.lineTo(12 * size, 0); ctx.lineTo(0, 4 * size); ctx.lineTo(3 * size, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = color; ctx.beginPath(); ctx.arc(1, 0, 3.5 * size, 0, TAU); ctx.fill();
    } else if (effect.type === "rail") {
      ctx.lineCap = "round"; ctx.shadowColor = color; ctx.shadowBlur = 18;
      ctx.globalAlpha = fade * 0.5; ctx.strokeStyle = color; ctx.lineWidth = 7 * fade + 1;
      ctx.beginPath(); ctx.moveTo(effect.x1, effect.y1); ctx.lineTo(effect.x2, effect.y2); ctx.stroke();
      ctx.globalAlpha = fade; ctx.strokeStyle = core; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(effect.x1, effect.y1); ctx.lineTo(effect.x2, effect.y2); ctx.stroke();
      // Anéis de pressão ao longo do tiro.
      ctx.globalAlpha = fade * 0.6; ctx.strokeStyle = color; ctx.lineWidth = 1.5;
      const length = Math.hypot(effect.x2 - effect.x1, effect.y2 - effect.y1);
      const a = Math.atan2(effect.y2 - effect.y1, effect.x2 - effect.x1);
      for (let d = 40; d < length; d += 70) {
        const x = effect.x1 + Math.cos(a) * d; const y = effect.y1 + Math.sin(a) * d;
        ctx.beginPath(); ctx.ellipse(x, y, 3 + t * 6, 7 + t * 10, a, 0, TAU); ctx.stroke();
      }
    } else if (effect.type === "explosion") {
      const r = effect.range * (0.45 + 0.55 * Math.min(1, t * 1.6));
      ctx.globalAlpha = 0.5 * fade;
      const gradient = ctx.createRadialGradient(effect.x, effect.y, 0, effect.x, effect.y, r);
      gradient.addColorStop(0, core); gradient.addColorStop(0.5, color); gradient.addColorStop(1, "rgba(40, 20, 10, 0)");
      ctx.fillStyle = gradient; ctx.beginPath(); ctx.arc(effect.x, effect.y, r, 0, TAU); ctx.fill();
      ctx.globalAlpha = fade; ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.shadowColor = color; ctx.shadowBlur = 16;
      ctx.beginPath(); ctx.arc(effect.x, effect.y, r, 0, TAU); ctx.stroke();
      ctx.fillStyle = core; ctx.globalAlpha = Math.max(0, 1 - t * 3);
      ctx.beginPath(); ctx.arc(effect.x, effect.y, effect.range * 0.4, 0, TAU); ctx.fill();
      // Estilhaços.
      ctx.globalAlpha = fade; ctx.fillStyle = core;
      for (let i = 0; i < 8; i += 1) {
        const a = i * (TAU / 8) + effect.range;
        const d = effect.range * (0.3 + t * 0.9);
        ctx.fillRect(effect.x + Math.cos(a) * d - 1.5, effect.y + Math.sin(a) * d - 1.5, 3, 3);
      }
    } else if (effect.type === "smoke") {
      ctx.globalAlpha = 0.35 * fade;
      ctx.fillStyle = t < 0.25 ? color : "#8a8f98";
      ctx.beginPath(); ctx.arc(effect.x, effect.y - t * 6, 3 + t * 9, 0, TAU); ctx.fill();
    } else if (effect.type === "flame") {
      const x = effect.x + effect.vx * effect.age * (1 - t * 0.35);
      const y = effect.y + effect.vy * effect.age * (1 - t * 0.35);
      const size = (effect.size ?? 1) * (4 + t * 13);
      // Amarelo na boca, laranja no meio e fumaça escura no fim.
      ctx.globalAlpha = Math.min(1, fade * 1.6) * (t < 0.75 ? 0.9 : 0.5);
      ctx.shadowColor = color; ctx.shadowBlur = t < 0.7 ? 12 : 0;
      ctx.fillStyle = t < 0.25 ? core : t < 0.7 ? color : "#4a3a36";
      ctx.beginPath(); ctx.arc(x, y, size, 0, TAU); ctx.fill();
      if (t < 0.6) {
        ctx.fillStyle = core; ctx.globalAlpha *= 0.7;
        ctx.beginPath(); ctx.arc(x, y, size * 0.45, 0, TAU); ctx.fill();
      }
    } else if (effect.type === "frost") {
      ctx.globalAlpha = fade; ctx.strokeStyle = core; ctx.shadowColor = color; ctx.shadowBlur = 12; ctx.lineWidth = 2;
      for (let i = 0; i < 6; i += 1) {
        const a = i * (TAU / 6) + 0.25;
        const d1 = effect.range * t * 0.4; const d2 = effect.range * (0.35 + t * 0.65);
        ctx.beginPath(); ctx.moveTo(effect.x + Math.cos(a) * d1, effect.y + Math.sin(a) * d1);
        ctx.lineTo(effect.x + Math.cos(a) * d2, effect.y + Math.sin(a) * d2); ctx.stroke();
      }
      ctx.globalAlpha = fade * 0.3; ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(effect.x, effect.y, effect.range * (0.3 + t * 0.5), 0, TAU); ctx.fill();
    }
    ctx.restore();
    return true;
  }

  // Projéteis das armas novas: cada um com o seu desenho.
  #renderProjectile(ctx, projectile, owner) {
    const kind = projectile.kind;
    const [color, core] = this.#colors(projectile.tier, projectile.weapon);
    const angle = Math.atan2(projectile.vy, projectile.vx);
    const time = performance.now() / 1000;
    ctx.save();
    ctx.shadowColor = color; ctx.shadowBlur = 14;
    if (kind === "spread") {
      ctx.translate(projectile.x, projectile.y); ctx.rotate(angle);
      ctx.globalAlpha = 0.5; ctx.fillStyle = color;
      ctx.beginPath(); ctx.ellipse(-6, 0, 9, projectile.radius * 0.8, 0, 0, TAU); ctx.fill();
      ctx.globalAlpha = 1; ctx.fillStyle = core;
      ctx.beginPath(); ctx.arc(0, 0, projectile.radius, 0, TAU); ctx.fill();
    } else if (kind === "minigun") {
      ctx.strokeStyle = core; ctx.lineWidth = 2; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(projectile.x - Math.cos(angle) * 12, projectile.y - Math.sin(angle) * 12); ctx.lineTo(projectile.x, projectile.y); ctx.stroke();
      ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.globalAlpha = 0.6;
      ctx.beginPath(); ctx.moveTo(projectile.x - Math.cos(angle) * 22, projectile.y - Math.sin(angle) * 22); ctx.lineTo(projectile.x - Math.cos(angle) * 12, projectile.y - Math.sin(angle) * 12); ctx.stroke();
    } else if (kind === "rocket") {
      ctx.translate(projectile.x, projectile.y); ctx.rotate(angle);
      // Chama do motor.
      const flicker = 6 + Math.random() * 6;
      ctx.fillStyle = core; ctx.beginPath(); ctx.moveTo(-8, -3); ctx.lineTo(-8 - flicker, 0); ctx.lineTo(-8, 3); ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 6;
      ctx.fillStyle = "#5d6b4a"; ctx.fillRect(-8, -3, 13, 6);
      ctx.fillStyle = "#3d4733"; ctx.fillRect(-9, -5, 4, 10);
      ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(5, -3); ctx.lineTo(10, 0); ctx.lineTo(5, 3); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#e8e2c8"; ctx.fillRect(-2, -3, 2, 6);
    } else if (kind === "disc") {
      ctx.translate(projectile.x, projectile.y); ctx.rotate(time * 24);
      const r = projectile.radius;
      ctx.fillStyle = "#c9d6de"; ctx.strokeStyle = color; ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < 16; i += 1) {
        const a = i * (TAU / 16);
        const rr = i % 2 ? r : r + 3;
        ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#2a3640"; ctx.beginPath(); ctx.arc(0, 0, r * 0.45, 0, TAU); ctx.fill();
      ctx.fillStyle = core; ctx.beginPath(); ctx.arc(0, 0, r * 0.2, 0, TAU); ctx.fill();
    } else if (kind === "dual") {
      ctx.translate(projectile.x, projectile.y); ctx.rotate(angle);
      ctx.fillStyle = color; ctx.globalAlpha = 0.5; ctx.fillRect(-10, -1.5, 8, 3);
      ctx.globalAlpha = 1; ctx.fillStyle = core;
      ctx.beginPath(); ctx.ellipse(0, 0, 4.5, 2.4, 0, 0, TAU); ctx.fill();
    } else if (kind === "cryo") {
      ctx.translate(projectile.x, projectile.y);
      const r = projectile.radius;
      const gradient = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 1, 0, 0, r);
      gradient.addColorStop(0, "#ffffff"); gradient.addColorStop(0.5, core); gradient.addColorStop(1, color);
      ctx.fillStyle = gradient; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
      ctx.rotate(time * 3); ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.8;
      for (let i = 0; i < 4; i += 1) {
        const a = i * (Math.PI / 2);
        ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9); ctx.lineTo(Math.cos(a) * (r + 5), Math.sin(a) * (r + 5)); ctx.stroke();
      }
    } else if (kind === "shard") {
      ctx.translate(projectile.x, projectile.y); ctx.rotate(angle);
      ctx.fillStyle = core; ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(-4, -2.5); ctx.lineTo(-2, 0); ctx.lineTo(-4, 2.5); ctx.closePath(); ctx.fill();
    } else if (kind === "bolt") {
      ctx.translate(projectile.x, projectile.y); ctx.rotate(angle);
      ctx.fillStyle = "#3b4a3a"; ctx.fillRect(-14, -1, 14, 2);
      ctx.fillStyle = core; ctx.fillRect(-16, -3, 3, 2); ctx.fillRect(-16, 1, 3, 2);
      ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(0, -3.5); ctx.lineTo(0, 3.5); ctx.closePath(); ctx.fill();
    } else if (kind === "harpoon") {
      // Corrente até a arma do operador.
      const from = owner ?? this.#anchor;
      const chainAngle = Math.atan2(projectile.y - from.y, projectile.x - from.x);
      const startX = from.x + Math.cos(chainAngle) * 30; const startY = from.y + Math.sin(chainAngle) * 30;
      const length = Math.hypot(projectile.x - startX, projectile.y - startY);
      ctx.shadowBlur = 0; ctx.strokeStyle = "#9aa7b4"; ctx.lineWidth = 2;
      for (let d = 0; d < length; d += 7) {
        const x = startX + Math.cos(chainAngle) * d; const y = startY + Math.sin(chainAngle) * d;
        ctx.beginPath(); ctx.ellipse(x, y, 3, 1.6, chainAngle + (Math.floor(d / 7) % 2 ? Math.PI / 2 : 0), 0, TAU); ctx.stroke();
      }
      ctx.shadowBlur = 12;
      ctx.translate(projectile.x, projectile.y); ctx.rotate(projectile.returning ? chainAngle + Math.PI : angle);
      ctx.fillStyle = "#cfd8e0"; ctx.fillRect(-12, -2, 12, 4);
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(0, -6); ctx.lineTo(3, 0); ctx.lineTo(0, 6); ctx.closePath(); ctx.fill();
      ctx.fillStyle = core; ctx.beginPath(); ctx.arc(-6, 0, 2.5, 0, TAU); ctx.fill();
    } else {
      ctx.restore();
      return false;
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
      if (projectile.kind && this.#renderProjectile(ctx, projectile, owner)) continue;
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
    this.#objects = []; this.#lastMods = null; this.#spin = 0; this.#recoil = 0; this.#sight = null;
  }

  // Para o desenho da arma na mão do operador.
  get visual() {
    return {
      weaponId: this.#weaponId,
      spin: this.#spin,
      recoil: this.#recoil / 0.12,
      side: this.#side,
      // Arpão na arma (não está voando).
      loaded: !this.#projectiles.some((projectile) => projectile.kind === "harpoon"),
    };
  }

  // Multijogador: só o necessário para desenhar disparos e efeitos no convidado.
  get netState() {
    return {
      lv: this.#level,
      wid: this.#weaponId,
      an: { x: Math.round(this.#anchor.x), y: Math.round(this.#anchor.y) },
      o: toWireList(this.#objects.map(({ target, mods, ...item }) => item)),
      sg: this.#sight,
      sp: Math.round(this.#spin * 100) / 100,
      sd: this.#side,
      p: this.#projectiles.map((projectile) => ({
        x: Math.round(projectile.x), y: Math.round(projectile.y),
        vx: Math.round(projectile.vx), vy: Math.round(projectile.vy),
        radius: projectile.radius, remaining: Math.round(projectile.remaining),
        empowered: projectile.empowered, buffTier: projectile.buffTier, tier: projectile.tier, star: projectile.star, weapon: projectile.weapon,
        kind: projectile.kind, returning: projectile.returning || undefined,
      })),
      e: toWireList(this.#effects),
      sc: this.#shotCount,
    };
  }

  applyNetState(state) {
    if (!state) return;
    if (Number.isFinite(state.lv)) this.#level = state.lv;
    // Recuo no convidado: um tiro novo chegou.
    if (Number.isFinite(state.sc) && state.sc > this.#shotCount) this.#recoil = 0.12;
    if (Number.isFinite(state.sc)) this.#shotCount = state.sc;
    if (state.wid && WEAPONS[state.wid]) this.#weaponId = state.wid;
    if (state.an) this.#anchor = state.an;
    this.#objects = Array.isArray(state.o) ? state.o : [];
    this.#sight = state.sg ?? null;
    if (Number.isFinite(state.sp)) this.#spin = state.sp;
    if (Number.isFinite(state.sd)) this.#side = state.sd;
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
    this.#recoil = Math.max(0, this.#recoil - deltaTime);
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
