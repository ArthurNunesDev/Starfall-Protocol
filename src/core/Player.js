import { directionFromAngle, drawSoldierFrame, SpriteAnimator } from "./SoldierSprite.js";
import { drawWeaponSprite, hasWeaponSprite } from "./weaponSprites.js";
import { settings } from "./Settings.js";

const SPEED = 250;
const RADIUS = 15;
const SPRITE_SCALE = 1.5;
const MAX_HEALTH = 10;
const DAMAGE_COOLDOWN = 0.55;
// Mira (arma) gira suave; o corpo usa as 8 direções da folha de sprites.
const AIM_RESPONSE = 18;
// Aceleração curta: chega à velocidade máxima em ~0,08 s e para em ~0,06 s.
// Dá peso ao movimento sem deixar o controle "escorregadio".
const ACCELERATION_TIME = 0.08;
const BRAKING_TIME = 0.06;
// Margem pequena para o corpo não piscar quando a mira está bem na fronteira
// entre duas direções (pequena para o corpo acompanhar a arma de perto).
const DIRECTION_HYSTERESIS = 0.05;
const OCTANT = Math.PI / 4;
// Saltos maiores que isso num quadro são teleportes (fenda, retrocesso).
const TELEPORT_DISTANCE = 60;

function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }

// Cor de cada operador sobre a mesma folha de sprites. O filtro é aplicado UMA
// vez numa cópia da folha (ctx.filter a cada quadro derrubava o jogo para ~10
// FPS em máquinas sem aceleração). Também guarda a versão "clarão" do golpe.
const OPERATOR_TINTS = Object.freeze({
  "operator-02": "sepia(.65) saturate(1.5) hue-rotate(350deg)",
  "operator-03": "hue-rotate(55deg) saturate(1.2)",
  "operator-04": "hue-rotate(125deg) saturate(1.25)",
  "operator-05": "hue-rotate(250deg) saturate(1.35) brightness(1.05)",
});
const tintedSheets = new Map();
function tintedSheet(image, operatorId, flash = false) {
  const key = `${operatorId}:${flash ? 1 : 0}`;
  const cached = tintedSheets.get(key);
  if (cached?.source === image) return cached.canvas;
  const tint = (OPERATOR_TINTS[operatorId] ?? "") + (flash ? " brightness(2.6) saturate(.3)" : "");
  if (!tint.trim()) return image;
  if (typeof document === "undefined") return image;
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth || image.width;
  canvas.height = image.naturalHeight || image.height;
  const context = canvas.getContext("2d");
  context.filter = tint.trim();
  context.drawImage(image, 0, 0);
  tintedSheets.set(key, { source: image, canvas });
  return canvas;
}

function normalizeAngle(angle) {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

// Atributos do personagem (Dano, Poder, cadência...) em lista compacta para a rede.
const ATTRIBUTE_KEYS = ["level", "damage", "weaponBonus", "power", "fireRate", "crit", "critMultiplier", "cooldown", "armor", "lifesteal"];
function encodeAttributes(attributes) {
  if (!attributes) return undefined;
  return ATTRIBUTE_KEYS.map((key) => Math.round((Number(attributes[key]) || 0) * 1000) / 1000);
}
function decodeAttributes(list) {
  const attributes = {};
  ATTRIBUTE_KEYS.forEach((key, index) => { attributes[key] = Number(list[index]) || 0; });
  return attributes;
}

export class Player {
  // Atributos do personagem (preenchidos pelos aprimoramentos a cada quadro).
  attributes = null;
  x;
  y;
  #spriteAssets = null;
  #animator = null;
  #damageCooldown = 0;
  #speed = SPEED;
  #movementModifier = 1;
  #movementLocked = false;
  #damageReduction = 1;
  // Proteção temporária dada por habilidades (Domo, Santuário, Avatar...): multiplica o dano recebido.
  #guardMultiplier = 1;
  #guardTimer = 0;
  #reflectProjectiles = false;
  #knockbackImmune = false;
  #invulnerable = false;
  #damageInterceptor = null;
  #shieldAbsorbCallback = null;
  operatorId = "operator-01";
  #facingAngle = Math.PI / 2;
  // Direção do corpo (sprite): para onde anda; parado, para onde mira.
  #bodyAngle = Math.PI / 2;
  #bodyOctant = 2;
  // Velocidade pretendida (controle) e velocidade real medida (depois das colisões).
  vx = 0;
  vy = 0;
  #measuredVx = 0;
  #measuredVy = 0;
  #lastX = null;
  #lastY = null;
  #dust = [];
  #dustTimer = 0;
  #hurtPulse = false;
  // A mira foi atualizada recentemente (mouse, controle de mira ou alvo)?
  #aimFresh = 0;
  #emergencyShield = 0;
  #emergencyShieldTimer = 0;
  health = MAX_HEALTH;
  shield = 0;
  // Ajustes vindos dos aprimoramentos.
  maxHealth = MAX_HEALTH;
  speedMultiplier = 1;
  damageTakenMultiplier = 1;
  xpGain = 1;
  magnetMultiplier = 1;
  extraLives = 0;
  reviveFlash = 0;
  orbHeal = 0;
  // Aviso de dano recebido (espinhos, carapaça reativa): (dano, escudoQuebrou).
  onHurt = null;
  radius = RADIUS;
  // Veículo que o operador está dirigindo (o Bradley) ou null.
  vehicle = null;
  // Experiência própria (convidados no co-op); null usa a do EnemyManager.
  progress = null;
  // Escolhendo aprimoramento no co-op: parado e protegido até escolher.
  choosing = false;
  // Posição mudada por habilidade de outro operador (ex.: levantado pela Égide).
  forcedMove = false;
  damageFlash = 0;
  #moving = false;

  constructor(x, y, spriteAssets = null, operatorConfig = null) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new TypeError("A posição inicial do jogador deve ser numérica.");
    this.x = x;
    this.y = y;
    this.setSpriteAssets(spriteAssets);
    if (operatorConfig) this.setOperator(operatorConfig);
  }

  setSpriteAssets(assets) {
    this.#spriteAssets = assets;
    this.#animator = assets ? new SpriteAnimator(assets.atlas) : null;
    this.#syncSpriteDirection();
  }

  get facingAngle() { return this.#facingAngle; }
  setOperator(config) {
    this.operatorId = config.id;
    this.#speed = Number.isFinite(config.speed) ? config.speed : SPEED;
    this.#movementModifier = 1;
    this.#movementLocked = false;
    this.#damageReduction = 1;
    this.#reflectProjectiles = false;
    this.#knockbackImmune = false;
    this.#invulnerable = false;
    this.#damageInterceptor = null;
    this.#shieldAbsorbCallback = null;
    this.#damageCooldown = 0;
    this.#emergencyShield = 0;
    this.#emergencyShieldTimer = 0;
    this.shield = 0;
    this.maxHealth = MAX_HEALTH;
    this.speedMultiplier = 1;
    this.damageTakenMultiplier = 1;
    this.xpGain = 1;
    this.magnetMultiplier = 1;
    this.extraLives = 0;
    this.reviveFlash = 0;
    this.orbHeal = 0;
    this.onHurt = null;
    this.health = MAX_HEALTH;
    this.vx = 0; this.vy = 0;
    this.#measuredVx = 0; this.#measuredVy = 0;
    this.#lastX = null; this.#lastY = null;
    this.#dust = [];
  }
  setMovementModifier(value) { this.#movementModifier = Number.isFinite(value) ? Math.max(0, value) : 1; }
  setMovementLocked(value) { this.#movementLocked = value === true; }
  // Recebe menos dano por um tempo (vale a menor proteção ativa).
  guard(multiplier, seconds) {
    if (!Number.isFinite(multiplier) || !(seconds > 0)) return;
    this.#guardMultiplier = this.#guardTimer > 0 ? Math.min(this.#guardMultiplier, multiplier) : multiplier;
    this.#guardTimer = Math.max(this.#guardTimer, seconds);
  }
  get guarded() { return this.#guardTimer > 0 ? this.#guardMultiplier : 1; }

  setDamageReduction(value) { this.#damageReduction = Number.isFinite(value) ? clamp(value, 0, 1) : 1; }
  setReflectProjectiles(value) { this.#reflectProjectiles = value === true; }
  setKnockbackImmune(value) { this.#knockbackImmune = value === true; }
  setInvulnerable(value) { this.#invulnerable = value === true; }
  setDamageInterceptor(callback) { this.#damageInterceptor = typeof callback === "function" ? callback : null; }
  setShieldAbsorbCallback(callback) { this.#shieldAbsorbCallback = typeof callback === "function" ? callback : null; }
  get movementLocked() { return this.#movementLocked; }
  // Dirigindo: o corpo do operador vira o do tanque (inimigos miram na borda dele).
  get inVehicle() { return this.vehicle !== null; }
  get reachBonus() { return this.vehicle ? Math.max(0, this.vehicle.radius - RADIUS) : 0; }
  enterVehicle(vehicle) {
    this.vehicle = vehicle;
    this.radius = vehicle.radius;
    this.x = vehicle.x; this.y = vehicle.y;
    this.vx = 0; this.vy = 0;
    this.#moving = false;
  }
  exitVehicle() {
    this.vehicle = null;
    this.radius = RADIUS;
    this.vx = 0; this.vy = 0;
  }
  // Alguns segundos sem levar dano (ejetado do tanque destruído).
  protect(seconds) { this.#damageCooldown = Math.max(this.#damageCooldown, seconds); this.reviveFlash = Math.max(this.reviveFlash, 1.6); }
  get reflectProjectiles() { return this.#reflectProjectiles; }
  get knockbackImmune() { return this.#knockbackImmune; }
  restoreVitals(health, shield) {
    this.health = clamp(Number(health) || 0, 0, this.maxHealth);
    this.shield = Math.max(0, Number(shield) || 0);
    this.#emergencyShield = 0;
    this.#emergencyShieldTimer = 0;
  }
  get emergencyShield() { return this.#emergencyShield; }
  get totalShield() { return this.shield + this.#emergencyShield; }

  heal(amount) {
    if (Number.isFinite(amount) && amount > 0 && this.health > 0) this.health = Math.min(this.maxHealth, this.health + amount);
  }

  addShield(amount) {
    if (Number.isFinite(amount) && amount > 0) this.shield += amount;
  }

  addEmergencyShield(amount, duration) {
    if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(duration) || duration <= 0) return;
    this.#emergencyShield += amount;
    this.#emergencyShieldTimer = Math.max(this.#emergencyShieldTimer, duration);
  }

  // Ângulo da mira. Arma e corpo andam juntos: o corpo vira para a mira no
  // mesmo quadro (ver #updateBody).
  setFacingAngle(angle, deltaTime, instant = false) {
    if (!Number.isFinite(angle)) return;
    if (instant) this.#facingAngle = normalizeAngle(angle);
    else {
      const difference = normalizeAngle(angle - this.#facingAngle);
      const response = 1 - Math.exp(-AIM_RESPONSE * Math.max(0, deltaTime));
      this.#facingAngle = normalizeAngle(this.#facingAngle + difference * response);
    }
    this.#aimFresh = 0.25;
    this.#updateBody(this.#moving);
  }

  get bodyAngle() { return this.#bodyAngle; }
  get speed() { return Math.hypot(this.#measuredVx, this.#measuredVy); }
  // Velocidade de movimento base do operador (sem bônus).
  get baseSpeed() { return this.#speed; }
  // Deslocamento da câmera na direção do movimento (até ~64 px).
  get cameraLead() {
    const lead = 0.22;
    const x = this.#measuredVx * lead; const y = this.#measuredVy * lead;
    const length = Math.hypot(x, y);
    return length > 64 ? { x: (x / length) * 64, y: (y / length) * 64 } : { x, y };
  }

  // Avisa uma vez cada golpe que tirou vida ou escudo (tremor da câmera).
  consumeHurt() {
    const hurt = this.#hurtPulse;
    this.#hurtPulse = false;
    return hurt;
  }

  // Mede a velocidade real pelo deslocamento entre quadros (já com colisões e
  // posições vindas da rede). Teleportes não contam como velocidade.
  #trackMotion(deltaTime) {
    if (!(deltaTime > 0)) return;
    if (this.#lastX === null) { this.#lastX = this.x; this.#lastY = this.y; }
    const dx = this.x - this.#lastX; const dy = this.y - this.#lastY;
    this.#lastX = this.x; this.#lastY = this.y;
    if (Math.hypot(dx, dy) > TELEPORT_DISTANCE) return;
    const blend = 1 - Math.exp(-14 * deltaTime);
    this.#measuredVx += (dx / deltaTime - this.#measuredVx) * blend;
    this.#measuredVy += (dy / deltaTime - this.#measuredVy) * blend;
  }

  // Corpo: sempre virado para a mira (a arma nunca aponta para as costas).
  // Só quando não há mira nenhuma (toque sem alvo) ele olha para onde anda.
  #updateBody(moving) {
    let target = this.#facingAngle;
    if (this.#aimFresh <= 0 && moving) {
      const intentSpeed = Math.hypot(this.vx, this.vy);
      if (intentSpeed > 20) target = Math.atan2(this.vy, this.vx);
      else if (Math.hypot(this.#measuredVx, this.#measuredVy) > 30) target = Math.atan2(this.#measuredVy, this.#measuredVx);
      this.#facingAngle = target;
    }
    this.#bodyAngle = target;
    const current = this.#bodyOctant * OCTANT - Math.PI / 2;
    // Só troca de direção quando passa da fronteira com folga.
    if (Math.abs(normalizeAngle(target - current)) > OCTANT / 2 + DIRECTION_HYSTERESIS) {
      this.#bodyOctant = ((Math.round((target + Math.PI / 2) / OCTANT) % 8) + 8) % 8;
    }
    this.#syncSpriteDirection();
  }

  #syncSpriteDirection() {
    if (!this.#animator) return;
    this.#animator.direction = directionFromAngle(this.#bodyOctant * OCTANT - Math.PI / 2);
    // Pixel art não gira: o corpo usa só as 8 direções desenhadas.
    this.#animator.rotation = 0;
  }

  takeDamage(amount) {
    if (this.choosing) return false;
    // Dentro do Bradley quem apanha é a blindagem do tanque.
    if (this.vehicle) return this.health > 0 && Number.isFinite(amount) && this.vehicle.takeHit(amount);
    if (!Number.isFinite(amount) || amount <= 0 || this.health <= 0 || this.#invulnerable) return false;
    const intercepted = this.#damageInterceptor ? clamp(this.#damageInterceptor(amount) || 0, 0, amount) : 0;
    const incoming = Math.max(0, amount - intercepted) * this.damageTakenMultiplier * (this.#guardTimer > 0 ? this.#guardMultiplier : 1);
    if (incoming <= 0) return true;
    if (this.#damageCooldown > 0) return false;

    const shieldCapacity = this.#emergencyShield + this.shield;
    const hadShield = shieldCapacity > 0;
    const incomingToShield = Math.min(incoming, shieldCapacity);
    let shieldDamage = incomingToShield * this.#damageReduction;
    const healthDamage = Math.max(0, incoming - shieldCapacity);

    const emergencyAbsorbed = Math.min(this.#emergencyShield, shieldDamage);
    this.#emergencyShield -= emergencyAbsorbed;
    shieldDamage -= emergencyAbsorbed;
    const shieldAbsorbed = Math.min(this.shield, shieldDamage);
    this.shield -= shieldAbsorbed;
    const totalShieldAbsorbed = emergencyAbsorbed + shieldAbsorbed;
    if (totalShieldAbsorbed > 0) this.#shieldAbsorbCallback?.(this.x, this.y, totalShieldAbsorbed);
    if (healthDamage > 0) this.health = Math.max(0, this.health - healthDamage);
    this.#damageCooldown = DAMAGE_COOLDOWN;
    this.#hurtPulse = true;
    this.onHurt?.(incoming, hadShield && this.#emergencyShield + this.shield <= 0.01);
    // Anjo da Guarda: volta com metade da vida e fica invulnerável por 2 s.
    if (this.health <= 0 && this.extraLives > 0) {
      this.extraLives -= 1;
      this.health = this.maxHealth * 0.5;
      this.#damageCooldown = 2;
      this.reviveFlash = 1.6;
    }
    this.damageFlash = 0.18;
    return true;
  }

  #tickTimers(deltaTime) {
    this.#damageCooldown = Math.max(0, this.#damageCooldown - deltaTime);
    this.#emergencyShieldTimer = Math.max(0, this.#emergencyShieldTimer - deltaTime);
    this.#guardTimer = Math.max(0, this.#guardTimer - deltaTime);
    if (this.#guardTimer === 0) this.#guardMultiplier = 1;
    if (this.#emergencyShieldTimer === 0) this.#emergencyShield = 0;
    this.damageFlash = Math.max(0, this.damageFlash - deltaTime);
    this.reviveFlash = Math.max(0, this.reviveFlash - deltaTime);
  }

  #animate(deltaTime) {
    this.#aimFresh = Math.max(0, this.#aimFresh - deltaTime);
    this.#updateBody(this.#moving);
    if (this.#animator) {
      // Passos no ritmo da velocidade real: sem "patinar" quando lento ou acelerado.
      const vx = Math.abs(this.vx) + Math.abs(this.vy) > 1 ? this.vx : this.#measuredVx;
      const vy = Math.abs(this.vx) + Math.abs(this.vy) > 1 ? this.vy : this.#measuredVy;
      const speed = Math.max(Math.hypot(this.#measuredVx, this.#measuredVy), this.#moving ? Math.hypot(this.vx, this.vy) * 0.6 : 0);
      this.#animator.speed = this.#moving ? clamp(speed / 215, 0.6, 1.8) : 1;
      // Andando para trás (mirando para um lado e indo para o outro): passos ao contrário.
      const length = Math.hypot(vx, vy);
      this.#animator.reverse = this.#moving && length > 1
        && (vx / length) * Math.cos(this.#facingAngle) + (vy / length) * Math.sin(this.#facingAngle) < -0.35;
      this.#animator.request(this.#moving ? "run" : "idle");
    }
    this.#animator?.update(deltaTime);
    this.#updateDust(deltaTime);
  }

  // Poeira nos pés ao correr (só visual; desligada na qualidade baixa).
  #updateDust(deltaTime) {
    for (const puff of this.#dust) puff.age += deltaTime;
    this.#dust = this.#dust.filter((puff) => puff.age < puff.life);
    const speed = Math.hypot(this.#measuredVx, this.#measuredVy);
    if (!this.#moving || speed < 60) { this.#dustTimer = 0; return; }
    this.#dustTimer -= deltaTime;
    if (this.#dustTimer > 0 || this.#dust.length > 10 || settings.get("quality") === "low") return;
    this.#dustTimer = clamp(46 / speed, 0.12, 0.3);
    const side = this.#dust.length % 2 ? 1 : -1;
    const nx = -this.#measuredVy / speed; const ny = this.#measuredVx / speed;
    this.#dust.push({
      x: this.x - (this.#measuredVx / speed) * 6 + nx * side * 5,
      y: this.y + 12 - (this.#measuredVy / speed) * 4 + ny * side * 3,
      age: 0, life: 0.42, drift: side,
    });
  }

  #renderDust(ctx) {
    if (!this.#dust.length) return;
    ctx.save();
    for (const puff of this.#dust) {
      const t = puff.age / puff.life;
      const size = Math.round(2 + t * 4);
      ctx.fillStyle = `rgba(222, 228, 240, ${0.5 * (1 - t)})`;
      const px = Math.round(puff.x + puff.drift * t * 4); const py = Math.round(puff.y - t * 6);
      ctx.fillRect(px - size / 2, py - size / 2, size, size);
      ctx.fillRect(px - size / 2 + 3, py - size / 2 + 1, Math.max(1, size - 2), Math.max(1, size - 2));
    }
    ctx.restore();
  }

  get moving() { return this.#moving; }

  // Multijogador (anfitrião): a posição do aliado chega pela rede; aqui só
  // correm os temporizadores e a animação.
  updateRemote(deltaTime, moving) {
    this.#tickTimers(deltaTime);
    this.#trackMotion(deltaTime);
    this.vx = this.#measuredVx; this.vy = this.#measuredVy;
    this.#moving = moving === true && !this.#movementLocked;
    this.#animate(deltaTime);
  }

  // Multijogador (convidado): anima um operador cujo estado vem do anfitrião.
  animateRemote(deltaTime) {
    this.damageFlash = Math.max(0, this.damageFlash - deltaTime);
    this.reviveFlash = Math.max(0, this.reviveFlash - deltaTime);
    this.#trackMotion(deltaTime);
    this.vx = this.#measuredVx; this.vy = this.#measuredVy;
    this.#animate(deltaTime);
  }

  get netState() {
    const round = (value) => Math.round(value * 10) / 10;
    return {
      x: round(this.x), y: round(this.y), f: Math.round(this.#facingAngle * 100) / 100,
      h: round(this.health), s: round(this.shield), es: round(this.#emergencyShield),
      df: round(this.damageFlash), op: this.operatorId, mv: this.#moving,
      ms: this.#movementModifier, lk: this.#movementLocked,
      mh: this.maxHealth, sp: Math.round(this.speedMultiplier * 100) / 100, rf: round(this.reviveFlash),
      ch: this.choosing ? 1 : 0,
      at: encodeAttributes(this.attributes),
    };
  }

  applyNetState(state, { position = true, motion = position } = {}) {
    if (!state) return;
    if (position && Number.isFinite(state.x) && Number.isFinite(state.y)) { this.x = state.x; this.y = state.y; }
    if (Number.isFinite(state.f)) {
      this.#facingAngle = state.f;
      this.#aimFresh = 0.25;
      this.#updateBody(this.#moving);
    }
    if (Number.isFinite(state.mh) && state.mh > 0) this.maxHealth = state.mh;
    if (Number.isFinite(state.sp) && state.sp > 0) this.speedMultiplier = state.sp;
    if (Array.isArray(state.at)) this.attributes = decodeAttributes(state.at);
    this.reviveFlash = Math.max(this.reviveFlash, Number(state.rf) || 0);
    this.health = clamp(Number(state.h) || 0, 0, this.maxHealth);
    this.shield = Math.max(0, Number(state.s) || 0);
    this.#emergencyShield = Math.max(0, Number(state.es) || 0);
    // O anfitrião controla quando o escudo temporário acaba; aqui ele só segue o estado.
    this.#emergencyShieldTimer = this.#emergencyShield > 0 ? 1 : 0;
    this.damageFlash = Math.max(this.damageFlash, Number(state.df) || 0);
    this.#movementModifier = Number.isFinite(state.ms) ? state.ms : 1;
    this.#movementLocked = state.lk === true;
    if (motion) this.#moving = state.mv === true;
    this.choosing = state.ch === 1;
  }

  update(input, deltaTime, world) {
    this.#tickTimers(deltaTime);
    this.#trackMotion(deltaTime);

    let dx = Number(input.isPressed("KeyD") || input.isPressed("ArrowRight"))
      - Number(input.isPressed("KeyA") || input.isPressed("ArrowLeft"));
    let dy = Number(input.isPressed("KeyS") || input.isPressed("ArrowDown"))
      - Number(input.isPressed("KeyW") || input.isPressed("ArrowUp"));
    if (this.#movementLocked) { dx = 0; dy = 0; this.vx = 0; this.vy = 0; }

    const maxSpeed = this.#speed * this.#movementModifier * this.speedMultiplier;
    const length = Math.hypot(dx, dy);
    const targetVx = length > 0 ? (dx / length) * maxSpeed : 0;
    const targetVy = length > 0 ? (dy / length) * maxSpeed : 0;
    // Aproxima a velocidade da desejada em passo constante (acelera/freia rápido).
    // Virar para o lado oposto usa o freio, então a troca de direção é imediata.
    const turningBack = length > 0 && this.vx * targetVx + this.vy * targetVy < 0;
    const time = length > 0 && !turningBack ? ACCELERATION_TIME : BRAKING_TIME;
    const step = (Math.max(maxSpeed, 1) / time) * deltaTime;
    const ex = targetVx - this.vx; const ey = targetVy - this.vy;
    const error = Math.hypot(ex, ey);
    if (error <= step) { this.vx = targetVx; this.vy = targetVy; }
    else { this.vx += (ex / error) * step; this.vy += (ey / error) * step; }

    if (Math.abs(this.vx) > 0.01 || Math.abs(this.vy) > 0.01) {
      this.x = Math.max(RADIUS, Math.min(world.width - RADIUS, this.x + this.vx * deltaTime));
      this.y = Math.max(RADIUS, Math.min(world.height - RADIUS, this.y + this.vy * deltaTime));
    }
    this.#moving = length > 0 || Math.hypot(this.vx, this.vy) > maxSpeed * 0.35;
    this.#animate(deltaTime);
  }

  #renderBody(ctx) {
    ctx.save();
    if (this.#spriteAssets && this.#animator) {
      // Golpe recebido: clarão branco curto e depois pisca, em vez de ficar translúcido.
      const flash = this.damageFlash > 0.1;
      if (this.damageFlash > 0 && !flash && Math.floor(this.damageFlash * 40) % 2) ctx.globalAlpha = 0.6;
      const image = tintedSheet(this.#spriteAssets.image, this.operatorId, flash);
      const assets = image === this.#spriteAssets.image ? this.#spriteAssets : { atlas: this.#spriteAssets.atlas, image };
      drawSoldierFrame(ctx, assets, this.#animator, this.x, this.y, SPRITE_SCALE);
    } else {
      ctx.save();
      ctx.translate(Math.round(this.x), Math.round(this.y));
      ctx.fillStyle = "rgba(0, 0, 0, 0.42)";
      ctx.fillRect(-10, 11, 20, 7);
      ctx.shadowColor = "rgba(72, 218, 255, 0.65)";
      ctx.shadowBlur = 18;
      ctx.fillStyle = "#42bfd8";
      ctx.beginPath();
      ctx.moveTo(0, -18);
      ctx.lineTo(11, 7);
      ctx.lineTo(6, 13);
      ctx.lineTo(-6, 13);
      ctx.lineTo(-11, 7);
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#d9fbff";
      ctx.fillRect(-3, -7, 6, 10);
      ctx.restore();
    }

    ctx.restore();
  }

  #renderWeapon(ctx, weaponVisualState) {
    ctx.save();
    ctx.translate(Math.round(this.x), Math.round(this.y));
    ctx.rotate(this.#facingAngle);
    const chargedRed = weaponVisualState?.ultimateRed === true;
    const chargedGreen = weaponVisualState?.ultimateGreen === true;
    const chargedWeapon = chargedRed || chargedGreen;
    const weaponGlow = chargedGreen ? "rgba(57, 255, 136, 0.95)" : "rgba(255, 35, 75, 0.95)";
    const weaponBody = chargedGreen ? "#145b35" : "#5a1729";
    const weaponCore = chargedGreen ? "#39ff88" : "#ff294f";
    const weaponTip = chargedGreen ? "#d7ffe7" : "#ffd5dc";
    // Armas novas (escolha depois de um chefe): cada uma com o seu desenho.
    if (hasWeaponSprite(weaponVisualState?.weaponId)) {
      drawWeaponSprite(ctx, weaponVisualState.weaponId, {
        ...weaponVisualState, glow: chargedWeapon ? weaponGlow : null, flip: Math.cos(this.#facingAngle) < 0,
      });
      ctx.restore();
      return;
    }
    ctx.shadowColor = chargedWeapon ? weaponGlow : "rgba(68, 220, 255, 0.7)";
    ctx.shadowBlur = chargedWeapon ? 22 : 8;
    ctx.fillStyle = chargedWeapon ? weaponBody : "#263f55";
    ctx.fillRect(1, -5, 22, 10);
    ctx.fillStyle = chargedWeapon ? weaponCore : "#8deeff";
    ctx.fillRect(10, -3, 15, 6);
    ctx.fillStyle = chargedWeapon ? weaponTip : "#d7faff";
    ctx.fillRect(22, -2, 7, 4);
    if (chargedWeapon) {
      ctx.fillStyle = chargedGreen ? "rgba(57, 255, 136, 0.8)" : "rgba(255, 55, 86, 0.8)";
      ctx.fillRect(5, -7, 14, 2);
    }
    ctx.fillStyle = "#172b3e";
    ctx.fillRect(5, 4, 7, 5);
    ctx.restore();

  }

  render(ctx, weaponVisualState = null) {
    if (this.vehicle) return;
    this.#renderDust(ctx);
    this.#renderBody(ctx);
    // A arma fica sempre por cima do corpo, para a direção da mira ser visível.
    this.#renderWeapon(ctx, weaponVisualState);

    if (this.totalShield > 0) {
      ctx.save();
      ctx.strokeStyle = this.#emergencyShield > 0 ? "rgba(255, 211, 112, 0.9)" : "rgba(93, 221, 255, 0.75)";
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = 12;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(this.x, this.y, 28, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (this.reviveFlash > 0) {
      // Anjo da Guarda: anéis dourados subindo ao voltar.
      const t = 1 - this.reviveFlash / 1.6;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < 3; i += 1) {
        const p = (t + i / 3) % 1;
        ctx.strokeStyle = `rgba(255, 214, 120, ${0.8 * (1 - p)})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.ellipse(this.x, this.y + 10 - p * 60, 26 - p * 8, 9 - p * 3, 0, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    }
    const healthRatio = Math.max(0, Math.min(1, this.health / this.maxHealth));
    const healthBarWidth = 42;
    const healthBarY = this.y + 31;
    ctx.save();
    ctx.fillStyle = "rgba(3, 8, 16, 0.88)";
    ctx.fillRect(this.x - healthBarWidth / 2, healthBarY, healthBarWidth, 5);
    ctx.fillStyle = healthRatio > 0.35 ? "#65e4c1" : "#f16e79";
    ctx.fillRect(this.x - healthBarWidth / 2, healthBarY, healthBarWidth * healthRatio, 5);
    ctx.strokeStyle = "rgba(190, 230, 245, 0.55)";
    ctx.lineWidth = 0.7;
    ctx.strokeRect(this.x - healthBarWidth / 2, healthBarY, healthBarWidth, 5);
    ctx.font = "600 9px Rajdhani, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#e8f4ff";
    ctx.shadowColor = "#050b16";
    ctx.shadowBlur = 4;
    ctx.fillText(`${Math.ceil(this.health)} / ${Math.round(this.maxHealth)}`, this.x, healthBarY + 15);
    ctx.restore();
  }
}

export { MAX_HEALTH };