// Áreas de perigo com aviso no chão: antes de cada golpe especial (dos chefes
// e dos elites) a forma exata da área aparece marcada e vai se enchendo até o
// impacto. Quem sai da marca a tempo não leva dano. O desenho usa a mesma forma
// do teste de acerto (círculo de verdade, sem perspectiva), então é justo.
//
// Formas: círculo, linha (retângulo a partir de um ponto), cone e anel.
// Algumas áreas ficam no chão depois do golpe (poças) e ferem a cada 0,5 s.
import { additive, glow, rgba, sparks, easeOut, TAU } from "./fx.js";

const SHAPES = Object.freeze(["circle", "line", "cone", "ring"]);
const FLASH_TIME = 0.35;
const POOL_TICK = 0.5;
let nextId = 1;

function round(value, decimals = 0) {
  const factor = 10 ** decimals;
  return Math.round((Number(value) || 0) * factor) / factor;
}

// O ponto (com folga "pad", o raio do corpo) está dentro da área?
export function pointInHazard(hazard, x, y, pad = 0) {
  const dx = x - hazard.x; const dy = y - hazard.y;
  if (hazard.shape === "circle") return Math.hypot(dx, dy) <= hazard.radius + pad;
  if (hazard.shape === "ring") {
    const distance = Math.hypot(dx, dy);
    return distance >= hazard.inner - pad && distance <= hazard.radius + pad;
  }
  if (hazard.shape === "line") {
    const cos = Math.cos(hazard.angle); const sin = Math.sin(hazard.angle);
    const along = dx * cos + dy * sin;
    const across = -dx * sin + dy * cos;
    return along >= -pad && along <= hazard.length + pad && Math.abs(across) <= hazard.width / 2 + pad;
  }
  if (hazard.shape === "cone") {
    const distance = Math.hypot(dx, dy);
    if (distance > hazard.radius + pad) return false;
    if (distance < pad + 4) return true;
    const difference = Math.abs(Math.atan2(Math.sin(Math.atan2(dy, dx) - hazard.angle), Math.cos(Math.atan2(dy, dx) - hazard.angle)));
    return difference <= hazard.spread / 2 + Math.asin(Math.min(1, pad / distance));
  }
  return false;
}

// Desenha o contorno da forma (sem preencher nem traçar).
function shapePath(ctx, hazard, scale = 1) {
  ctx.beginPath();
  if (hazard.shape === "circle") ctx.arc(hazard.x, hazard.y, Math.max(0.1, hazard.radius * scale), 0, TAU);
  else if (hazard.shape === "ring") {
    const inner = hazard.inner; const outer = inner + (hazard.radius - inner) * scale;
    ctx.arc(hazard.x, hazard.y, Math.max(inner + 0.1, outer), 0, TAU);
    ctx.arc(hazard.x, hazard.y, inner, TAU, 0, true);
  } else if (hazard.shape === "line") {
    const cos = Math.cos(hazard.angle); const sin = Math.sin(hazard.angle);
    const half = hazard.width / 2; const length = hazard.length * scale;
    ctx.moveTo(hazard.x - sin * half, hazard.y + cos * half);
    ctx.lineTo(hazard.x + cos * length - sin * half, hazard.y + sin * length + cos * half);
    ctx.lineTo(hazard.x + cos * length + sin * half, hazard.y + sin * length - cos * half);
    ctx.lineTo(hazard.x + sin * half, hazard.y - cos * half);
    ctx.closePath();
  } else if (hazard.shape === "cone") {
    ctx.moveTo(hazard.x, hazard.y);
    ctx.arc(hazard.x, hazard.y, Math.max(0.1, hazard.radius * scale), hazard.angle - hazard.spread / 2, hazard.angle + hazard.spread / 2);
    ctx.closePath();
  }
}

// Caixa aproximada (para não desenhar o que está fora da tela).
function bounds(hazard) {
  if (hazard.shape === "line") {
    const x2 = hazard.x + Math.cos(hazard.angle) * hazard.length; const y2 = hazard.y + Math.sin(hazard.angle) * hazard.length;
    const pad = hazard.width;
    return { x0: Math.min(hazard.x, x2) - pad, y0: Math.min(hazard.y, y2) - pad, x1: Math.max(hazard.x, x2) + pad, y1: Math.max(hazard.y, y2) + pad };
  }
  const r = hazard.radius;
  return { x0: hazard.x - r, y0: hazard.y - r, x1: hazard.x + r, y1: hazard.y + r };
}

function visible(hazard, view) {
  if (!view) return true;
  const box = bounds(hazard);
  return box.x1 > view.x0 - 40 && box.x0 < view.x1 + 40 && box.y1 > view.y0 - 40 && box.y0 < view.y1 + 40;
}

export class HazardField {
  list = [];

  // { shape, x, y, radius, inner, angle, length, width, spread, warn, damage, rgb,
  //   persist (s no chão depois do golpe), tickDamage, owner, onStrike, delay, track }
  add(spec) {
    const hazard = {
      id: nextId++, shape: SHAPES.includes(spec.shape) ? spec.shape : "circle",
      x: spec.x ?? 0, y: spec.y ?? 0, radius: spec.radius ?? 60, inner: spec.inner ?? 0,
      angle: spec.angle ?? 0, length: spec.length ?? 300, width: spec.width ?? 60, spread: spec.spread ?? 1,
      warn: Math.max(0.2, spec.warn ?? 1), timer: Math.max(0.2, spec.warn ?? 1), damage: spec.damage ?? 0,
      rgb: spec.rgb ?? "255,90,90", persist: spec.persist ?? 0, tickDamage: spec.tickDamage ?? 0,
      owner: spec.owner ?? null, onStrike: spec.onStrike ?? null, endX: spec.endX ?? 0, endY: spec.endY ?? 0,
      // "delay": a marca só aparece depois desse tempo e, até lá, acompanha "track" (o alvo).
      delay: spec.delay ?? 0, track: spec.track ?? null,
      state: "warn", flash: 0, life: 0, tick: 0, seed: Math.random() * 1000,
    };
    this.list.push(hazard);
    return hazard;
  }

  // Anfitrião: conta o tempo, golpeia quem estiver dentro e mantém as poças.
  update(deltaTime, players, onStrike = null) {
    for (const hazard of this.list) {
      if (hazard.delay > 0) {
        hazard.delay -= deltaTime;
        if (hazard.track) { hazard.x = hazard.track.x; hazard.y = hazard.track.y; }
        continue;
      }
      if (hazard.state === "warn") {
        hazard.timer -= deltaTime;
        if (hazard.timer > 0) continue;
        for (const player of players) {
          if (player.health > 0 && pointInHazard(hazard, player.x, player.y, (player.radius ?? 15) * 0.6)) player.takeDamage(hazard.damage);
        }
        onStrike?.(hazard);
        hazard.flash = FLASH_TIME;
        if (hazard.persist > 0) { hazard.state = "active"; hazard.life = hazard.persist; hazard.tick = POOL_TICK; }
        else hazard.state = "done";
        continue;
      }
      hazard.flash = Math.max(0, hazard.flash - deltaTime);
      if (hazard.state === "active") {
        hazard.life -= deltaTime;
        hazard.tick -= deltaTime;
        if (hazard.tick <= 0) {
          hazard.tick = POOL_TICK;
          for (const player of players) {
            if (player.health > 0 && pointInHazard(hazard, player.x, player.y, (player.radius ?? 15) * 0.4)) player.takeDamage(hazard.tickDamage);
          }
        }
        if (hazard.life <= 0) hazard.state = "done";
      }
    }
    this.list = this.list.filter((hazard) => hazard.state !== "done" || hazard.flash > 0);
  }

  clear() { this.list = []; }

  // Marcas e poças: no chão, por baixo de todo mundo.
  renderGround(ctx, view, time) {
    for (const hazard of this.list) {
      if (hazard.delay > 0 || !visible(hazard, view)) continue;
      if (hazard.state === "warn") this.#renderWarning(ctx, hazard, time);
      else if (hazard.state === "active") this.#renderPool(ctx, hazard, time);
    }
  }

  // Golpe: clarão por cima de tudo.
  renderAir(ctx, view) {
    for (const hazard of this.list) {
      if (hazard.flash <= 0 || !visible(hazard, view)) continue;
      const t = 1 - hazard.flash / FLASH_TIME;
      additive(ctx, () => {
        ctx.fillStyle = rgba("255,245,235", 0.55 * (1 - t));
        shapePath(ctx, hazard);
        ctx.fill();
        ctx.fillStyle = rgba(hazard.rgb, 0.5 * (1 - t));
        ctx.fill();
        const cx = hazard.shape === "line" ? hazard.x + Math.cos(hazard.angle) * hazard.length * 0.5 : hazard.x;
        const cy = hazard.shape === "line" ? hazard.y + Math.sin(hazard.angle) * hazard.length * 0.5 : hazard.y;
        const reach = hazard.shape === "line" ? hazard.length * 0.5 : hazard.radius;
        if (hazard.shape !== "line") glow(ctx, cx, cy, reach * 0.9, hazard.rgb, 0.5 * (1 - t));
        sparks(ctx, cx, cy, hazard.seed, hazard.shape === "line" ? 6 : 12, easeOut(t), Math.min(220, reach), "255,235,210", 2.5);
      });
    }
  }

  #renderWarning(ctx, hazard, time) {
    const progress = Math.max(0, Math.min(1, 1 - hazard.timer / hazard.warn));
    const urgent = hazard.timer < 0.3;
    const blink = urgent && Math.floor(time * 16) % 2 === 0;
    ctx.save();
    // Área inteira bem fraca + parte que "enche" até a hora do golpe.
    ctx.fillStyle = rgba(hazard.rgb, 0.1 + 0.06 * Math.sin(time * 8 + hazard.seed));
    shapePath(ctx, hazard);
    ctx.fill();
    ctx.fillStyle = rgba(hazard.rgb, blink ? 0.42 : 0.26);
    shapePath(ctx, hazard, easeOut(progress));
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = blink ? "rgba(255, 250, 240, .95)" : rgba(hazard.rgb, 0.85);
    ctx.setLineDash(urgent ? [] : [10, 6]);
    ctx.lineDashOffset = -time * 30;
    shapePath(ctx, hazard);
    ctx.stroke();
    ctx.setLineDash([]);
    // Ponto de origem (linhas e cones) para mostrar de onde o golpe sai.
    if (hazard.shape === "line" || hazard.shape === "cone") {
      ctx.fillStyle = rgba(hazard.rgb, 0.9);
      ctx.beginPath(); ctx.arc(hazard.x, hazard.y, 5, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  #renderPool(ctx, hazard, time) {
    const fade = Math.min(1, hazard.life / 0.5);
    ctx.save();
    ctx.fillStyle = rgba(hazard.rgb, 0.24 * fade + 0.06 * Math.sin(time * 5 + hazard.seed) * fade);
    shapePath(ctx, hazard);
    ctx.fill();
    ctx.strokeStyle = rgba(hazard.rgb, 0.6 * fade);
    ctx.lineWidth = 2;
    ctx.stroke();
    // Bolhas subindo.
    if (hazard.shape === "circle") {
      for (let i = 0; i < 6; i += 1) {
        const phase = (time * 0.9 + i * 0.37 + hazard.seed) % 1;
        const angle = hazard.seed + i * 2.1;
        const distance = hazard.radius * (0.2 + ((i * 37) % 10) / 14);
        ctx.strokeStyle = rgba("255,255,255", 0.35 * (1 - phase) * fade);
        ctx.beginPath(); ctx.arc(hazard.x + Math.cos(angle) * distance, hazard.y + Math.sin(angle) * distance - phase * 8, 2 + phase * 3, 0, TAU); ctx.stroke();
      }
    }
    ctx.restore();
  }

  // ---------- Rede (o convidado só desenha) ----------

  get netState() {
    return this.list.filter((hazard) => hazard.delay <= 0).map((hazard) => [
      hazard.id, SHAPES.indexOf(hazard.shape), round(hazard.x), round(hazard.y), round(hazard.radius), round(hazard.inner),
      round(hazard.angle, 3), round(hazard.length), round(hazard.width), round(hazard.spread, 3),
      round(hazard.timer, 2), round(hazard.warn, 2), hazard.rgb, hazard.state === "warn" ? 0 : hazard.state === "active" ? 1 : 2,
      round(hazard.flash, 2), round(hazard.life, 2),
    ]);
  }

  applyNetState(data) {
    if (!Array.isArray(data)) return;
    const previous = new Map(this.list.map((hazard) => [hazard.id, hazard]));
    this.list = data.filter(Array.isArray).map(([id, shape, x, y, radius, inner, angle, length, width, spread, timer, warn, rgb, state, flash, life]) => ({
      id, shape: SHAPES[shape] ?? "circle", x, y, radius, inner, angle, length, width, spread,
      timer: Number(timer) || 0, warn: Math.max(0.2, Number(warn) || 1), rgb: typeof rgb === "string" ? rgb : "255,90,90",
      state: state === 0 ? "warn" : state === 1 ? "active" : "done", flash: Number(flash) || 0, life: Number(life) || 0,
      delay: 0, seed: previous.get(id)?.seed ?? Math.random() * 1000,
    }));
  }

  advanceNet(deltaTime) {
    for (const hazard of this.list) {
      if (hazard.state === "warn") {
        hazard.timer = Math.max(0, hazard.timer - deltaTime);
      } else {
        hazard.flash = Math.max(0, hazard.flash - deltaTime);
        hazard.life = Math.max(0, hazard.life - deltaTime);
      }
    }
  }
}
