// Queda dos inimigos: cada inimigo chega caindo do céu como uma estrela.
// Primeiro aparece um aviso no chão (onde ele vai cair), depois o rastro da
// queda e, por fim, o impacto. Hordas usam um aviso maior, em âmbar.
import { additive, glow, ring, rgba, sparks, easeOut, TAU } from "./fx.js";

const WARN = "255,92,80";
const HORDE = "255,176,64";
const STREAK_SHARE = 0.42;

// Marca no chão: elipse tracejada que se fecha sobre o ponto de queda.
export function drawDropMarker(ctx, drop, time) {
  const t = Math.max(0, Math.min(1, 1 - drop.timer / drop.duration));
  const rgb = drop.horde ? HORDE : WARN;
  const base = drop.horde ? 26 : 18;
  const radius = base * (1.7 - 0.7 * easeOut(t));
  const pulse = 0.5 + 0.5 * Math.sin(time * 14 + drop.x * 0.05);
  ctx.save();
  ctx.lineWidth = 2;
  ctx.strokeStyle = rgba(rgb, 0.35 + 0.5 * t);
  ctx.setLineDash([5, 4]);
  ctx.lineDashOffset = -time * 24;
  ctx.beginPath(); ctx.ellipse(drop.x, drop.y, radius, radius * 0.55, 0, 0, TAU); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = rgba(rgb, (0.08 + 0.16 * t) * (0.7 + 0.3 * pulse));
  ctx.fill();
  // Quatro marcas que apontam para o centro.
  ctx.lineWidth = 2;
  ctx.strokeStyle = rgba(rgb, 0.5 + 0.4 * t);
  for (let i = 0; i < 4; i += 1) {
    const angle = (i / 4) * TAU + Math.PI / 4;
    const cos = Math.cos(angle); const sin = Math.sin(angle) * 0.55;
    ctx.beginPath();
    ctx.moveTo(drop.x + cos * (radius + 7), drop.y + sin * (radius + 7));
    ctx.lineTo(drop.x + cos * (radius + 1), drop.y + sin * (radius + 1));
    ctx.stroke();
  }
  ctx.fillStyle = rgba("255,235,220", 0.4 + 0.5 * t * pulse);
  ctx.fillRect(Math.round(drop.x) - 1, Math.round(drop.y) - 1, 3, 3);
  ctx.restore();
}

// Rastro da queda: a "estrela" desce na diagonal até o ponto marcado.
export function drawDropStreak(ctx, drop) {
  const t = Math.max(0, Math.min(1, 1 - drop.timer / drop.duration));
  const start = 1 - STREAK_SHARE;
  if (t < start) return;
  const p = (t - start) / STREAK_SHARE;
  const fall = 1 - p * p;
  const x = drop.x + fall * 150;
  const y = drop.y - fall * 380;
  const rgb = drop.horde ? HORDE : WARN;
  const size = drop.horde ? 1.3 : 1;
  additive(ctx, () => {
    ctx.lineCap = "round";
    ctx.strokeStyle = rgba(rgb, 0.22);
    ctx.lineWidth = 11 * size;
    ctx.beginPath(); ctx.moveTo(x + 56, y - 140); ctx.lineTo(x, y); ctx.stroke();
    ctx.strokeStyle = rgba(rgb, 0.55);
    ctx.lineWidth = 4 * size;
    ctx.beginPath(); ctx.moveTo(x + 40, y - 100); ctx.lineTo(x, y); ctx.stroke();
    ctx.strokeStyle = rgba("255,244,230", 0.85);
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x + 24, y - 60); ctx.lineTo(x, y); ctx.stroke();
    glow(ctx, x, y, 20 * size, rgb, 0.95);
    glow(ctx, x, y, 7 * size, "255,250,240", 1);
    // Brilho em cruz na ponta (a "estrela").
    ctx.strokeStyle = rgba("255,250,240", 0.8);
    ctx.lineWidth = 1.5;
    const arm = 9 * size;
    ctx.beginPath(); ctx.moveTo(x - arm, y); ctx.lineTo(x + arm, y); ctx.moveTo(x, y - arm); ctx.lineTo(x, y + arm); ctx.stroke();
  });
}

// Impacto: clarão, anel de poeira e faíscas.
export function drawImpact(ctx, impact) {
  const t = Math.min(1, impact.age / impact.duration);
  const size = impact.horde ? 64 : 40;
  additive(ctx, () => {
    glow(ctx, impact.x, impact.y, size * (0.6 + 0.6 * t), impact.horde ? HORDE : WARN, 0.75 * (1 - t));
    ring(ctx, impact.x, impact.y, size * easeOut(t), 3, impact.horde ? HORDE : "255,150,120", 1 - t);
    sparks(ctx, impact.x, impact.y, impact.seed, impact.horde ? 10 : 6, t, size, "255,220,190", 2);
  });
}

// Ponto fica dentro da área visível (com folga)?
export function inView(view, x, y, margin = 80) {
  return !view || (x > view.x0 - margin && x < view.x1 + margin && y > view.y0 - margin && y < view.y1 + margin);
}
