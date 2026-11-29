import { glow, ring, additive, rgba, TAU } from "./fx.js";

// Companheiros: aprimoramentos que dão um pet que luta ao lado do operador.
// Cada tipo tem um comportamento próprio; escolher o mesmo pet de novo sobe o
// nível dele (até 3, ou 4 com Alfa da Matilha), e no nível 3 ele ganha um extra.

export const PET_TYPES = Object.freeze({
  drone: { name: "Drone Sentinela", flying: true, rgb: "88,234,255" },
  hound: { name: "Faro, o cão robô", flying: false, rgb: "255,170,70" },
  medic: { name: "Drone Médico", flying: true, rgb: "125,255,176" },
  frost: { name: "Espírito Gélido", flying: true, rgb: "150,215,255" },
  dragon: { name: "Dragãozinho de Plasma", flying: true, rgb: "255,120,200" },
  golem: { name: "Golias", flying: false, rgb: "255,207,90" },
  swarm: { name: "Enxame de Nanobots", flying: true, rgb: "205,160,255" },
});
export const PET_KINDS = Object.freeze(Object.keys(PET_TYPES));

const nearest = (from, list, range) => {
  let best = null; let bestDistance = range;
  for (const enemy of list) {
    const d = Math.hypot(enemy.x - from.x, enemy.y - from.y);
    if (d < bestDistance) { best = enemy; bestDistance = d; }
  }
  return best;
};

export class Pet {
  constructor(type, slot = 0) {
    this.type = type;
    this.slot = slot;
    this.rank = 1;
    this.x = 0;
    this.y = 0;
    this.face = 1;
    this.moving = false;
    this.flash = 0;
    this.timer = 0.6 + slot * 0.3;
    this.timerB = 3 + slot;
    this.phase = slot * 1.7;
    this.placed = false;
  }

  get info() { return PET_TYPES[this.type]; }

  // Ponto de descanso ao redor do operador (cada pet num lugar).
  #home(player) {
    const angle = Math.PI * 0.75 + this.slot * 1.15;
    const flying = this.info.flying;
    return { x: player.x + Math.cos(angle) * 56, y: player.y + Math.sin(angle) * 34 - (flying ? 26 : 0) };
  }

  #moveTo(target, speed, deltaTime) {
    const dx = target.x - this.x; const dy = target.y - this.y;
    const d = Math.hypot(dx, dy);
    this.moving = d > 6;
    if (d < 1) return d;
    const step = Math.min(d, speed * deltaTime);
    this.x += (dx / d) * step; this.y += (dy / d) * step;
    if (Math.abs(dx) > 2) this.face = dx > 0 ? 1 : -1;
    return d;
  }

  // ctx: { player, targets, visible(enemy, range), hurt(enemy, amount), effect(...), heal(amount), shield(amount), power, rate, wave }
  update(deltaTime, ctx) {
    const { player } = ctx;
    if (!this.placed) { const home = this.#home(player); this.x = home.x; this.y = home.y; this.placed = true; }
    // Ficou longe demais (teleporte, reviver): volta na hora.
    if (Math.hypot(player.x - this.x, player.y - this.y) > 700) { const home = this.#home(player); this.x = home.x; this.y = home.y; }
    this.phase += deltaTime * 3;
    this.flash = Math.max(0, this.flash - deltaTime);
    this.timer -= deltaTime * ctx.rate;
    this.timerB -= deltaTime;
    const rankPower = [1, 1.45, 1.95, 2.5][this.rank - 1] ?? 1;
    const damage = (amount) => amount * rankPower * ctx.power * (1 + 0.08 * (ctx.wave - 1));
    const alive = player.health > 0;
    switch (this.type) {
      case "drone": {
        this.#moveTo(this.#home(player), 380, deltaTime);
        if (alive && this.timer <= 0) {
          const shots = this.rank >= 3 ? 2 : 1;
          const targets = ctx.targets.filter((enemy) => ctx.visible(this, enemy, 330))
            .sort((a, b) => Math.hypot(a.x - this.x, a.y - this.y) - Math.hypot(b.x - this.x, b.y - this.y)).slice(0, shots);
          this.timer = targets.length ? 1.1 : 0.25;
          for (const enemy of targets) {
            ctx.hurt(enemy, damage(2));
            ctx.effect("laser", this.x, this.y, enemy.x, enemy.y, 0, 0.18, this.info.rgb);
            this.face = enemy.x > this.x ? 1 : -1;
            this.flash = 0.15;
          }
        }
        break;
      }
      case "hound": {
        const prey = alive ? nearest(player, ctx.targets.filter((enemy) => ctx.visible(player, enemy, 420)), 420) : null;
        if (prey) {
          const d = this.#moveTo({ x: prey.x - Math.sign(prey.x - this.x || 1) * (prey.radius + 10), y: prey.y + 4 }, 360, deltaTime);
          if (d < prey.radius + 26 && this.timer <= 0) {
            this.timer = 0.85;
            ctx.hurt(prey, damage(4));
            if (this.rank >= 3) prey.applyStun(0.4);
            ctx.effect("bite", prey.x, prey.y, 0, 0, 22, 0.22, this.info.rgb);
            this.flash = 0.2;
          }
        } else this.#moveTo(this.#home(player), 330, deltaTime);
        break;
      }
      case "medic": {
        this.#moveTo(this.#home(player), 360, deltaTime);
        if (alive && this.timer <= 0) {
          this.timer = [7, 5.5, 4, 3.2][this.rank - 1];
          // Cura 5% da vida máxima (a vida cresce a cada nível).
          ctx.heal(Math.max(1, (player.maxHealth ?? 10) * 0.05));
          ctx.effect("heal", player.x, player.y, this.x, this.y, 30, 0.6, this.info.rgb);
          this.flash = 0.3;
        }
        if (alive && this.rank >= 2 && this.timerB <= 0) {
          this.timerB = 10;
          ctx.shield(4 * (this.rank - 1));
        }
        break;
      }
      case "frost": {
        this.#moveTo(this.#home(player), 360, deltaTime);
        if (!alive) break;
        const radius = 110 + 15 * this.rank;
        for (const enemy of ctx.targets) {
          if (Math.hypot(enemy.x - player.x, enemy.y - player.y) <= radius) ctx.chill(enemy, 0.2 + 0.08 * this.rank, 0.5);
        }
        if (this.timer <= 0) {
          const target = nearest(this, ctx.targets.filter((enemy) => ctx.visible(this, enemy, 280)), 280);
          this.timer = target ? 1.5 : 0.3;
          if (target) {
            ctx.hurt(target, damage(2.5));
            ctx.chill(target, 0.35 + 0.05 * this.rank, 2);
            ctx.effect("shard", this.x, this.y, target.x, target.y, 0, 0.25, this.info.rgb);
            this.flash = 0.15;
          }
        }
        break;
      }
      case "dragon": {
        const target = alive ? nearest(player, ctx.targets.filter((enemy) => ctx.visible(player, enemy, 260)), 260) : null;
        if (target) {
          const angle = Math.atan2(player.y - target.y, player.x - target.x);
          this.#moveTo({ x: target.x + Math.cos(angle) * 90, y: target.y + Math.sin(angle) * 70 - 20 }, 300, deltaTime);
          this.face = target.x > this.x ? 1 : -1;
          if (this.timer <= 0 && Math.hypot(target.x - this.x, target.y - this.y) < 170) {
            this.timer = 2.1;
            const aim = Math.atan2(target.y - this.y, target.x - this.x);
            for (const enemy of ctx.targets) {
              const dx = enemy.x - this.x; const dy = enemy.y - this.y; const d = Math.hypot(dx, dy);
              if (d > 160 + enemy.radius) continue;
              const delta = Math.atan2(Math.sin(Math.atan2(dy, dx) - aim), Math.cos(Math.atan2(dy, dx) - aim));
              if (Math.abs(delta) > 0.55) continue;
              ctx.hurt(enemy, damage(3), true);
              ctx.burn(enemy, 1.5 * rankPower * ctx.power, 3);
            }
            ctx.effect("breath", this.x, this.y, Math.cos(aim), Math.sin(aim), 160, 0.45, this.info.rgb);
            this.flash = 0.4;
          }
        } else this.#moveTo(this.#home(player), 340, deltaTime);
        break;
      }
      case "golem": {
        const target = alive ? nearest(player, ctx.targets, 220) : null;
        this.#moveTo(target ? { x: target.x - (target.x > player.x ? 30 : -30), y: target.y } : this.#home(player), 170, deltaTime);
        // Provoca: os inimigos perto passam a atacar o Golias.
        if (alive && this.timerB <= 0) {
          const close = ctx.targets.filter((enemy) => enemy.type !== "boss" && Math.hypot(enemy.x - this.x, enemy.y - this.y) <= 170 + 20 * this.rank);
          if (close.length) {
            this.timerB = 6;
            for (const enemy of close) enemy.setTaunt(this, 2 + 0.4 * this.rank);
            ctx.effect("taunt", this.x, this.y, 0, 0, 170 + 20 * this.rank, 0.6, this.info.rgb);
          } else this.timerB = 0.5;
        }
        if (alive && this.timer <= 0) {
          const close = ctx.targets.filter((enemy) => Math.hypot(enemy.x - this.x, enemy.y - this.y) <= 80 + enemy.radius);
          this.timer = close.length ? 2.4 : 0.3;
          for (const enemy of close) ctx.hurt(enemy, damage(5));
          if (close.length) { ctx.effect("slam", this.x, this.y + 8, 0, 0, 80, 0.4, this.info.rgb); this.flash = 0.25; }
        }
        break;
      }
      case "swarm": {
        const target = alive ? nearest(player, ctx.targets.filter((enemy) => ctx.visible(player, enemy, 320)), 320) : null;
        this.#moveTo(target ? { x: target.x, y: target.y - 6 } : this.#home(player), 420, deltaTime);
        if (target && this.timer <= 0 && Math.hypot(target.x - this.x, target.y - this.y) < target.radius + 20) {
          this.timer = 0.45;
          ctx.hurt(target, damage(0.6 * (3 + this.rank)));
          this.flash = 0.1;
        }
        break;
      }
      default: break;
    }
  }

  render(context, time) {
    const info = this.info;
    const scale = this.rank >= 3 ? 1.2 : 1;
    const bob = info.flying ? Math.sin(this.phase) * 3 : 0;
    const x = this.x; const y = this.y + bob;
    const g = context;
    g.save();
    // Sombra no chão.
    g.fillStyle = "rgba(2, 6, 12, .35)";
    g.beginPath(); g.ellipse(x, this.y + (info.flying ? 30 : 10), 10 * scale, 3.5 * scale, 0, 0, TAU); g.fill();
    if (this.rank >= 3) additive(g, () => glow(g, x, y, 26, info.rgb, 0.35));
    g.translate(x, y);
    g.scale(this.face * scale, scale);
    const lit = this.flash > 0 ? 1 : 0;
    switch (this.type) {
      case "drone": {
        g.fillStyle = "#2b3a48"; g.beginPath(); g.ellipse(0, 0, 10, 6, 0, 0, TAU); g.fill();
        g.fillStyle = "#58697a"; g.beginPath(); g.ellipse(-1, -2, 8, 3.5, 0, 0, TAU); g.fill();
        g.strokeStyle = "rgba(170, 210, 230, .6)"; g.lineWidth = 1.2;
        const spin = time * 30;
        for (const side of [-1, 1]) { g.beginPath(); g.moveTo(side * 9 - Math.cos(spin) * 6, -6); g.lineTo(side * 9 + Math.cos(spin) * 6, -6); g.stroke(); }
        g.fillStyle = lit ? "#ffffff" : rgba(info.rgb, 1); g.fillRect(3, -1, 4, 3);
        break;
      }
      case "hound": {
        const step = this.moving ? Math.sin(time * 18) * 3 : 0;
        g.strokeStyle = "#3a3f48"; g.lineWidth = 3; g.lineCap = "round";
        for (const [lx, s] of [[-7, 1], [-3, -1], [5, 1], [9, -1]]) { g.beginPath(); g.moveTo(lx, 2); g.lineTo(lx + step * s, 10); g.stroke(); }
        g.fillStyle = "#5c6370"; g.beginPath(); g.ellipse(0, -1, 11, 6, 0, 0, TAU); g.fill();
        g.fillStyle = "#7d8592"; g.beginPath(); g.ellipse(-2, -3, 8, 3, 0, 0, TAU); g.fill();
        g.fillStyle = "#5c6370"; g.beginPath(); g.ellipse(11, -6, 6, 5, 0, 0, TAU); g.fill();
        g.fillStyle = "#3a3f48"; g.fillRect(14, -5, 5, 3);
        g.fillStyle = lit ? "#ffffff" : rgba(info.rgb, 1); g.fillRect(11, -8, 5, 2);
        g.strokeStyle = "#7d8592"; g.lineWidth = 2; g.beginPath(); g.moveTo(-10, -3); g.lineTo(-16, -9); g.stroke();
        break;
      }
      case "medic": {
        g.fillStyle = "#d9e4ea"; g.beginPath(); g.arc(0, 0, 8, 0, TAU); g.fill();
        g.fillStyle = "#9fb0ba"; g.beginPath(); g.arc(2, 2, 6, 0, Math.PI); g.fill();
        g.fillStyle = lit ? "#ffffff" : rgba(info.rgb, 1); g.fillRect(-1.5, -5, 3, 10); g.fillRect(-5, -1.5, 10, 3);
        g.strokeStyle = rgba(info.rgb, 0.7); g.lineWidth = 1.5; g.beginPath(); g.ellipse(0, -11, 6, 2, 0, 0, TAU); g.stroke();
        break;
      }
      case "frost": {
        additive(g, () => glow(g, 0, 0, 16, info.rgb, 0.45));
        g.fillStyle = "#a6e2f6"; g.beginPath(); g.moveTo(0, -12); g.lineTo(7, 0); g.lineTo(0, 12); g.lineTo(-7, 0); g.closePath(); g.fill();
        g.fillStyle = "#e4fbff"; g.beginPath(); g.moveTo(0, -12); g.lineTo(-7, 0); g.lineTo(0, 2); g.closePath(); g.fill();
        g.fillStyle = "#1a3850"; g.fillRect(-3, -2, 2, 2); g.fillRect(2, -2, 2, 2);
        for (let i = 0; i < 3; i += 1) {
          const a = time * 2 + i * 2.1;
          g.fillStyle = "rgba(228, 251, 255, .8)"; g.fillRect(Math.cos(a) * 13, Math.sin(a) * 7, 2, 2);
        }
        break;
      }
      case "dragon": {
        const flap = Math.sin(time * 14) * 0.6;
        g.fillStyle = "#7b2f6e";
        for (const side of [-1, 1]) {
          g.save(); g.scale(1, side === -1 ? 1 : 1); g.rotate(side * 0.2 + flap * side * 0.3);
          g.beginPath(); g.moveTo(-2, -2); g.lineTo(-10, -14 + flap * 6 * side); g.lineTo(4, -6); g.closePath(); g.fill();
          g.restore();
        }
        g.fillStyle = "#c2479f"; g.beginPath(); g.ellipse(0, 0, 9, 5, 0, 0, TAU); g.fill();
        g.fillStyle = "#e985cf"; g.beginPath(); g.ellipse(9, -4, 5, 4, 0, 0, TAU); g.fill();
        g.strokeStyle = "#c2479f"; g.lineWidth = 2.5; g.lineCap = "round"; g.beginPath(); g.moveTo(-8, 1); g.quadraticCurveTo(-15, 4, -17, -2); g.stroke();
        g.fillStyle = lit ? "#ffffff" : "#ffe08a"; g.fillRect(10, -6, 2, 2);
        if (lit) additive(g, () => glow(g, 15, -3, 10, "255,150,80", 0.8));
        break;
      }
      case "golem": {
        const step = this.moving ? Math.sin(time * 10) * 2 : 0;
        g.fillStyle = "#3a3f48"; g.fillRect(-9, 6 + step, 6, 9); g.fillRect(3, 6 - step, 6, 9);
        g.fillStyle = "#6b7280"; g.fillRect(-12, -14, 24, 20);
        g.fillStyle = "#8d94a2"; g.fillRect(-12, -14, 24, 4);
        g.fillStyle = "#f2c94c"; for (let i = -12; i < 12; i += 6) g.fillRect(i, 2, 3, 3);
        g.fillStyle = "#2a2d34"; g.fillRect(-6, -9, 14, 6);
        g.fillStyle = lit ? "#ffffff" : rgba(info.rgb, 1); g.fillRect(2, -8, 5, 3);
        g.fillStyle = "#565d68"; g.fillRect(-17, -10, 5, 14); g.fillRect(12, -10, 5, 14);
        break;
      }
      case "swarm": {
        g.scale(this.face, 1);
        for (let i = 0; i < 6; i += 1) {
          const a = time * (4 + i * 0.3) + i * 1.05;
          const r = 14 + Math.sin(time * 3 + i) * 4;
          const bx = Math.cos(a) * r; const by = Math.sin(a) * r * 0.6;
          g.fillStyle = rgba(info.rgb, 0.4); g.fillRect(bx - Math.cos(a + 0.4) * 4, by - Math.sin(a + 0.4) * 2, 2, 2);
          g.fillStyle = i % 2 ? "#ece0ff" : rgba(info.rgb, 1); g.fillRect(bx - 1.5, by - 1.5, 3, 3);
        }
        break;
      }
      default: break;
    }
    g.restore();
    if (this.rank > 1) {
      g.save();
      g.font = "700 8px Rajdhani, sans-serif"; g.textAlign = "center";
      g.fillStyle = rgba(info.rgb, 0.95); g.shadowColor = "#050b16"; g.shadowBlur = 3;
      g.fillText("★".repeat(Math.min(4, this.rank)), x, y - 16 * scale);
      g.restore();
    }
  }

  get netState() { return [PET_KINDS.indexOf(this.type), this.slot, Math.round(this.x), Math.round(this.y), this.face, this.rank, this.moving ? 1 : 0, Math.round(this.flash * 100) / 100]; }

  static fromNet(data) {
    const pet = new Pet(PET_KINDS[data[0]] ?? "drone", data[1] ?? 0);
    pet.applyNet(data, true);
    return pet;
  }

  applyNet(data, snap = false) {
    const x = Number(data[2]) || 0; const y = Number(data[3]) || 0;
    if (snap || Math.hypot(x - this.x, y - this.y) > 200) { this.x = x; this.y = y; }
    this.target = { x, y };
    this.face = data[4] === -1 ? -1 : 1;
    this.rank = Number(data[5]) || 1;
    this.moving = data[6] === 1;
    this.flash = Math.max(this.flash, Number(data[7]) || 0);
    this.placed = true;
  }

  // Convidado: desliza até a posição recebida.
  advanceNet(deltaTime) {
    this.phase += deltaTime * 3;
    this.flash = Math.max(0, this.flash - deltaTime);
    if (!this.target) return;
    const response = 1 - Math.exp(-14 * deltaTime);
    this.x += (this.target.x - this.x) * response;
    this.y += (this.target.y - this.y) * response;
  }
}

// Efeitos visuais dos pets (desenhados pelo conjunto de aprimoramentos).
export function renderPetEffect(g, effect, t) {
  const rgb = effect.rgb ?? "255,255,255";
  if (effect.kind === "laser") {
    additive(g, () => {
      g.strokeStyle = rgba(rgb, 0.9 * (1 - t)); g.lineWidth = 2.5; g.lineCap = "round";
      g.beginPath(); g.moveTo(effect.x, effect.y); g.lineTo(effect.x2, effect.y2); g.stroke();
      g.strokeStyle = rgba("255,255,255", 0.9 * (1 - t)); g.lineWidth = 1; g.stroke();
      glow(g, effect.x2, effect.y2, 14, rgb, 0.8 * (1 - t));
    });
  } else if (effect.kind === "shard") {
    const px = effect.x + (effect.x2 - effect.x) * Math.min(1, t * 2.2);
    const py = effect.y + (effect.y2 - effect.y) * Math.min(1, t * 2.2);
    additive(g, () => { glow(g, px, py, 12, rgb, 0.9 * (1 - t)); if (t > 0.45) ring(g, effect.x2, effect.y2, 16 * t, 2, rgb, 1 - t); });
  } else if (effect.kind === "bite" || effect.kind === "slam") {
    additive(g, () => ring(g, effect.x, effect.y, effect.radius * (0.4 + 0.6 * t), effect.kind === "slam" ? 4 : 2.5, rgb, 1 - t));
  } else if (effect.kind === "taunt") {
    g.save();
    g.strokeStyle = rgba(rgb, 0.7 * (1 - t)); g.lineWidth = 3; g.setLineDash([8, 6]);
    g.beginPath(); g.ellipse(effect.x, effect.y, effect.radius * (0.5 + 0.5 * t), effect.radius * 0.55 * (0.5 + 0.5 * t), 0, 0, TAU); g.stroke();
    g.restore();
  } else if (effect.kind === "heal") {
    additive(g, () => {
      ring(g, effect.x, effect.y, effect.radius * (0.6 + 0.6 * t), 2.5, rgb, 1 - t);
      g.fillStyle = rgba(rgb, 1 - t);
      g.fillRect(effect.x - 2, effect.y - 30 - t * 20, 4, 12); g.fillRect(effect.x - 6, effect.y - 26 - t * 20, 12, 4);
    });
  } else if (effect.kind === "breath") {
    const length = effect.radius * (0.4 + 0.6 * Math.min(1, t * 2));
    const angle = Math.atan2(effect.y2, effect.x2);
    additive(g, () => {
      for (let i = 0; i < 9; i += 1) {
        const a = angle + (i - 4) * 0.11;
        const d = length * (0.35 + (i % 3) * 0.25);
        glow(g, effect.x + Math.cos(a) * d, effect.y + Math.sin(a) * d, 18 + (i % 3) * 6, i % 2 ? "255,140,60" : rgb, 0.75 * (1 - t));
      }
    });
  }
}
