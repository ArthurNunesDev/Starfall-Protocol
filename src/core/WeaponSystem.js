import { toWireList } from "../net/wire.js";
import { weaponEvolution } from "./WeaponEvolution.js";

// Mira pelo cursor: só atira em quem está até ~40° da direção do mouse e
// ajusta o tiro em no máximo ~7° para acertar quem está quase na linha.
const AIM_CONE = 0.7;
const AIM_ASSIST = 0.12;
function normalizeAngle(angle) { return Math.atan2(Math.sin(angle), Math.cos(angle)); }

const WEAPONS = Object.freeze({
  "operator-01": { id: "pulse-rifle", name: "Fuzil de Pulso", damage: 1, fireInterval: 1.5, targetRange: 300, projectileRange: 340, projectileSpeed: 680, projectileRadius: 4, mode: "projectile" },
  "operator-02": { id: "shock-cannon", name: "Canhão de Choque", damage: 3, fireInterval: 1.8, targetRange: 140, mode: "cone" },
  "operator-03": { id: "gauss-rifle", name: "Rifle Gauss", damage: 4, fireInterval: 2.4, targetRange: 520, projectileRange: 560, projectileSpeed: 900, projectileRadius: 3, mode: "piercing" },
  "operator-04": { id: "arc-emitter", name: "Emissor de Arco", damage: 1, fireInterval: 1.1, targetRange: 240, mode: "chain" },
  "operator-05": { id: "nano-lance", name: "Lança-Nanitos", damage: 1.2, fireInterval: 0.9, targetRange: 300, projectileRange: 330, projectileSpeed: 720, projectileRadius: 3, mode: "projectile" },
});

// Cores de cada arma por estágio de evolução (original, evolução 5, evolução 10).
const TIER_COLORS = Object.freeze({
  "operator-01": [["#58eaff", "#a9f7ff"], ["#7fb8ff", "#ffffff"], ["#ffcf5a", "#fff6d8"]],
  "operator-02": [["#ffb14d", "#ffe2b8"], ["#ff7a3d", "#ffd2b0"], ["#ffd36b", "#fff3c8"]],
  "operator-03": [["#b19aff", "#eee6ff"], ["#c58bff", "#ffffff"], ["#e06bff", "#1a0624"]],
  "operator-04": [["#65ead8", "#d8fff8"], ["#8af5ff", "#ffffff"], ["#e0a8ff", "#ffffff"]],
  "operator-05": [["#a3f05c", "#eaffd6"], ["#7dffb0", "#ffffff"], ["#ffe36b", "#fffbe0"]],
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
    const evolution = weaponEvolution(this.#operatorId, modifiers.weaponLevel ?? this.#level);
    this.#level = evolution.level;
    const base = WEAPONS[this.#operatorId];
    // Alcance: aprimoramentos e evolução aumentam a mira e o percurso dos tiros.
    const rangeScale = (modifiers.range ?? 1) * evolution.range;
    const weapon = {
      ...base,
      targetRange: base.targetRange * rangeScale,
      projectileRange: base.projectileRange ? base.projectileRange * rangeScale : base.projectileRange,
    };
    // Modificadores finais deste disparo (aprimoramentos + evolução da arma).
    const mods = {
      ...modifiers,
      damage: (modifiers.damage ?? 1) * evolution.damage,
      critChance: (modifiers.critChance ?? 0) + evolution.crit,
      critMultiplier: Math.max(modifiers.critMultiplier ?? 2, evolution.critMultiplier || 2),
      bonusPierce: (modifiers.bonusPierce ?? 0) + evolution.pierce,
      evolution,
    };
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
    // Aprimoramentos que contam disparos (Gatilho de Ritmo).
    modifiers.onFire?.(player);
    if (weapon.mode === "cone") this.#fireCone(player, visible, weapon, angle, enemyManager, mods);
    else if (weapon.mode === "chain") this.#fireChain(player, target, visible, targets, weapon, enemyManager, obstacles, mods);
    else this.#fireProjectiles(player, weapon, mods, angle, target);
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
      if (weapon.mode === "cone") this.#fireCone(player, visible, weapon, angle, enemyManager, extraMods);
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
  #hit(enemy, amount, modifiers, enemyManager, distance = 0) {
    if (!enemy || enemy.dead || enemy.removed || enemy.isAlly) return false;
    const evolution = modifiers.evolution;
    const wasAlive = !enemy.dead;
    const hit = this.#finalDamage(amount, enemy, modifiers, distance);
    enemy.takeDamage(hit.damage, { owner: this.owner, crit: hit.crit });
    if (evolution?.stun > 0) enemy.applyStun(evolution.stun);
    if (evolution?.chill > 0) enemy.applyChill?.(evolution.chill, 2);
    if (evolution?.shock > 0) enemy.applyBurn?.(evolution.shock * (modifiers.damage ?? 1), 3, this.owner, "shock");
    if (evolution?.mark > 0) enemy.applyDamageTakenMultiplier(1 + evolution.mark, 3, "void-mark");
    modifiers.onHit?.(enemy, hit.damage, hit.crit, evolution);
    if (wasAlive && enemy.dead) {
      if (evolution?.killRefund > 0) this.#cooldown = Math.max(0, this.#cooldown - evolution.killRefund);
      this.#onEnemyDefeated?.({ id: enemy.type, name: enemy.name, description: "Ameaça neutralizada: " + enemy.name + ".", enemy });
    }
    void enemyManager;
    return true;
  }

  #fireCone(player, targets, weapon, angle, enemyManager, modifiers) {
    const evolution = modifiers.evolution;
    const halfAngle = (Math.PI / 6) * evolution.cone * (1 + 0.3 * (modifiers.bonusPierce ?? 0));
    const damage = weapon.damage * (modifiers.damage ?? 1);
    this.#effects.push({ type: "cone", x: player.x, y: player.y, angle, half: halfAngle, age: 0, duration: 0.2, tier: evolution.tier, range: weapon.targetRange });
    const hitSet = new Set();
    for (const enemy of targets) {
      const dx = enemy.x - player.x; const dy = enemy.y - player.y; const d = Math.hypot(dx, dy);
      if (d > weapon.targetRange + enemy.radius) continue;
      const delta = Math.atan2(Math.sin(Math.atan2(dy, dx) - angle), Math.cos(Math.atan2(dy, dx) - angle));
      if (Math.abs(delta) > halfAngle) continue;
      hitSet.add(enemy);
      this.#hit(enemy, damage, modifiers, enemyManager, d);
      const push = 60 * evolution.knock;
      if (d > 0) { enemy.x += dx / d * push; enemy.y += dy / d * push; }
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
    const jumps = 4 + (modifiers.bonusPierce ?? 0) + evolution.jumps;
    const jumpRange = 115 * (1 + evolution.jumpRange);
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
    if (segments.length) this.#effects.push({ type: "chain", segments, age: 0, duration: 0.2, tier: evolution.tier });
  }

  #fireProjectiles(player, weapon, modifiers, angle, target) {
    const evolution = modifiers.evolution;
    const targetDistance = Math.hypot(target.x - player.x, target.y - player.y);
    const rangeMultiplier = this.#operatorId === "operator-03"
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
        pierce: star ? 1 : modifiers.focus ? 999 : (this.#operatorId === "operator-03" ? 2 : 1) + (modifiers.bonusPierce ?? 0),
        ricochet: evolution.ricochet,
        star,
        tier: evolution.tier,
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

  #registerUnlock(weapon) {
    if (this.#unlocked) return;
    this.#unlocked = true;
    this.#onWeaponUnlocked?.({ id: weapon.id, name: weapon.name, description: "Arma padrão do operador: " + weapon.name + "." });
  }

  #colors(tier) {
    return (TIER_COLORS[this.#operatorId] ?? TIER_COLORS["operator-01"])[Math.max(0, Math.min(2, tier ?? 0))];
  }

  render(ctx) {
    for (const effect of this.#effects) {
      const [color, core] = this.#colors(effect.tier);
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
      const [tierColor, tierCore] = this.#colors(projectile.tier);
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

  reset() { this.#projectiles = []; this.#effects = []; this.#cooldown = 0; this.#unlocked = false; this.#shotCount = 0; this.#level = 0; }

  // Multijogador: só o necessário para desenhar disparos e efeitos no convidado.
  get netState() {
    return {
      lv: this.#level,
      p: this.#projectiles.map((projectile) => ({
        x: Math.round(projectile.x), y: Math.round(projectile.y),
        vx: Math.round(projectile.vx), vy: Math.round(projectile.vy),
        radius: projectile.radius, remaining: Math.round(projectile.remaining),
        empowered: projectile.empowered, buffTier: projectile.buffTier, tier: projectile.tier, star: projectile.star,
      })),
      e: toWireList(this.#effects),
      sc: this.#shotCount,
    };
  }

  applyNetState(state) {
    if (!state) return;
    if (Number.isFinite(state.lv)) this.#level = state.lv;
    if (Number.isFinite(state.sc)) this.#shotCount = state.sc;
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

  get level() { return this.#level; }
  // Total de disparos (os sons da partida tocam quando ele aumenta).
  get shotCount() { return this.#shotCount; }
  // Nome muda nas evoluções (nível 5 e 10).
  get weapon() {
    const base = WEAPONS[this.#operatorId];
    const evolution = weaponEvolution(this.#operatorId, this.#level);
    return evolution.level > 0 ? { ...base, name: `${evolution.name}${evolution.tier === 0 || evolution.level % 5 ? ` +${evolution.level}` : ""}` } : base;
  }
}
