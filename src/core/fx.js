// Biblioteca de efeitos visuais das habilidades. Tudo é desenhado a partir dos
// dados do efeito (posição, idade, duração), então o convidado do multijogador
// vê exatamente o mesmo resultado sem receber nada além do que já é enviado.

export const TAU = Math.PI * 2;

export function rgba(rgb, alpha) {
  return `rgba(${rgb}, ${Math.max(0, Math.min(1, alpha))})`;
}

export function easeOut(t) { return 1 - (1 - t) ** 3; }
export function easeIn(t) { return t * t * t; }

// Semente estável a partir de números do efeito (mesma no anfitrião e no convidado).
export function seedFrom(...values) {
  let hash = 2166136261;
  for (const value of values) {
    hash ^= Math.round((Number(value) || 0) * 10);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function rng(seed) {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
    return ((state >>> 0) % 100000) / 100000;
  };
}

// Brilho radial aditivo.
export function glow(ctx, x, y, radius, rgb, alpha = 1) {
  if (radius <= 0 || alpha <= 0) return;
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, rgba(rgb, alpha));
  gradient.addColorStop(0.35, rgba(rgb, alpha * 0.45));
  gradient.addColorStop(1, rgba(rgb, 0));
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
  ctx.fill();
}

// Anel com halo: traço largo e suave por baixo, fino e brilhante por cima.
export function ring(ctx, x, y, radius, width, rgb, alpha = 1, core = "255,255,255") {
  if (radius <= 0 || alpha <= 0) return;
  ctx.lineWidth = width * 2.6;
  ctx.strokeStyle = rgba(rgb, alpha * 0.22);
  ctx.beginPath(); ctx.arc(x, y, radius, 0, TAU); ctx.stroke();
  ctx.lineWidth = width;
  ctx.strokeStyle = rgba(rgb, alpha * 0.85);
  ctx.stroke();
  ctx.lineWidth = Math.max(1, width * 0.3);
  ctx.strokeStyle = rgba(core, alpha * 0.7);
  ctx.stroke();
}

// Linha irregular (raio elétrico) entre dois pontos.
export function jaggedPath(ctx, x1, y1, x2, y2, seed, segments = 8, amplitude = 10) {
  const random = rng(seed);
  const dx = x2 - x1; const dy = y2 - y1;
  const length = Math.hypot(dx, dy) || 1;
  const nx = -dy / length; const ny = dx / length;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  for (let i = 1; i < segments; i += 1) {
    const t = i / segments;
    const offset = (random() - 0.5) * 2 * amplitude * Math.sin(t * Math.PI);
    ctx.lineTo(x1 + dx * t + nx * offset, y1 + dy * t + ny * offset);
  }
  ctx.lineTo(x2, y2);
}

export function bolt(ctx, x1, y1, x2, y2, seed, rgb, alpha = 1, width = 3, amplitude = 10) {
  const segments = Math.max(4, Math.round(Math.hypot(x2 - x1, y2 - y1) / 18));
  jaggedPath(ctx, x1, y1, x2, y2, seed, segments, amplitude);
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.lineWidth = width * 3; ctx.strokeStyle = rgba(rgb, alpha * 0.25); ctx.stroke();
  ctx.lineWidth = width; ctx.strokeStyle = rgba(rgb, alpha); ctx.stroke();
  ctx.lineWidth = Math.max(1, width * 0.4); ctx.strokeStyle = rgba("255,255,255", alpha * 0.85); ctx.stroke();
}

// Feixe reto em camadas (halo, corpo e núcleo).
export function beam(ctx, x1, y1, x2, y2, width, rgb, alpha = 1) {
  ctx.lineCap = "round";
  for (const [scale, a, color] of [[3.2, 0.12, rgb], [1.8, 0.3, rgb], [1, 0.9, rgb], [0.35, 1, "255,255,255"]]) {
    ctx.lineWidth = Math.max(1, width * scale);
    ctx.strokeStyle = rgba(color, alpha * a);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  }
}

// Faíscas que saem do centro e perdem força com o progresso (0 → 1).
export function sparks(ctx, x, y, seed, count, progress, reach, rgb, size = 2.5) {
  const random = rng(seed);
  const alpha = 1 - progress;
  if (alpha <= 0) return;
  for (let i = 0; i < count; i += 1) {
    const angle = random() * TAU;
    const speed = 0.45 + random() * 0.55;
    const distance = reach * speed * easeOut(progress);
    const px = x + Math.cos(angle) * distance;
    const py = y + Math.sin(angle) * distance + progress * progress * 18 * random();
    const tail = 6 + 10 * (1 - progress) * speed;
    ctx.strokeStyle = rgba(rgb, alpha);
    ctx.lineWidth = size;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px - Math.cos(angle) * tail, py - Math.sin(angle) * tail);
    ctx.stroke();
  }
}

export function hexPath(ctx, x, y, radius, rotation = 0) {
  ctx.beginPath();
  for (let i = 0; i < 6; i += 1) {
    const angle = rotation + (i / 6) * TAU;
    const px = x + Math.cos(angle) * radius; const py = y + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

// Cantoneiras de mira girando ao redor de um ponto.
export function brackets(ctx, x, y, radius, rotation, rgb, alpha = 1, width = 2.5) {
  ctx.lineWidth = width;
  ctx.strokeStyle = rgba(rgb, alpha);
  ctx.lineCap = "square";
  for (let i = 0; i < 4; i += 1) {
    const angle = rotation + (i / 4) * TAU;
    ctx.beginPath();
    ctx.arc(x, y, radius, angle - 0.32, angle + 0.32);
    ctx.stroke();
  }
}

// Desenha com mistura aditiva (brilhos somam luz, como energia).
export function additive(ctx, draw) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  draw();
  ctx.restore();
}
