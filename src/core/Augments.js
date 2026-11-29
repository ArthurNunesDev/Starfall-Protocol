import { MAX_HEALTH } from "./Player.js";
import { bolt, glow, ring, sparks, additive, rgba, seedFrom, TAU, easeOut } from "./fx.js";

// Aprimoramentos: a cada nível o operador escolhe 1 entre 3 cartas.
// Inspirado nos aumentos do modo Arena e em jogos de sobrevivência por ondas:
// raridades Prata, Ouro e Prismático, acúmulo de níveis, rerrolagens e
// combinações que se reforçam (crítico + eco, combustão + lâminas…).

export const RARITIES = Object.freeze({
  silver: { label: "PRATA", rgb: "201,211,222" },
  gold: { label: "OURO", rgb: "242,194,90" },
  prismatic: { label: "PRISMÁTICO", rgb: "205,160,255" },
});

const BASE_STATS = Object.freeze({
  weaponDamage: 1, fireRate: 1, range: 1, crit: 0, critMultiplier: 2, pierce: 0, execute: 0, giant: 0, echo: 0,
  speed: 1, maxHealth: 0, armor: 0, regen: 0, magnet: 1, xp: 1, cooldownRate: 1, abilityDamage: 1,
  lifesteal: 0, explosion: 0, tesla: 0, waveShield: 0, orbitals: 0, berserk: 0, meteor: 0,
});

// "text" descreve um nível; "total" mostra o efeito somado depois da escolha.
export const AUGMENTS = Object.freeze([
  // ---------- Prata ----------
  { id: "calibre", name: "Calibre Pesado", rarity: "silver", tag: "ARMA", icon: "bullet", max: 5,
    text: "+15% de dano da arma.", total: (r) => `+${15 * r}% de dano`, stats: (s, r) => { s.weaponDamage += 0.15 * r; } },
  { id: "gatilho", name: "Gatilho Sensível", rarity: "silver", tag: "ARMA", icon: "trigger", max: 5,
    text: "+12% de cadência da arma.", total: (r) => `+${12 * r}% de cadência`, stats: (s, r) => { s.fireRate += 0.12 * r; } },
  { id: "propulsores", name: "Botas Propulsoras", rarity: "silver", tag: "MOBILIDADE", icon: "boot", max: 4,
    text: "+8% de velocidade de movimento.", total: (r) => `+${8 * r}% de velocidade`, stats: (s, r) => { s.speed += 0.08 * r; } },
  { id: "placas", name: "Placas Reforçadas", rarity: "silver", tag: "DEFESA", icon: "heart", max: 5,
    text: "+2 de vida máxima e cura 2 na hora.", total: (r) => `+${2 * r} de vida máxima`, stats: (s, r) => { s.maxHealth += 2 * r; },
    onPick: (player) => player.heal(2) },
  { id: "ima", name: "Ímã de Dados", rarity: "silver", tag: "UTILIDADE", icon: "magnet", max: 3,
    text: "+50% de alcance para puxar as bolinhas de XP.", total: (r) => `+${50 * r}% de alcance do ímã`, stats: (s, r) => { s.magnet += 0.5 * r; } },
  { id: "resfriador", name: "Resfriador Criogênico", rarity: "silver", tag: "HABILIDADE", icon: "frost", max: 4,
    text: "Habilidades recarregam 10% mais rápido.", total: (r) => `Recarga ${10 * r}% mais rápida`, stats: (s, r) => { s.cooldownRate += 0.1 * r; } },
  { id: "telemetria", name: "Mira Telemétrica", rarity: "silver", tag: "ARMA", icon: "scope", max: 3,
    text: "+15% de alcance da arma.", total: (r) => `+${15 * r}% de alcance`, stats: (s, r) => { s.range += 0.15 * r; } },
  { id: "nanorreparo", name: "Nanorreparo", rarity: "silver", tag: "DEFESA", icon: "repair", max: 3,
    text: "Regenera 1 de vida a cada 12 s.", total: (r) => `1 de vida a cada ${Math.round(12 / r)} s`, stats: (s, r) => { s.regen += r / 12; } },
  { id: "analise", name: "Análise de Campo", rarity: "silver", tag: "UTILIDADE", icon: "star", max: 3,
    text: "+15% de experiência recolhida.", total: (r) => `+${15 * r}% de XP`, stats: (s, r) => { s.xp += 0.15 * r; } },
  { id: "amplificador", name: "Amplificador", rarity: "silver", tag: "HABILIDADE", icon: "bolt", max: 5,
    text: "+12% de dano das habilidades e dos aprimoramentos.", total: (r) => `+${12 * r}% de dano de habilidade`, stats: (s, r) => { s.abilityDamage += 0.12 * r; } },

  // ---------- Ouro ----------
  { id: "pontofraco", name: "Ponto Fraco", rarity: "gold", tag: "ARMA", icon: "crit", max: 3,
    text: "+15% de chance de crítico. Crítico causa o dobro de dano.", total: (r) => `${15 * r}% de chance de crítico`, stats: (s, r) => { s.crit += 0.15 * r; } },
  { id: "sifao", name: "Sifão Vital", rarity: "gold", tag: "DEFESA", icon: "drop", max: 3,
    text: "Cada inimigo que você abate cura 0,25 de vida.", total: (r) => `${(0.25 * r).toFixed(2).replace(".", ",")} de vida por abate`, stats: (s, r) => { s.lifesteal += 0.25 * r; } },
  { id: "eco", name: "Disparo Eco", rarity: "gold", tag: "ARMA", icon: "echo", max: 2,
    text: "25% de chance de a arma disparar de novo na hora.", total: (r) => `${25 * r}% de chance de eco`, stats: (s, r) => { s.echo += 0.25 * r; } },
  { id: "blindagem", name: "Blindagem Titânica", rarity: "gold", tag: "DEFESA", icon: "shield", max: 3,
    text: "Recebe 12% menos dano.", total: (r) => `−${12 * r}% de dano recebido`, stats: (s, r) => { s.armor += 0.12 * r; } },
  { id: "executor", name: "Executor", rarity: "gold", tag: "ARMA", icon: "skull", max: 2,
    text: "+40% de dano contra inimigos com menos de 35% de vida.", total: (r) => `+${40 * r}% contra feridos`, stats: (s, r) => { s.execute += 0.4 * r; } },
  { id: "cacador", name: "Caçador de Gigantes", rarity: "gold", tag: "ARMA", icon: "giant", max: 2,
    text: "+30% de dano contra chefes, Crawlers e Bloaters.", total: (r) => `+${30 * r}% contra grandes`, stats: (s, r) => { s.giant += 0.3 * r; } },
  { id: "combustao", name: "Combustão", rarity: "gold", tag: "ÁREA", icon: "burst", max: 2,
    text: "Inimigos que você abate explodem e ferem quem está perto.", total: (r) => `Explosão nível ${r}`, stats: (s, r) => { s.explosion += r; } },
  { id: "tesla", name: "Bobina de Tesla", rarity: "gold", tag: "ÁREA", icon: "coil", max: 3,
    text: "A cada 4 s, um raio atinge os inimigos mais próximos.", total: (r) => `Raio em ${2 + r} alvos`, stats: (s, r) => { s.tesla += r; } },
  { id: "gerador", name: "Gerador de Escudo", rarity: "gold", tag: "DEFESA", icon: "battery", max: 3,
    text: "Ganha 20 de escudo no começo de cada wave.", total: (r) => `+${20 * r} de escudo por wave`, stats: (s, r) => { s.waveShield += 20 * r; },
    onPick: (player, rank) => player.addShield(20 * rank) },
  { id: "perfurante", name: "Munição Perfurante", rarity: "gold", tag: "ARMA", icon: "pierce", max: 2,
    text: "Tiros atravessam +1 inimigo; o arco salta +1 vez; o cone fica mais largo.", total: (r) => `+${r} de perfuração`, stats: (s, r) => { s.pierce += r; } },

  // ---------- Prismático ----------
  { id: "anjo", name: "Anjo da Guarda", rarity: "prismatic", tag: "DEFESA", icon: "angel", max: 1,
    text: "Uma vez por partida, ao cair, você volta com metade da vida e fica 2 s invulnerável.", total: () => "1 retorno", stats: () => {},
    onPick: (player) => { player.extraLives += 1; } },
  { id: "laminas", name: "Lâminas Orbitais", rarity: "prismatic", tag: "ÁREA", icon: "orbit", max: 2,
    text: "Três lâminas de energia giram ao seu redor cortando quem encostar.", total: (r) => `${3 * r} lâminas`, stats: (s, r) => { s.orbitals += 3 * r; } },
  { id: "sobrecarga", name: "Sobrecarga Infinita", rarity: "prismatic", tag: "ARMA", icon: "infinity", max: 1,
    text: "+30% de cadência e habilidades recarregam 25% mais rápido.", total: () => "Sobrecarga ativa", stats: (s) => { s.fireRate += 0.3; s.cooldownRate += 0.25; } },
  { id: "berserker", name: "Fúria Berserker", rarity: "prismatic", tag: "ARMA", icon: "flame", max: 1,
    text: "Quanto menos vida, mais dano: até +80% de dano da arma.", total: () => "Até +80% de dano", stats: (s) => { s.berserk += 0.8; } },
  { id: "colosso", name: "Núcleo Colossal", rarity: "prismatic", tag: "DEFESA", icon: "fortress", max: 1,
    text: "+8 de vida máxima e regenera 1 de vida a cada 5 s.", total: () => "+8 de vida e regeneração", stats: (s) => { s.maxHealth += 8; s.regen += 0.2; },
    onPick: (player) => player.heal(8) },
  { id: "meteoro", name: "Chuva de Meteoros", rarity: "prismatic", tag: "ÁREA", icon: "meteor", max: 1,
    text: "A cada 6 s, um meteoro cai sobre o inimigo mais forte por perto.", total: () => "Meteoro a cada 6 s", stats: (s) => { s.meteor += 1; } },
]);

const BY_ID = new Map(AUGMENTS.map((augment) => [augment.id, augment]));
export function findAugment(id) { return BY_ID.get(id) ?? null; }

const START_REROLLS = 2;
const MAX_REROLLS = 5;
const GIANTS = new Set(["boss", "crawler", "bloater"]);
const EFFECT_KINDS = Object.freeze(["zap", "boom", "meteor", "slash"]);
const ORBIT_RADIUS = 76;
const ORBIT_SPEED = 3.2;

function rollRarity(level, random) {
  const prismatic = Math.min(0.16, 0.02 + level * 0.006);
  const gold = Math.min(0.45, 0.22 + level * 0.012);
  const roll = random();
  if (roll < prismatic) return "prismatic";
  if (roll < prismatic + gold) return "gold";
  return "silver";
}

// Conjunto de aprimoramentos de um operador e os efeitos que rodam sozinhos.
export class AugmentLoadout {
  owner;
  picks = new Map();
  rerolls = START_REROLLS;
  pending = 0;
  offer = null;
  offerLevel = 1;
  effects = [];
  #stats = null;
  #orbitAngle = 0;
  #orbitHits = new Map();
  #teslaTimer = 4;
  #meteorTimer = 6;
  #meteors = [];
  #lastWave = 0;

  constructor(owner = "host") { this.owner = owner; }

  rank(id) { return this.picks.get(id) ?? 0; }

  get stats() {
    if (!this.#stats) {
      const stats = { ...BASE_STATS };
      for (const [id, rank] of this.picks) findAugment(id)?.stats(stats, rank);
      this.#stats = stats;
    }
    return this.#stats;
  }

  get count() { let total = 0; for (const rank of this.picks.values()) total += rank; return total; }

  // Ícones para o HUD: um por aprimoramento, com o nível acumulado.
  get summary() {
    return [...this.picks].map(([id, rank]) => {
      const augment = findAugment(id);
      return augment ? { id, rank, icon: augment.icon, rarity: augment.rarity, name: augment.name } : null;
    }).filter(Boolean);
  }

  // ---------- Escolha ----------

  addLevels(count) { this.pending += Math.max(0, count); }

  // Sorteia 3 cartas. A cada 5 níveis, uma delas é garantidamente Prismática.
  rollOffer(level, random = Math.random, avoid = []) {
    const available = AUGMENTS.filter((augment) => this.rank(augment.id) < augment.max);
    const fresh = available.filter((augment) => !avoid.includes(augment.id));
    const source = fresh.length >= 3 ? fresh : available;
    const chosen = [];
    for (let slot = 0; slot < 3; slot += 1) {
      const rarity = slot === 0 && level % 5 === 0 ? "prismatic" : rollRarity(level, random);
      let pool = source.filter((augment) => augment.rarity === rarity && !chosen.includes(augment));
      if (!pool.length) pool = source.filter((augment) => !chosen.includes(augment));
      if (!pool.length) break;
      chosen.push(pool[Math.floor(random() * pool.length)]);
    }
    for (let i = chosen.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [chosen[i], chosen[j]] = [chosen[j], chosen[i]];
    }
    this.offerLevel = level;
    this.offer = chosen.length ? chosen.map((augment) => augment.id) : null;
    // Tudo no máximo: o nível vira cura.
    if (!this.offer) this.pending = Math.max(0, this.pending - 1);
    return this.offer;
  }

  choose(index, player) {
    const id = this.offer?.[index];
    const augment = id ? findAugment(id) : null;
    if (!augment) return false;
    const rank = this.rank(id) + 1;
    this.picks.set(id, rank);
    this.#stats = null;
    this.offer = null;
    this.pending = Math.max(0, this.pending - 1);
    if (player) {
      this.apply(player, null);
      augment.onPick?.(player, rank);
    }
    return true;
  }

  reroll(random = Math.random) {
    if (!this.offer || this.rerolls <= 0) return false;
    const previous = this.offer;
    this.rerolls -= 1;
    this.rollOffer(this.offerLevel, random, previous);
    return true;
  }

  grantReroll() { this.rerolls = Math.min(MAX_REROLLS, this.rerolls + 1); }

  // Cartas prontas para a tela: dados do aprimoramento + nível que vai ganhar.
  offerCards() {
    return (this.offer ?? []).map((id) => {
      const augment = findAugment(id);
      const next = this.rank(id) + 1;
      return { ...augment, nextRank: next, totalText: augment.total(next) };
    });
  }

  // ---------- Efeitos nos números do operador ----------

  apply(player, abilities) {
    const stats = this.stats;
    player.maxHealth = MAX_HEALTH + stats.maxHealth;
    if (player.health > player.maxHealth) player.health = player.maxHealth;
    player.speedMultiplier = stats.speed;
    player.damageTakenMultiplier = 1 - Math.min(0.5, stats.armor);
    player.xpGain = stats.xp;
    player.magnetMultiplier = stats.magnet;
    if (abilities) {
      abilities.cooldownRate = stats.cooldownRate;
      abilities.damageMultiplier = stats.abilityDamage;
    }
  }

  weaponModifiers(base, player) {
    const stats = this.stats;
    const missing = player.maxHealth > 0 ? 1 - Math.max(0, player.health) / player.maxHealth : 0;
    const berserk = 1 + stats.berserk * Math.max(0, Math.min(1, missing));
    return {
      ...base,
      damage: (base.damage ?? 1) * stats.weaponDamage * berserk,
      fireRate: (base.fireRate ?? 1) * stats.fireRate,
      range: stats.range,
      critChance: stats.crit,
      critMultiplier: stats.critMultiplier,
      execute: stats.execute,
      giant: stats.giant,
      echo: stats.echo,
      bonusPierce: stats.pierce,
      owner: this.owner,
    };
  }

  // ---------- Efeitos automáticos (anfitrião) ----------

  update(deltaTime, player, enemyManager) {
    this.#age(deltaTime);
    this.#orbitAngle = (this.#orbitAngle + ORBIT_SPEED * deltaTime) % TAU;
    if (!player || player.health <= 0 || !enemyManager) return;
    const stats = this.stats;
    const wave = enemyManager.wave ?? 1;
    const scale = (1 + 0.1 * (wave - 1)) * stats.abilityDamage;

    if (stats.regen > 0) player.heal(stats.regen * deltaTime);
    if (wave !== this.#lastWave) {
      if (this.#lastWave !== 0 && stats.waveShield > 0) player.addShield(stats.waveShield);
      this.#lastWave = wave;
    }
    const targets = enemyManager.targets ?? [];
    const obstacles = enemyManager.obstacles ?? null;
    const visible = (enemy, range) => Math.hypot(enemy.x - player.x, enemy.y - player.y) <= range && (!obstacles || obstacles.lineClear(player, enemy, 2));

    if (stats.tesla > 0) {
      this.#teslaTimer -= deltaTime;
      if (this.#teslaTimer <= 0) {
        this.#teslaTimer = 4;
        const near = targets.filter((enemy) => visible(enemy, 300))
          .sort((a, b) => Math.hypot(a.x - player.x, a.y - player.y) - Math.hypot(b.x - player.x, b.y - player.y))
          .slice(0, 2 + stats.tesla);
        for (const enemy of near) {
          this.#hurt(enemy, (3 + 2 * stats.tesla) * scale);
          this.#effect("zap", player.x, player.y - 20, enemy.x, enemy.y, 0, 0.32);
        }
      }
    }

    if (stats.meteor > 0) {
      this.#meteorTimer -= deltaTime;
      if (this.#meteorTimer <= 0) {
        const candidates = targets.filter((enemy) => Math.hypot(enemy.x - player.x, enemy.y - player.y) <= 460);
        if (candidates.length) {
          this.#meteorTimer = 6;
          const target = candidates.reduce((best, enemy) => (enemy.maxHealth > best.maxHealth ? enemy : best));
          this.#meteors.push({ x: target.x, y: target.y, timer: 0.65, damage: 22 * scale });
          this.#effect("meteor", target.x, target.y, 0, 0, 95, 1.15);
        } else this.#meteorTimer = 0.5;
      }
      for (const meteor of this.#meteors) {
        meteor.timer -= deltaTime;
        if (meteor.timer > 0) continue;
        for (const enemy of targets) if (Math.hypot(enemy.x - meteor.x, enemy.y - meteor.y) <= 95 + enemy.radius) this.#hurt(enemy, meteor.damage);
      }
      this.#meteors = this.#meteors.filter((meteor) => meteor.timer > 0);
    }

    if (stats.orbitals > 0) {
      for (const [enemy, timer] of this.#orbitHits) {
        if (timer - deltaTime <= 0 || enemy.dead) this.#orbitHits.delete(enemy);
        else this.#orbitHits.set(enemy, timer - deltaTime);
      }
      for (const blade of this.#blades(player, stats.orbitals)) {
        for (const enemy of targets) {
          if (this.#orbitHits.has(enemy)) continue;
          if (Math.hypot(enemy.x - blade.x, enemy.y - blade.y) > enemy.radius + 14) continue;
          this.#hurt(enemy, 2.2 * scale);
          this.#orbitHits.set(enemy, 0.45);
          this.#effect("slash", enemy.x, enemy.y, 0, 0, 18, 0.2);
        }
      }
    }
  }

  // Chamado quando um inimigo que este operador acertou por último cai.
  onKill(enemy, player, enemyManager) {
    const stats = this.stats;
    if (stats.lifesteal > 0 && player?.health > 0) player.heal(stats.lifesteal);
    if (stats.explosion > 0 && enemyManager) {
      const radius = 70 + 15 * stats.explosion;
      const wave = enemyManager.wave ?? 1;
      const damage = (2 + enemy.maxHealth * 0.08) * stats.explosion * stats.abilityDamage * (1 + 0.05 * (wave - 1));
      this.#effect("boom", enemy.x, enemy.y, 0, 0, radius, 0.42);
      for (const other of enemyManager.targets ?? []) {
        if (other === enemy) continue;
        if (Math.hypot(other.x - enemy.x, other.y - enemy.y) <= radius + other.radius) this.#hurt(other, damage);
      }
    }
  }

  #hurt(enemy, amount) {
    if (!enemy || enemy.dead || enemy.removed || enemy.isAlly || !(amount > 0)) return;
    enemy.takeDamage(amount, { owner: this.owner });
  }

  #blades(player, count) {
    const blades = [];
    for (let i = 0; i < count; i += 1) {
      const angle = this.#orbitAngle + (i / count) * TAU;
      blades.push({ x: player.x + Math.cos(angle) * ORBIT_RADIUS, y: player.y - 8 + Math.sin(angle) * ORBIT_RADIUS * 0.62, angle });
    }
    return blades;
  }

  #effect(kind, x, y, x2, y2, radius, duration) {
    this.effects.push({ kind, x, y, x2, y2, radius, age: 0, duration, seed: seedFrom(x, y, this.effects.length, performance.now() % 997) });
    if (this.effects.length > 24) this.effects.shift();
  }

  #age(deltaTime) {
    for (const effect of this.effects) effect.age += deltaTime;
    this.effects = this.effects.filter((effect) => effect.age < effect.duration);
  }

  // ---------- Desenho ----------

  render(ctx, player) {
    if (!player) return;
    const stats = this.stats;
    ctx.save();
    if (stats.orbitals > 0 && player.health > 0) {
      additive(ctx, () => {
        for (const blade of this.#blades(player, stats.orbitals)) {
          // Rastro curto atrás da lâmina.
          for (let k = 1; k <= 4; k += 1) {
            const a = blade.angle - k * 0.09;
            glow(ctx, player.x + Math.cos(a) * ORBIT_RADIUS, player.y - 8 + Math.sin(a) * ORBIT_RADIUS * 0.62, 7 - k, "205,160,255", 0.35 - k * 0.07);
          }
          glow(ctx, blade.x, blade.y, 22, "170,110,255", 0.65);
          ctx.save();
          ctx.translate(blade.x, blade.y);
          ctx.rotate(blade.angle + Math.PI / 2);
          ctx.fillStyle = rgba("190,140,255", 0.9);
          ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(5, 0); ctx.lineTo(0, 13); ctx.lineTo(-5, 0); ctx.closePath(); ctx.fill();
          ctx.fillStyle = rgba("255,255,255", 0.95);
          ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(2, 0); ctx.lineTo(0, 8); ctx.lineTo(-2, 0); ctx.closePath(); ctx.fill();
          ctx.restore();
        }
      });
    }
    for (const effect of this.effects) {
      const t = Math.min(1, effect.age / effect.duration);
      if (effect.kind === "zap") {
        additive(ctx, () => {
          bolt(ctx, effect.x, effect.y, effect.x2, effect.y2, effect.seed, "125,220,255", 1 - t, 2.6, 14);
          glow(ctx, effect.x2, effect.y2, 26, "125,220,255", 0.7 * (1 - t));
        });
      } else if (effect.kind === "boom") {
        additive(ctx, () => {
          glow(ctx, effect.x, effect.y, effect.radius * (0.5 + 0.4 * easeOut(t)), "255,140,60", 0.5 * (1 - t));
          ring(ctx, effect.x, effect.y, effect.radius * easeOut(t), 3, "255,170,80", 1 - t);
          sparks(ctx, effect.x, effect.y, effect.seed, 10, t, effect.radius, "255,200,120", 2);
        });
      } else if (effect.kind === "meteor") {
        const impact = 0.65 / effect.duration;
        if (t < impact) {
          // Mira no chão e o meteoro descendo em diagonal.
          const p = t / impact;
          ctx.strokeStyle = rgba("205,160,255", 0.5 + 0.4 * p);
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 5]);
          ctx.beginPath(); ctx.ellipse(effect.x, effect.y, effect.radius, effect.radius * 0.55, 0, 0, TAU); ctx.stroke();
          ctx.setLineDash([]);
          const mx = effect.x + (1 - p) * 220; const my = effect.y - (1 - p) * 420;
          additive(ctx, () => {
            ctx.strokeStyle = rgba("236,224,255", 0.5);
            ctx.lineWidth = 6;
            ctx.beginPath(); ctx.moveTo(mx + 60, my - 110); ctx.lineTo(mx, my); ctx.stroke();
            glow(ctx, mx, my, 26, "205,160,255", 0.9);
          });
        } else {
          const p = (t - impact) / (1 - impact);
          additive(ctx, () => {
            glow(ctx, effect.x, effect.y, effect.radius * 1.3, "205,160,255", 0.8 * (1 - p));
            ring(ctx, effect.x, effect.y, effect.radius * (0.4 + 0.8 * easeOut(p)), 4, "205,160,255", 1 - p);
            sparks(ctx, effect.x, effect.y, effect.seed, 16, p, effect.radius * 1.2, "236,224,255", 2.5);
          });
        }
      } else if (effect.kind === "slash") {
        additive(ctx, () => glow(ctx, effect.x, effect.y, effect.radius * (1 + t), "205,160,255", 0.7 * (1 - t)));
      }
    }
    ctx.restore();
  }

  // ---------- Rede e partida salva ----------

  get netState() {
    return {
      p: [...this.picks],
      a: Math.round(this.#orbitAngle * 100) / 100,
      e: this.effects.map((effect) => [EFFECT_KINDS.indexOf(effect.kind), Math.round(effect.x), Math.round(effect.y), Math.round(effect.x2), Math.round(effect.y2), Math.round(effect.radius), Math.round(effect.age * 100) / 100, effect.duration, effect.seed]),
    };
  }

  applyNetState(state) {
    if (!state) return;
    if (Array.isArray(state.p)) {
      this.picks = new Map(state.p.filter(([id, rank]) => findAugment(id) && Number.isFinite(rank)));
      this.#stats = null;
    }
    if (Number.isFinite(state.a)) this.#orbitAngle = state.a;
    if (Array.isArray(state.e)) {
      this.effects = state.e.map(([kind, x, y, x2, y2, radius, age, duration, seed]) => ({
        kind: EFFECT_KINDS[kind] ?? "boom", x, y, x2, y2, radius, age: Number(age) || 0, duration: Number(duration) || 0.3, seed,
      }));
    }
  }

  advanceNet(deltaTime) {
    this.#age(deltaTime);
    this.#orbitAngle = (this.#orbitAngle + ORBIT_SPEED * deltaTime) % TAU;
  }

  // Oferta para o convidado escolher (vai junto do snapshot).
  get offerWire() {
    return this.offer ? { o: this.offer, r: this.rerolls, l: this.offerLevel } : null;
  }

  serialize(player) {
    return { p: [...this.picks], r: this.rerolls, d: this.pending, lives: player?.extraLives ?? 0 };
  }

  restore(data, player) {
    if (!data) return;
    this.picks = new Map((Array.isArray(data.p) ? data.p : []).filter(([id, rank]) => findAugment(id) && Number.isFinite(rank)));
    this.rerolls = Number.isFinite(data.r) ? Math.max(0, Math.min(MAX_REROLLS, data.r)) : START_REROLLS;
    this.pending = Number.isFinite(data.d) ? Math.max(0, data.d) : 0;
    this.#stats = null;
    if (player) {
      this.apply(player, null);
      player.extraLives = Number.isFinite(data.lives) ? Math.max(0, data.lives) : 0;
    }
  }
}

export function isGiant(enemy) { return GIANTS.has(enemy?.type); }
