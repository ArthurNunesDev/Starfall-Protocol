import { settings } from "./Settings.js";
import { directionToTarget, drawEnemyFrame, EnemyAnimator } from "./EnemySprite.js";
import { BOSS_ROSTER } from "./bosses.js";

// Folhas recoloridas uma vez por filtro (chefes diferentes usam a mesma arte com outra cor).
const tintedSheets = new WeakMap();
function tintedAssets(assets, filter) {
  if (!filter || !assets?.image || typeof document === "undefined") return assets;
  let byFilter = tintedSheets.get(assets);
  if (!byFilter) { byFilter = new Map(); tintedSheets.set(assets, byFilter); }
  let tinted = byFilter.get(filter);
  if (!tinted) {
    const canvas = document.createElement("canvas");
    canvas.width = assets.image.naturalWidth || assets.image.width;
    canvas.height = assets.image.naturalHeight || assets.image.height;
    const context = canvas.getContext("2d");
    context.filter = filter;
    context.drawImage(assets.image, 0, 0);
    tinted = { ...assets, image: canvas };
    byFilter.set(filter, tinted);
  }
  return tinted;
}

const allySheets = new WeakMap();
function allyAssets(assets) {
  if (!assets?.image || typeof document === "undefined") return assets;
  let tinted = allySheets.get(assets);
  if (!tinted) {
    const canvas = document.createElement("canvas");
    canvas.width = assets.image.naturalWidth || assets.image.width;
    canvas.height = assets.image.naturalHeight || assets.image.height;
    const context = canvas.getContext("2d");
    context.filter = "hue-rotate(125deg) saturate(1.5)";
    context.drawImage(assets.image, 0, 0);
    tinted = { ...assets, image: canvas };
    allySheets.set(assets, tinted);
  }
  return tinted;
}

const ENEMY_CONFIG = Object.freeze({
  brute: { name: "Brute", health: 20, healthPerWave: 5, damage: 2.5, damagePerWave: 1, speed: 76, radius: 22, scale: 1.5, range: 54, cooldown: 1.45 },
  crawler: { name: "Crawler", health: 450, healthPerWave: 50, damage: 25, damagePerWave: 5, speed: 126, radius: 15, scale: 1.5, range: 39, cooldown: 0.9 },
  spitter: { name: "Spitter", health: 150, healthPerWave: 15, damage: 10, damagePerWave: 2.5, speed: 62, radius: 17, scale: 1.5, range: 300, cooldown: 2.5 },
  bloater: { name: "Bloater", health: 1000, healthPerWave: 100, damage: 65, damagePerWave: 10, speed: 48, radius: 25, scale: 1.5, range: 66, cooldown: 0 },
  boss: { name: "Boss", health: 1400, speed: 55, radius: 48, scale: 1.5, damage: 24, range: 104, cooldown: 1.7 },
  // ----- Inimigos novos (arte em src/core/creatureSprites.js) -----
  mite: { name: "Ácaro", health: 6, healthPerWave: 2, damage: 1.5, damagePerWave: 0.5, speed: 150, radius: 10, scale: 1.25, range: 30, cooldown: 0.8, flying: true,
    description: "Inseto voador que chega em bando e passa por cima das paredes." },
  sentinel: { name: "Vigia", health: 110, healthPerWave: 12, damage: 14, damagePerWave: 3, speed: 58, radius: 16, scale: 1.5, range: 460, cooldown: 3.2,
    description: "Tripé de longe: mira um laser (a linha vermelha avisa) e dispara." },
  mortar: { name: "Morteiro", health: 260, healthPerWave: 30, damage: 18, damagePerWave: 4, speed: 40, radius: 22, scale: 1.5, range: 520, cooldown: 4,
    description: "Carapaça com canhão: lança bombas onde você está (o círculo avisa)." },
  symbiote: { name: "Simbionte", health: 140, healthPerWave: 15, damage: 6, damagePerWave: 1.5, speed: 70, radius: 18, scale: 1.5, range: 44, cooldown: 3.5,
    description: "Fica atrás do grupo e cura os inimigos em volta, deixando-os mais resistentes." },
  stalker: { name: "Espreitador", health: 90, healthPerWave: 10, damage: 12, damagePerWave: 3, speed: 95, radius: 15, scale: 1.5, range: 46, cooldown: 1.2,
    description: "Assassino invisível: some, teleporta para perto de você e ataca." },
  slime: { name: "Gosma", health: 120, healthPerWave: 18, damage: 8, damagePerWave: 2, speed: 70, radius: 22, scale: 1.5, range: 40, cooldown: 1.1,
    description: "Bolha ácida que pula; ao morrer se divide em duas menores (duas vezes)." },
});

// Gosma: tamanho e força de cada geração (a grande se divide em 2, e cada uma em mais 2).
const SLIME_GENERATIONS = Object.freeze([
  { scale: 1.5, radius: 22, health: 1, damage: 1, speed: 1 },
  { scale: 1.05, radius: 15, health: 0.4, damage: 0.6, speed: 1.3 },
  { scale: 0.75, radius: 10, health: 0.2, damage: 0.4, speed: 1.6 },
]);

// Índices compactos usados para enviar inimigos pela rede no multijogador.
const NET_TYPES = Object.freeze(["brute", "crawler", "spitter", "bloater", "boss", "mite", "sentinel", "mortar", "symbiote", "stalker", "slime"]);
const NET_ANIMATIONS = Object.freeze(["idle", "run", "melee", "spit", "slam", "roar", "hurt", "death", "explode"]);
const NET_DIRECTIONS = Object.freeze(["N", "NE", "E", "SE", "S", "SW", "W", "NW"]);
const NET_SNAP_DISTANCE = 160;
// Elite: vida ×3,5, dano +30%, 20% maior.
export const ELITE_HEALTH = 3.5;
export const ELITE_DAMAGE = 1.3;
const ELITE_SCALE = 1.2;
let nextNetId = 1;

function round(value, decimals = 1) {
  const factor = 10 ** decimals;
  return Math.round((Number(value) || 0) * factor) / factor;
}

export class Enemy {
  // Total de acertos em inimigos (som de impacto).
  static hitCount = 0;
  // Muitos inimigos na tela: as barras de vida ficam sem o texto "vida / máx." (menos poluição).
  static crowded = false;
  #damageModifiers = new Map();
  #netTarget = null;
  constructor(type, x, y, assets, wave = 1, bossMultiplier = 1) {
    const config = ENEMY_CONFIG[type];
    if (!config || !assets?.[type]) throw new TypeError(`Tipo ou assets de inimigo inválido: ${type}.`);
    this.type = type;
    this.name = config.name;
    this.description = config.description ?? null;
    // Voa por cima das estruturas (não contorna paredes).
    this.flying = config.flying === true;
    this.x = x;
    this.y = y;
    const waveLevel = Math.max(1, Math.floor(Number(wave) || 1));
    const bossScale = type === "boss" && Number.isFinite(bossMultiplier) ? Math.max(1, bossMultiplier) : 1;
    const health = (config.health + (config.healthPerWave ?? 0) * (waveLevel - 1)) * bossScale;
    this.health = health;
    this.maxHealth = health;
    this.speed = config.speed;
    this.radius = config.radius;
    this.damage = (config.damage + (config.damagePerWave ?? 0) * (waveLevel - 1)) * bossScale;
    this.damageMultiplier = bossScale;
    this.range = config.range;
    this.cooldown = config.cooldown;
    this.attackTimer = Math.random() * 0.4;
    this.scale = config.scale;
    this.animator = new EnemyAnimator(assets[type].atlas);
    this.assets = assets[type];
    this.dead = false;
    this.removed = false;
    this.exploding = false;
    this.attackLocked = false;
    this.phaseTwo = false;
    this.hitFlash = 0;
    this.lastDamage = 0;
    this.damageTextTimer = 0;
    this.damageTextOffset = 0;
    this.stunTimer = 0;
    this.trappedTimer = 0;
    this.tauntTarget = null;
    this.tauntTimer = 0;
    this.damageTakenMultiplier = 1;
    // Estados dos aprimoramentos: lentidão (gelo) e dano contínuo (fogo, choque).
    this.chillTimer = 0;
    this.chillAmount = 0;
    this.burnTimer = 0;
    this.burnDps = 0;
    this.burnOwner = null;
    this.burnKind = "fire";
    this.burnPending = 0;
    this.rangedDisabledTimer = 0;
    // Infecção (Nanovírus): só para o desenho e a rede; o dano é contado pelos aprimoramentos.
    this.infectTimer = 0;
    // Elite: mais forte, maior, com aura dourada; solta um Núcleo Estelar.
    this.elite = false;
    this.isAlly = false;
    this.allyTimer = 0;
    // Reanimado por um aprimoramento: some quando o tempo de aliado acaba.
    this.summoned = false;
    // Golpes especiais marcados no chão (chefes e elites): parado conjurando.
    this.castLock = 0;
    this.castAnimation = "roar";
    this.skillTimer = undefined;
    this.lastSkill = null;
    this.dash = null;
    // Qual chefe da lista (cor, tamanho e golpes); -1 para os demais.
    this.variant = -1;
    // Gosma: geração (0 = grande, 2 = a menor).
    this.generation = 0;
    // Espreitador: invisível até atacar, teleportar ou levar dano.
    this.cloaked = type === "stalker";
    this.revealTimer = 0;
    this.blinkTimer = 3 + Math.random() * 2;
    // Casca do Simbionte: recebe menos dano por um tempo.
    this.armorTimer = 0;
    this.armorAmount = 0;
    this.netId = nextNetId++;
    // Definidos pelo EnemyManager quando o mapa tem obstáculos.
    this.pathDirection = null;
    this.lineOfSight = true;
  }

  // [id, tipo, x, y, vida, vidaMáx, animação, quadro, direção, flags, último dano, tempo do texto]
  get netState() {
    const flags = (this.dead ? 1 : 0) | (this.isAlly ? 2 : 0) | (this.hitFlash > 0 ? 4 : 0)
      | (this.exploding ? 8 : 0) | (this.animator.finished ? 16 : 0) | (this.lastCrit ? 32 : 0)
      | (this.burnTimer > 0 ? (this.burnKind === "shock" ? 256 : 64) : 0) | (this.chillTimer > 0 ? 128 : 0)
      | (this.infectTimer > 0 ? 512 : 0) | (this.elite ? 1024 : 0)
      | (this.cloaked ? 2048 : 0) | (this.armorTimer > 0 ? 4096 : 0);
    return [
      this.netId, NET_TYPES.indexOf(this.type), Math.round(this.x), Math.round(this.y),
      round(this.health), round(this.maxHealth), NET_ANIMATIONS.indexOf(this.animator.name),
      this.animator.frame, NET_DIRECTIONS.indexOf(this.animator.direction), flags,
      this.lastDamage, round(this.damageTextTimer, 2), this.type === "slime" ? this.generation : this.variant,
    ];
  }

  // Gosma menor (nasce da divisão): menos vida, menor e mais rápida.
  setGeneration(generation, { stats = true } = {}) {
    if (this.type !== "slime") return;
    const next = Math.max(0, Math.min(SLIME_GENERATIONS.length - 1, Math.floor(generation) || 0));
    if (next === this.generation && stats) return;
    const from = SLIME_GENERATIONS[this.generation];
    const to = SLIME_GENERATIONS[next];
    this.generation = next;
    this.scale = to.scale * (this.elite ? ELITE_SCALE : 1);
    this.radius = to.radius * (this.elite ? ELITE_SCALE : 1);
    if (!stats) return;
    this.maxHealth = this.maxHealth / from.health * to.health;
    this.health = this.maxHealth;
    this.damage = this.damage / from.damage * to.damage;
    this.speed = this.speed / from.speed * to.speed;
  }

  // Chefe da lista: cor, tamanho, velocidade e vida próprios.
  setVariant(index, { stats = true } = {}) {
    const boss = BOSS_ROSTER[index];
    if (!boss || this.type !== "boss" || this.variant === index) return;
    this.variant = index;
    this.scale = (ENEMY_CONFIG.boss.scale ?? 1.5) * boss.scale;
    if (!stats) return;
    this.radius = ENEMY_CONFIG.boss.radius * boss.scale;
    this.speed *= boss.speed;
    this.maxHealth *= boss.health;
    this.health = this.maxHealth;
  }

  static fromNetState(data, assets) {
    const type = NET_TYPES[data?.[1]];
    if (!type || !assets?.[type]) return null;
    const enemy = new Enemy(type, Number(data[2]) || 0, Number(data[3]) || 0, assets);
    enemy.applyNetState(data, true);
    return enemy;
  }

  applyNetState(data, snap = false) {
    this.netId = data[0];
    const x = Number(data[2]) || 0;
    const y = Number(data[3]) || 0;
    if (snap || Math.hypot(x - this.x, y - this.y) > NET_SNAP_DISTANCE) { this.x = x; this.y = y; }
    this.#netTarget = { x, y };
    this.health = Number(data[4]) || 0;
    this.maxHealth = Number(data[5]) || 1;
    const flags = Number(data[9]) || 0;
    this.dead = (flags & 1) !== 0;
    this.isAlly = (flags & 2) !== 0;
    this.hitFlash = (flags & 4) !== 0 ? 0.12 : 0;
    this.lastCrit = (flags & 32) !== 0;
    this.burnTimer = (flags & (64 | 256)) !== 0 ? 0.3 : 0;
    this.burnKind = (flags & 256) !== 0 ? "shock" : "fire";
    this.chillTimer = (flags & 128) !== 0 ? 0.3 : 0;
    this.infectTimer = (flags & 512) !== 0 ? 0.3 : 0;
    const elite = (flags & 1024) !== 0;
    if (elite !== this.elite) { this.elite = elite; this.scale = (ENEMY_CONFIG[this.type]?.scale ?? 1.5) * (elite ? ELITE_SCALE : 1); }
    this.cloaked = (flags & 2048) !== 0;
    this.armorTimer = (flags & 4096) !== 0 ? 0.3 : 0;
    this.exploding = (flags & 8) !== 0;
    this.lastDamage = Number(data[10]) || 0;
    this.damageTextTimer = Number(data[11]) || 0;
    this.damageTextOffset = Math.max(0, 0.75 - this.damageTextTimer) * 24;
    if (this.type === "slime") { if (Number.isFinite(data[12]) && data[12] !== this.generation) this.setGeneration(data[12], { stats: false }); }
    else if (Number.isFinite(data[12]) && data[12] >= 0) this.setVariant(data[12], { stats: false });
    this.animator.direction = NET_DIRECTIONS[data[8]] ?? this.animator.direction;
    const animation = NET_ANIMATIONS[data[6]];
    if (animation) this.animator.setState(animation, data[7], (flags & 16) !== 0);
  }

  // Entre um snapshot e outro, desliza até a posição informada pelo anfitrião.
  advanceNet(deltaTime) {
    if (!this.#netTarget) return;
    const response = 1 - Math.exp(-18 * Math.max(0, deltaTime));
    this.x += (this.#netTarget.x - this.x) * response;
    this.y += (this.#netTarget.y - this.y) * response;
    this.hitFlash = Math.max(0, this.hitFlash - deltaTime);
  }

  applyStun(duration) { this.stunTimer = Math.max(this.stunTimer, duration); }
  applyChill(amount, duration) {
    if (!(amount > 0) || !(duration > 0)) return;
    this.chillAmount = Math.min(0.7, Math.max(this.chillTimer > 0 ? this.chillAmount : 0, amount));
    this.chillTimer = Math.max(this.chillTimer, duration);
  }
  applyBurn(dps, duration, owner = null, kind = "fire") {
    if (!(dps > 0) || !(duration > 0) || this.dead) return;
    this.burnDps = Math.max(this.burnTimer > 0 ? this.burnDps : 0, dps);
    this.burnTimer = Math.max(this.burnTimer, duration);
    this.burnOwner = owner ?? this.burnOwner;
    this.burnKind = kind;
  }
  setTrapped(duration) { this.trappedTimer = Math.max(this.trappedTimer, duration); }
  setTaunt(target, duration) { this.tauntTarget = target; this.tauntTimer = Math.max(this.tauntTimer, duration); }
  disableRanged(duration) { this.rangedDisabledTimer = Math.max(this.rangedDisabledTimer, duration); }
  applyDamageTakenMultiplier(multiplier, duration, source = "generic") {
    if (!Number.isFinite(multiplier) || multiplier < 1 || !Number.isFinite(duration) || duration <= 0) return;
    const current = this.#damageModifiers.get(source);
    this.#damageModifiers.set(source, {
      multiplier: Math.max(current?.multiplier ?? 1, multiplier),
      remaining: Math.max(current?.remaining ?? 0, duration),
    });
    this.damageTakenMultiplier = Math.max(1, ...[...this.#damageModifiers.values()].map((modifier) => modifier.multiplier));
  }
  convertToAlly(duration) { this.isAlly = true; this.allyTimer = duration; }
  makeElite() {
    if (this.elite || this.type === "boss") return;
    this.elite = true;
    this.maxHealth *= ELITE_HEALTH;
    this.health = this.maxHealth;
    this.damage *= ELITE_DAMAGE;
    this.damageMultiplier *= ELITE_DAMAGE;
    this.radius *= ELITE_SCALE;
    this.scale *= ELITE_SCALE;
  }

  update(target, deltaTime, world) {
    if (this.removed) return [];
    this.hitFlash = Math.max(0, this.hitFlash - deltaTime);
    this.stunTimer = Math.max(0, this.stunTimer - deltaTime);
    this.trappedTimer = Math.max(0, this.trappedTimer - deltaTime);
    this.tauntTimer = Math.max(0, this.tauntTimer - deltaTime);
    this.chillTimer = Math.max(0, this.chillTimer - deltaTime);
    this.infectTimer = Math.max(0, this.infectTimer - deltaTime);
    this.armorTimer = Math.max(0, this.armorTimer - deltaTime);
    if (this.type === "stalker") {
      this.revealTimer = Math.max(0, this.revealTimer - deltaTime);
      this.blinkTimer = Math.max(0, this.blinkTimer - deltaTime);
      this.cloaked = this.revealTimer <= 0 && !this.dead && !this.isAlly;
    }
    // Dano contínuo aplicado em pulsos de 0,5 s (o número de dano não pisca a cada quadro).
    if (this.burnTimer > 0 && !this.dead) {
      this.burnTimer = Math.max(0, this.burnTimer - deltaTime);
      this.burnPending += this.burnDps * deltaTime;
      if (this.burnPending >= this.burnDps * 0.5 || this.burnTimer === 0) {
        const amount = this.burnPending;
        this.burnPending = 0;
        this.takeDamage(amount, { owner: this.burnOwner });
      }
    }
    // Sem modificadores ativos (o caso comum) não aloca nada: com 150 inimigos isso pesa.
    if (this.#damageModifiers.size) {
      let multiplier = 1;
      for (const [source, modifier] of this.#damageModifiers) {
        modifier.remaining -= deltaTime;
        if (modifier.remaining <= 0) this.#damageModifiers.delete(source);
        else multiplier = Math.max(multiplier, modifier.multiplier);
      }
      this.damageTakenMultiplier = multiplier;
    } else this.damageTakenMultiplier = 1;
    this.rangedDisabledTimer = Math.max(0, this.rangedDisabledTimer - deltaTime);
    if (this.tauntTimer <= 0) this.tauntTarget = null;
    this.damageTextTimer = Math.max(0, this.damageTextTimer - deltaTime);
    if (this.damageTextTimer > 0) this.damageTextOffset += deltaTime * 24;

    if (this.dead) {
      this.animator.update(deltaTime);
      if (this.animator.finished) this.removed = true;
      return [];
    }

    if (!this.exploding && (this.stunTimer > 0 || this.trappedTimer > 0)) {
      this.attackLocked = false;
      this.animator.play("idle");
      this.animator.update(deltaTime);
      return [];
    }
    // Conjurando um golpe marcado (ou no meio de uma investida): fica parado, sem atacar.
    if (this.castLock > 0) {
      this.castLock = Math.max(0, this.castLock - deltaTime);
      this.attackLocked = false;
      if (target) this.animator.direction = directionToTarget(target.x - this.x, target.y - this.y);
      if (!this.animator.play(this.castAnimation, false)) this.animator.play("idle");
      this.animator.update(deltaTime);
      return [];
    }
    this.attackTimer = Math.max(0, this.attackTimer - deltaTime);
    const dx = target.x - this.x;
    const dy = target.y - this.y;
    const centerDistance = Math.max(0.001, Math.hypot(dx, dy));
    const nx = dx / centerDistance;
    const ny = dy / centerDistance;
    // Alvo maior que um operador (dirigindo o Bradley): conta até a borda dele.
    const distance = Math.max(0.001, centerDistance - (target.reachBonus ?? 0));
    this.animator.direction = directionToTarget(nx, ny);

    if (this.type === "bloater" && distance <= this.range && !this.exploding) {
      this.exploding = true;
      this.animator.play("explode", true);
    }

    if (this.type === "boss" && !this.phaseTwo && this.health <= this.maxHealth * 0.5) {
      this.phaseTwo = true;
      this.speed *= 1.25;
      this.animator.play("roar", true);
      this.attackLocked = true;
    }

    if (this.exploding) {
      const events = this.animator.update(deltaTime);
      if (events.includes("blast")) {
        this.dead = true;
        this.removed = true;
      }
      if (this.animator.finished) this.removed = true;
      return events.map((name) => ({ name, enemy: this, targetX: target.x, targetY: target.y }));
    }

    if (this.attackLocked) {
      const events = this.animator.update(deltaTime);
      if (this.animator.finished) this.attackLocked = false;
      return events.map((name) => ({ name, enemy: this, targetX: target.x, targetY: target.y }));
    }

    // O Espreitador aparece enquanto ataca.
    if (this.type === "stalker" && this.animator.name === "melee" && !this.animator.finished) this.reveal(1.2);
    if (!this.animator.finished && ["melee", "spit", "slam", "roar"].includes(this.animator.name)) {
      const events = this.animator.update(deltaTime);
      if (this.animator.finished) this.attackLocked = false;
      return events.map((name) => ({ name, enemy: this, targetX: target.x, targetY: target.y }));
    }

    // Direção de aproximação: reta até o alvo ou a rota que contorna estruturas.
    const approach = this.pathDirection ?? [nx, ny];
    if (this.type === "boss") this.#updateBoss(distance, nx, ny, deltaTime, world, approach);
    else if (this.type === "spitter") this.#updateSpitter(distance, nx, ny, deltaTime, world, approach);
    else if (this.type === "sentinel") this.#updateRanged(distance, nx, ny, deltaTime, world, approach, { near: 260, far: this.range, needSight: true });
    else if (this.type === "mortar") this.#updateRanged(distance, nx, ny, deltaTime, world, approach, { near: 240, far: this.range, needSight: false });
    else if (this.type === "symbiote") this.#updateSupport(distance, nx, ny, deltaTime, world, approach);
    else if (this.type === "stalker") this.#updateStalker(distance, nx, ny, deltaTime, world, approach);
    else if (this.type === "slime") this.#updateSlime(distance, nx, ny, deltaTime, world, approach);
    else this.#updateChaser(distance, nx, ny, deltaTime, world, approach);

    return this.animator.update(deltaTime)
      .map((name) => ({ name, enemy: this, targetX: target.x, targetY: target.y }));
  }

  #move(nx, ny, deltaTime, world, baseSpeed = this.speed) {
    const speed = this.chillTimer > 0 ? baseSpeed * (1 - this.chillAmount) : baseSpeed;
    this.x = Math.max(this.radius, Math.min(world.width - this.radius, this.x + nx * speed * deltaTime));
    this.y = Math.max(this.radius, Math.min(world.height - this.radius, this.y + ny * speed * deltaTime));
    this.animator.play("run");
  }

  #approach([ax, ay], deltaTime, world, speed = this.speed) {
    if (this.pathDirection) this.animator.direction = directionToTarget(ax, ay);
    this.#move(ax, ay, deltaTime, world, speed);
  }

  #updateChaser(distance, nx, ny, deltaTime, world, approach) {
    if (distance <= this.range && this.lineOfSight) {
      if (this.attackTimer <= 0) {
        this.attackTimer = this.cooldown;
        this.animator.play("melee", true);
        this.attackLocked = true;
      } else {
        this.animator.play("idle");
      }
      return;
    }
    this.#approach(approach, deltaTime, world);
  }

  #updateSpitter(distance, nx, ny, deltaTime, world, approach) {
    if (this.rangedDisabledTimer > 0) { this.#move(-nx, -ny, deltaTime, world, this.speed * 1.15);
    } else if (distance < 220 && this.lineOfSight) {
      this.#move(-nx, -ny, deltaTime, world, this.speed * 1.15);
    } else if (distance > 370 || !this.lineOfSight) {
      // Sem visão do alvo (atrás de um prédio), contorna em vez de cuspir na parede.
      this.#approach(approach, deltaTime, world);
    } else if (this.attackTimer <= 0) {
      this.attackTimer = this.cooldown;
      this.animator.play("spit", true);
      this.attackLocked = true;
    } else {
      this.animator.play("idle");
    }
  }

  // Vigia e Morteiro: ficam na faixa de distância e atacam de longe.
  #updateRanged(distance, nx, ny, deltaTime, world, approach, { near, far, needSight }) {
    const sight = this.lineOfSight || !needSight;
    if (this.rangedDisabledTimer > 0 || (distance < near && this.lineOfSight)) {
      this.#move(-nx, -ny, deltaTime, world, this.speed * 1.1);
    } else if (distance > far || !sight) {
      this.#approach(approach, deltaTime, world);
    } else if (this.attackTimer <= 0) {
      this.attackTimer = this.cooldown;
      this.animator.play("spit", true);
      this.attackLocked = true;
    } else {
      this.animator.play("idle");
    }
  }

  // Simbionte: fica atrás do grupo e cura de tempos em tempos.
  #updateSupport(distance, nx, ny, deltaTime, world, approach) {
    if (this.attackTimer <= 0 && distance < 620) {
      this.attackTimer = this.cooldown;
      this.animator.play("roar", true);
      this.attackLocked = true;
      return;
    }
    if (distance < 210) this.#move(-nx, -ny, deltaTime, world, this.speed * 1.2);
    else if (distance > 330) this.#approach(approach, deltaTime, world);
    else this.animator.play("idle");
  }

  // Espreitador: chega invisível e, de tempos em tempos, teleporta para perto.
  #updateStalker(distance, nx, ny, deltaTime, world, approach) {
    if (this.blinkTimer <= 0 && distance > 130 && distance < 460 && this.lineOfSight) {
      this.blinkTimer = 5 + Math.random() * 2;
      this.animator.play("roar", true);
      this.attackLocked = true;
      return;
    }
    this.#updateChaser(distance, nx, ny, deltaTime, world, approach);
  }

  // Gosma: anda aos pulos (só avança no meio do pulo).
  #updateSlime(distance, nx, ny, deltaTime, world, approach) {
    if (distance <= this.range && this.lineOfSight) { this.#updateChaser(distance, nx, ny, deltaTime, world, approach); return; }
    const airborne = this.animator.name !== "run" || this.animator.frame === 1 || this.animator.frame === 2;
    this.#approach(approach, deltaTime, world, this.speed * (airborne ? 1.5 : 0.25));
  }

  // Revelado (atacou, teleportou ou levou dano): visível por um tempo.
  reveal(seconds) {
    if (this.type !== "stalker") return;
    this.revealTimer = Math.max(this.revealTimer, seconds);
    this.cloaked = false;
  }

  // Casca do Simbionte.
  applyArmor(amount, duration) {
    this.armorAmount = Math.max(this.armorTimer > 0 ? this.armorAmount : 0, amount);
    this.armorTimer = Math.max(this.armorTimer, duration);
  }

  #updateBoss(distance, nx, ny, deltaTime, world, approach) {
    if (distance > 390 || (!this.lineOfSight && distance > 125)) {
      this.#approach(approach, deltaTime, world);
      return;
    }
    if (this.attackTimer > 0) {
      if (distance > 170) this.#approach(approach, deltaTime, world, this.speed * 0.55);
      else this.animator.play("idle");
      return;
    }

    this.attackTimer = this.phaseTwo ? 1.15 : 1.7;
    if (distance <= 125) this.animator.play("melee", true);
    else if (distance <= 260) this.animator.play("slam", true);
    else this.animator.play("spit", true);
    this.attackLocked = true;
  }

  // "owner" diz qual operador acertou por último (para os efeitos de abate);
  // "crit" destaca o número de dano.
  takeDamage(amount, { owner = null, crit = false } = {}) {
    if (this.dead || this.exploding || !Number.isFinite(amount) || amount <= 0) return false;
    if (owner) this.lastHitBy = owner;
    this.lastCrit = crit === true;
    Enemy.hitCount += 1;
    const previousHealth = this.health;
    const effectiveDamage = amount * this.damageTakenMultiplier * (this.armorTimer > 0 ? 1 - this.armorAmount : 1);
    this.reveal(1);
    // Avisa quem estiver ouvindo (roubo de vida dos aprimoramentos).
    Enemy.onDamaged?.(this, Math.min(effectiveDamage, previousHealth), this.lastHitBy ?? owner);
    this.health = Math.max(0, this.health - effectiveDamage);
    this.lastDamage = Math.ceil(previousHealth - this.health);
    this.damageTextTimer = 0.75;
    this.damageTextOffset = 0;
    this.hitFlash = 0.12;
    if (this.health <= 0) {
      this.dead = true;
      this.animator.play("death", true);
    } else if (this.animator.name !== "hurt") {
      this.animator.play("hurt", true);
    }
    return true;
  }

  // Fogo (laranja), choque (ciano) e gelo (azul) sobre o inimigo.
  #renderStatus(ctx) {
    if (this.dead || (this.burnTimer <= 0 && this.chillTimer <= 0 && this.infectTimer <= 0)) return;
    const time = performance.now() / 1000;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    if (this.infectTimer > 0) {
      // Infecção: bolhas verdes subindo e um halo esverdeado no chão.
      ctx.fillStyle = "rgba(120, 230, 90, .16)";
      ctx.beginPath(); ctx.ellipse(this.x, this.y + this.radius * 0.5, this.radius * 0.95, this.radius * 0.4, 0, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < 3; i += 1) {
        const phase = (time * 1.6 + i * 0.33 + this.y * 0.013) % 1;
        const x = this.x + Math.sin(i * 2.4 + time * 2) * this.radius * 0.55;
        const y = this.y - phase * this.radius * 1.5;
        ctx.strokeStyle = `rgba(150, 255, 110, ${0.75 * (1 - phase)})`;
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(x, y, 2.2 + phase * 1.5, 0, Math.PI * 2); ctx.stroke();
      }
    }
    if (this.burnTimer > 0) {
      const shock = this.burnKind === "shock";
      for (let i = 0; i < 4; i += 1) {
        const phase = (time * (shock ? 5 : 2.2) + i * 0.27 + this.x * 0.01) % 1;
        const x = this.x + Math.sin(i * 2.1 + time * 3) * this.radius * 0.6;
        const y = this.y - phase * this.radius * 1.6;
        ctx.fillStyle = shock ? `rgba(120, 235, 255, ${0.8 * (1 - phase)})` : `rgba(255, ${140 + i * 20}, 60, ${0.85 * (1 - phase)})`;
        ctx.beginPath(); ctx.arc(x, y, (shock ? 1.6 : 3) * (1 - phase * 0.6), 0, Math.PI * 2); ctx.fill();
      }
    }
    if (this.chillTimer > 0) {
      ctx.strokeStyle = "rgba(150, 215, 255, .55)";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(this.x, this.y + this.radius * 0.5, this.radius * 0.9, this.radius * 0.35, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = "rgba(150, 215, 255, .12)";
      ctx.fill();
    }
    ctx.restore();
  }

  // Casca verde do Simbionte em volta do inimigo.
  #renderArmor(ctx) {
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 140 + this.netId);
    ctx.save();
    ctx.strokeStyle = `rgba(110, 255, 170, ${0.45 + 0.25 * pulse})`;
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.arc(this.x, this.y - this.radius * 0.2, this.radius + 7, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "rgba(110, 255, 170, 0.08)";
    ctx.fill();
    ctx.restore();
  }

  // Elite: aura dourada pulsando sob o inimigo.
  #renderEliteAura(ctx) {
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 160 + this.netId);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const gradient = ctx.createRadialGradient(this.x, this.y + this.radius * 0.4, 0, this.x, this.y + this.radius * 0.4, this.radius * 1.6);
    gradient.addColorStop(0, `rgba(255, 210, 110, ${0.28 + 0.12 * pulse})`);
    gradient.addColorStop(1, "rgba(255, 180, 80, 0)");
    ctx.fillStyle = gradient;
    ctx.beginPath(); ctx.ellipse(this.x, this.y + this.radius * 0.4, this.radius * 1.6, this.radius * 0.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(255, 220, 130, ${0.55 + 0.3 * pulse})`;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(this.x, this.y + this.radius * 0.55, this.radius * 1.1, this.radius * 0.45, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  render(ctx) {
    if (this.removed) return;
    if (this.elite && !this.dead) this.#renderEliteAura(ctx);
    ctx.save();
    if (this.hitFlash > 0) ctx.globalAlpha = 0.65;
    // Espreitador invisível: só um tremor quase transparente.
    if (this.cloaked && !this.dead) {
      ctx.globalAlpha = 0.14 + 0.06 * Math.sin(performance.now() / 90 + this.netId);
      ctx.translate(Math.round(Math.sin(performance.now() / 60 + this.netId) * 1.5), 0);
    }
    // Inimigo convertido (Protocolo Hackear): folha recolorida uma vez, sem
    // ctx.filter a cada quadro (que é lento em máquinas sem aceleração).
    const assets = this.isAlly ? allyAssets(this.assets)
      : this.variant >= 0 ? tintedAssets(this.assets, BOSS_ROSTER[this.variant]?.filter) : this.assets;
    drawEnemyFrame(ctx, assets, this.animator, this.x, this.y, this.scale);
    ctx.restore();
    this.#renderStatus(ctx);
    if (this.armorTimer > 0 && !this.dead) this.#renderArmor(ctx);

    if (this.dead || this.cloaked) return;
    const barMode = settings.get("enemyHealthBars");
    const showBar = barMode === "always" || (barMode === "damaged" && (this.health < this.maxHealth || this.elite));
    const showDamage = settings.get("damageNumbers") && this.damageTextTimer > 0;
    if (!showBar && !showDamage) return;
    const width = this.type === "boss" ? 92 : this.elite ? 62 : 48;
    const barY = this.y - this.radius - 12;
    ctx.save();
    ctx.textAlign = "center";
    if (showBar) {
      const ratio = Math.max(0, Math.min(1, this.health / this.maxHealth));
      ctx.fillStyle = "rgba(3, 8, 16, 0.88)";
      ctx.fillRect(this.x - width / 2, barY, width, 5);
      ctx.fillStyle = this.type === "boss" ? "#f36b75" : this.elite ? "#ffd36b" : "#f0ad61";
      ctx.fillRect(this.x - width / 2, barY, width * ratio, 5);
      ctx.strokeStyle = "rgba(235, 245, 255, 0.55)";
      ctx.lineWidth = 0.7;
      ctx.strokeRect(this.x - width / 2, barY, width, 5);
      if (this.type === "boss" || !Enemy.crowded) {
        ctx.font = this.type === "boss" ? "700 11px Rajdhani, sans-serif" : "600 9px Rajdhani, sans-serif";
        ctx.fillStyle = "#f3f7ff";
        ctx.shadowColor = "#050b16";
        ctx.shadowBlur = 4;
        ctx.fillText(`${Math.ceil(this.health)} / ${Math.ceil(this.maxHealth)}`, this.x, barY - 3);
      }
    }
    if (showDamage) {
      // Crítico: número maior, laranja e com exclamação.
      ctx.font = this.lastCrit ? "700 17px Rajdhani, sans-serif" : "700 13px Rajdhani, sans-serif";
      ctx.fillStyle = this.lastCrit ? "#ffb347" : "#fff1a8";
      ctx.shadowColor = this.lastCrit ? "#ff4d3d" : "#ff9b55";
      ctx.shadowBlur = 8;
      ctx.globalAlpha = Math.min(1, this.damageTextTimer / 0.2);
      ctx.fillText(`-${this.lastDamage}${this.lastCrit ? "!" : ""}`, this.x, barY - (showBar && (this.type === "boss" || !Enemy.crowded) ? 19 : 4) - this.damageTextOffset);
    }
    ctx.restore();
  }
}

export { ENEMY_CONFIG };
