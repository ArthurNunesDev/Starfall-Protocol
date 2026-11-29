// Cristais de experiência em pixel art, desenhados uma vez em canvases
// pequenos (com brilho) e só copiados a cada quadro. Quatro tamanhos pela
// quantidade de XP e quatro quadros de "giro" (o cristal estreita e alarga).
const TIERS = Object.freeze([
  { min: 0, half: [3, 5], main: [120, 236, 255], light: [220, 252, 255], dark: [26, 120, 170] },   // ciano
  { min: 1.5, half: [4, 5], main: [126, 240, 176], light: [225, 255, 236], dark: [24, 128, 92] },   // verde
  { min: 2.5, half: [5, 6], main: [255, 208, 112], light: [255, 246, 214], dark: [168, 98, 24] },  // dourado
  { min: 4, half: [6, 8], main: [196, 140, 255], light: [244, 228, 255], dark: [96, 48, 168] },   // violeta (juntou várias)
]);
const SPIN = [1, 0.7, 0.35, 0.7];
const PIXEL = 2;
const cache = new Map();

const rgb = (c, a = 1) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;

function tierFor(value) {
  let tier = 0;
  TIERS.forEach((entry, index) => { if (value >= entry.min) tier = index; });
  return tier;
}

function buildSprite(tierIndex, frame) {
  const tier = TIERS[tierIndex];
  const halfW = Math.max(1, Math.round(tier.half[0] * SPIN[frame]));
  const halfH = tier.half[1];
  const glow = 6;
  const width = (halfW * 2 + 1) * PIXEL + glow * 2;
  const height = (halfH * 2 + 1) * PIXEL + glow * 2;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(width, (tier.half[0] * 2 + 1) * PIXEL + glow * 2);
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  const cx = canvas.width / 2; const cy = height / 2;
  // Brilho em volta
  const halo = ctx.createRadialGradient(cx, cy, 1, cx, cy, Math.max(halfH * PIXEL + glow, 8));
  halo.addColorStop(0, rgb(tier.main, 0.45));
  halo.addColorStop(1, rgb(tier.main, 0));
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, canvas.width, height);
  // Losango em pixels: contorno escuro, faceta clara em cima à esquerda.
  for (let dy = -halfH; dy <= halfH; dy += 1) {
    for (let dx = -halfW; dx <= halfW; dx += 1) {
      const inside = Math.abs(dx) / (halfW + 0.5) + Math.abs(dy) / (halfH + 0.5) <= 1;
      if (!inside) continue;
      const edge = Math.abs(dx) / (halfW - 0.5 || 0.5) + Math.abs(dy) / (halfH - 0.5) > 1;
      let color = tier.main;
      if (edge) color = tier.dark;
      else if (dx <= 0 && dy < 0) color = tier.light;
      else if (dy > 0 && dx > 0) color = tier.dark.map((v, i) => Math.round((v + tier.main[i]) / 2));
      ctx.fillStyle = rgb(color);
      ctx.fillRect(Math.round(cx + dx * PIXEL - PIXEL / 2), Math.round(cy + dy * PIXEL - PIXEL / 2), PIXEL, PIXEL);
    }
  }
  // Ponto de brilho
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(Math.round(cx - PIXEL * Math.min(1, halfW - 1) - PIXEL / 2), Math.round(cy - PIXEL * Math.ceil(halfH / 2) - PIXEL / 2), PIXEL, PIXEL);
  return canvas;
}

function sprite(tier, frame) {
  const key = tier * 4 + frame;
  if (!cache.has(key)) cache.set(key, buildSprite(tier, frame));
  return cache.get(key);
}

export function drawXpGem(ctx, orb) {
  if (typeof document === "undefined") return;
  const tier = tierFor(orb.value);
  const pulled = Boolean(orb.pulled);
  // Gira devagar no chão; puxado pelo ímã, gira rápido e brilha mais.
  const frame = Math.floor((orb.phase ?? 0) * (pulled ? 2.4 : 0.9)) % 4;
  const lift = pulled ? 0 : 3 + Math.sin(orb.phase ?? 0) * 2;
  const image = sprite(tier, frame);
  const x = Math.round(orb.x); const y = Math.round(orb.y);
  // Sombra no chão
  ctx.fillStyle = "rgba(2, 6, 14, .45)";
  const shadow = TIERS[tier].half[0] * PIXEL * (pulled ? 0.6 : 1 - lift * 0.04);
  ctx.fillRect(Math.round(x - shadow), y + TIERS[tier].half[1] * PIXEL - 1, Math.round(shadow * 2), 2);
  // Rastro quando vai em direção ao operador
  if (pulled && Number.isFinite(orb.trailX)) {
    const dx = x - orb.trailX; const dy = y - orb.trailY;
    const length = Math.hypot(dx, dy);
    if (length > 1 && length < 60) {
      ctx.strokeStyle = rgb(TIERS[tier].main, 0.45);
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x - (dx / length) * Math.min(18, length * 3), y - (dy / length) * Math.min(18, length * 3)); ctx.lineTo(x, y); ctx.stroke();
    }
  }
  orb.trailX = x; orb.trailY = y;
  ctx.drawImage(image, Math.round(x - image.width / 2), Math.round(y - lift - image.height / 2));
}
