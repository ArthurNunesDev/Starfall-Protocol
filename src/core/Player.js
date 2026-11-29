import { directionAngle, directionFromAngle, drawSoldierFrame, SpriteAnimator } from "./SoldierSprite.js";

const SPEED = 250;
const RADIUS = 15;
const SPRITE_SCALE = 1.5;
const MAX_HEALTH = 10;
const DAMAGE_COOLDOWN = 0.55;
const TURN_RESPONSE = 16;
const SIXTEEN_WAY_STEP = Math.PI / 8;

function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }

function normalizeAngle(angle) {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

export class Player {
  x;
  y;
  #spriteAssets = null;
  #animator = null;
  #damageCooldown = 0;
  #speed = SPEED;
  #movementModifier = 1;
  #movementLocked = false;
  #damageReduction = 1;
  #reflectProjectiles = false;
  #knockbackImmune = false;
  #invulnerable = false;
  #damageInterceptor = null;
  #shieldAbsorbCallback = null;
  operatorId = "operator-01";
  #facingAngle = Math.PI / 2;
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
  }
  setMovementModifier(value) { this.#movementModifier = Number.isFinite(value) ? Math.max(0, value) : 1; }
  setMovementLocked(value) { this.#movementLocked = value === true; }
  setDamageReduction(value) { this.#damageReduction = Number.isFinite(value) ? clamp(value, 0, 1) : 1; }
  setReflectProjectiles(value) { this.#reflectProjectiles = value === true; }
  setKnockbackImmune(value) { this.#knockbackImmune = value === true; }
  setInvulnerable(value) { this.#invulnerable = value === true; }
  setDamageInterceptor(callback) { this.#damageInterceptor = typeof callback === "function" ? callback : null; }
  setShieldAbsorbCallback(callback) { this.#shieldAbsorbCallback = typeof callback === "function" ? callback : null; }
  get movementLocked() { return this.#movementLocked; }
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

  setFacingAngle(angle, deltaTime) {
    if (!Number.isFinite(angle)) return;
    const targetAngle = Math.round(angle / SIXTEEN_WAY_STEP) * SIXTEEN_WAY_STEP;
    const difference = normalizeAngle(targetAngle - this.#facingAngle);
    const response = 1 - Math.exp(-TURN_RESPONSE * Math.max(0, deltaTime));
    this.#facingAngle = normalizeAngle(this.#facingAngle + difference * response);
    this.#syncSpriteDirection();
  }

  #syncSpriteDirection() {
    if (!this.#animator) return;
    this.#animator.direction = directionFromAngle(this.#facingAngle);
    this.#animator.rotation = normalizeAngle(this.#facingAngle - directionAngle(this.#animator.direction));
  }

  takeDamage(amount) {
    if (!Number.isFinite(amount) || amount <= 0 || this.health <= 0 || this.#invulnerable) return false;
    const intercepted = this.#damageInterceptor ? clamp(this.#damageInterceptor(amount) || 0, 0, amount) : 0;
    const incoming = Math.max(0, amount - intercepted) * this.damageTakenMultiplier;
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
    if (this.#emergencyShieldTimer === 0) this.#emergencyShield = 0;
    this.damageFlash = Math.max(0, this.damageFlash - deltaTime);
    this.reviveFlash = Math.max(0, this.reviveFlash - deltaTime);
  }

  #animate(deltaTime) {
    if (this.#animator) {
      this.#animator.speed = this.#moving ? 1.15 : this.#animator.speed;
      this.#animator.request(this.#moving ? "run" : "idle");
    }
    this.#animator?.update(deltaTime);
  }

  get moving() { return this.#moving; }

  // Multijogador (anfitrião): a posição do aliado chega pela rede; aqui só
  // correm os temporizadores e a animação.
  updateRemote(deltaTime, moving) {
    this.#tickTimers(deltaTime);
    this.#moving = moving === true && !this.#movementLocked;
    this.#animate(deltaTime);
  }

  // Multijogador (convidado): anima um operador cujo estado vem do anfitrião.
  animateRemote(deltaTime) {
    this.damageFlash = Math.max(0, this.damageFlash - deltaTime);
    this.reviveFlash = Math.max(0, this.reviveFlash - deltaTime);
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
    };
  }

  applyNetState(state, { position = true, motion = position } = {}) {
    if (!state) return;
    if (position && Number.isFinite(state.x) && Number.isFinite(state.y)) { this.x = state.x; this.y = state.y; }
    if (Number.isFinite(state.f)) {
      this.#facingAngle = state.f;
      this.#syncSpriteDirection();
    }
    if (Number.isFinite(state.mh) && state.mh > 0) this.maxHealth = state.mh;
    if (Number.isFinite(state.sp) && state.sp > 0) this.speedMultiplier = state.sp;
    this.reviveFlash = Math.max(this.reviveFlash, Number(state.rf) || 0);
    this.health = clamp(Number(state.h) || 0, 0, this.maxHealth);
    this.shield = Math.max(0, Number(state.s) || 0);
    this.#emergencyShield = Math.max(0, Number(state.es) || 0);
    this.damageFlash = Math.max(this.damageFlash, Number(state.df) || 0);
    this.#movementModifier = Number.isFinite(state.ms) ? state.ms : 1;
    this.#movementLocked = state.lk === true;
    if (motion) this.#moving = state.mv === true;
  }

  update(input, deltaTime, world) {
    this.#tickTimers(deltaTime);

    let dx = Number(input.isPressed("KeyD") || input.isPressed("ArrowRight"))
      - Number(input.isPressed("KeyA") || input.isPressed("ArrowLeft"));
    let dy = Number(input.isPressed("KeyS") || input.isPressed("ArrowDown"))
      - Number(input.isPressed("KeyW") || input.isPressed("ArrowUp"));

    if (this.#movementLocked) { dx = 0; dy = 0; }
    if (dx !== 0 || dy !== 0) {
      const length = Math.hypot(dx, dy);
      dx /= length;
      dy /= length;
      const speed = this.#speed * this.#movementModifier * this.speedMultiplier;
      this.x = Math.max(RADIUS, Math.min(world.width - RADIUS, this.x + dx * speed * deltaTime));
      this.y = Math.max(RADIUS, Math.min(world.height - RADIUS, this.y + dy * speed * deltaTime));
      this.#moving = true;
    } else {
      this.#moving = false;
    }
    this.#animate(deltaTime);
  }

  render(ctx, weaponVisualState = null) {
    ctx.save();
    if (this.damageFlash > 0) ctx.globalAlpha = 0.55;
    if (this.#spriteAssets && this.#animator) {
      ctx.filter = this.operatorId === "operator-02" ? "sepia(.65) saturate(1.5) hue-rotate(350deg)"
        : this.operatorId === "operator-03" ? "hue-rotate(55deg) saturate(1.2)"
          : this.operatorId === "operator-04" ? "hue-rotate(125deg) saturate(1.25)" : "none";
      drawSoldierFrame(ctx, this.#spriteAssets, this.#animator, this.x, this.y, SPRITE_SCALE);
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

    ctx.translate(Math.round(this.x), Math.round(this.y));
    ctx.rotate(this.#facingAngle);
    const chargedRed = weaponVisualState?.ultimateRed === true;
    const chargedGreen = weaponVisualState?.ultimateGreen === true;
    const chargedWeapon = chargedRed || chargedGreen;
    const weaponGlow = chargedGreen ? "rgba(57, 255, 136, 0.95)" : "rgba(255, 35, 75, 0.95)";
    const weaponBody = chargedGreen ? "#145b35" : "#5a1729";
    const weaponCore = chargedGreen ? "#39ff88" : "#ff294f";
    const weaponTip = chargedGreen ? "#d7ffe7" : "#ffd5dc";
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