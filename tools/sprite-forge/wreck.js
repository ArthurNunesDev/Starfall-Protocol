// Sprites do Cemitério Orbital: asteroide onde naves destruídas foram largadas.
// Rocha cinza-violeta, sucata, contêineres desbotados e núcleos de energia em
// violeta. Luz fria de cima e da esquerda, sob o brilho de uma nebulosa.
// Cada pixel da arte vira 2 unidades no mundo do jogo.

import { Pixels, seeded, shadedBlob, glowDot } from "./pixel.js";

const W = Object.freeze({
  ink: "#05040a",
  rock0: "#111018", rock1: "#18161f", rock2: "#201d29", rock3: "#2a2635", rock4: "#373244", rock5: "#4a4359", rock6: "#625a74",
  hull0: "#1a1c24", hull1: "#262a34", hull2: "#353a46", hull3: "#4a505e", hull4: "#666d7c", hull5: "#8d94a2", hull6: "#b6bcc6",
  rust0: "#3a1f1a", rust1: "#5c3022", rust2: "#84492d", rust3: "#a8673c",
  vio0: "#2c1748", vio1: "#4f2a82", vio2: "#8653d1", vio3: "#bfa4e7", vio4: "#ece0ff",
  teal0: "#0f3a3c", teal1: "#1f6b6a", teal2: "#3fb1a6",
  orange: "#ff9a3c", orangeDark: "#9a5418", red: "#ff5a6a", redDark: "#902a36", yellow: "#f2c94c", yellowDark: "#7d6420",
  blue0: "#1b2c4a", blue1: "#2c4a7a", blue2: "#4f7cc0",
  green0: "#1f3b2a", green1: "#33603f", green2: "#4f8f5c",
  black: "#0b0a10",
});

const ROCK = [W.rock2, W.rock3, W.rock4, W.rock5, W.rock6];
const HULL = [W.hull1, W.hull2, W.hull3, W.hull4, W.hull5];

// ---------- Terreno (32 × 32) ----------

function rock(seed) {
  const r = seeded(seed);
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, W.rock2);
  p.speckle(0, 0, 32, 32, [W.rock1, W.rock3, W.rock3], 0.24, r);
  for (let i = 0; i < 4; i += 1) {
    const x = 2 + Math.floor(r() * 27); const y = 2 + Math.floor(r() * 27);
    p.rect(x, y, 2, 1, W.rock5).set(x + 2, y + 1, W.rock0);
  }
  // Lasca de metal perdida.
  if (r() < 0.5) { const x = 3 + Math.floor(r() * 25); const y = 3 + Math.floor(r() * 25); p.set(x, y, W.hull4).set(x + 1, y, W.hull2); }
  return p;
}

function plating(seed) {
  const r = seeded(seed);
  const p = rock(seed + 2);
  // Placas de casco enterradas no chão.
  for (let i = 0; i < 2; i += 1) {
    const x = Math.floor(r() * 18); const y = Math.floor(r() * 20); const w = 10 + Math.floor(r() * 8); const h = 7 + Math.floor(r() * 6);
    p.rect(x, y, w, h, W.hull2).hline(x, y, w, W.hull4).vline(x, y, h, W.hull3).hline(x, y + h - 1, w, W.hull0);
    p.set(x + 2, y + 2, W.hull5).set(x + w - 3, y + h - 3, W.hull5);
    if (r() < 0.5) p.rect(x + 3, y + 3, 3, 2, W.rust1);
  }
  return p;
}

function gravel(seed) {
  const r = seeded(seed);
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, W.rock1);
  p.speckle(0, 0, 32, 32, [W.rock0, W.rock2], 0.25, r);
  for (let i = 0; i < 14; i += 1) {
    const x = Math.floor(r() * 31); const y = Math.floor(r() * 31);
    p.set(x, y, [W.hull3, W.hull4, W.rust2, W.hull2][Math.floor(r() * 4)]).set(x + 1, y + 1, W.rock0);
  }
  return p;
}

// Via magnética de arrasto, com balizas violetas.
function road(seed) {
  const r = seeded(seed);
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, W.hull1);
  p.speckle(0, 0, 32, 32, [W.hull0, W.hull2, W.rock2], 0.16, r);
  for (let y = 0; y < 32; y += 8) p.hline(0, y, 32, W.hull0);
  for (let y = 4; y < 32; y += 16) p.set(4, y, W.vio2).set(27, y + 8, W.vio2);
  return p;
}

function deck(seed) {
  const r = seeded(seed);
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, W.hull2);
  p.speckle(0, 0, 32, 32, [W.hull1, W.hull3, W.rust0], 0.12, r);
  p.hline(0, 0, 32, W.hull4).vline(0, 0, 32, W.hull4).hline(0, 31, 32, W.hull0).vline(31, 0, 32, W.hull0);
  p.vline(16, 1, 30, W.hull1).hline(1, 16, 15, W.hull1);
  for (let i = 0; i < 3; i += 1) { const x = Math.floor(r() * 28); const y = Math.floor(r() * 28); p.rect(x, y, 3 + Math.floor(r() * 3), 2, W.rust1).set(x, y, W.rust2); }
  return p;
}

function pad(variant = 0) {
  const r = seeded(110 + variant);
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, W.hull2);
  p.speckle(0, 0, 32, 32, [W.hull1, W.hull3], 0.06, r);
  p.hline(0, 0, 32, W.hull4).vline(0, 0, 32, W.hull4).hline(0, 31, 32, W.hull0).vline(31, 0, 32, W.hull0);
  for (const [x, y] of [[4, 4], [27, 4], [4, 27], [27, 27]]) p.set(x, y, W.hull5).set(x + 1, y + 1, W.hull0);
  if (variant === 1) { p.rect(0, 13, 32, 6, W.hull1); for (let x = 2; x < 32; x += 6) p.rect(x, 15, 3, 2, W.vio2).set(x + 1, 15, W.vio4); }
  if (variant === 2) { p.rect(11, 11, 10, 10, W.vio0); glowDot(p, 16, 16, 4, W.vio4, W.vio2); }
  return p;
}

// Muralha de sucata que cerca o mapa.
function scrapWall(seed) {
  const r = seeded(seed);
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, W.rock0);
  for (let i = 0; i < 9; i += 1) {
    const x = Math.floor(r() * 30) - 4; const y = Math.floor(r() * 30) - 2; const w = 6 + Math.floor(r() * 10); const h = 4 + Math.floor(r() * 6);
    const tone = [W.hull1, W.hull2, W.hull3, W.rust1, W.rock3][Math.floor(r() * 5)];
    p.rect(x, y, w, h, tone).hline(x, y, w, W.hull4).hline(x, y + h - 1, w, W.hull0);
  }
  for (let i = 0; i < 2; i += 1) p.set(Math.floor(r() * 32), Math.floor(r() * 32), W.vio2);
  return p;
}

// ---------- Decalques ----------

function impact(rx, seed) {
  const r = seeded(seed);
  const ry = Math.round(rx * 0.7);
  const w = Math.ceil(rx * 2.6); const h = Math.ceil(ry * 2.6);
  const cx = w / 2; const cy = h / 2;
  const p = new Pixels(w, h);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const dx = (x - cx) / rx; const dy = (y - cy) / ry;
    const d = Math.hypot(dx, dy); const upperLeft = dx + dy < 0;
    if (d < 0.8) {
      // Fundo da cratera com sombra em crescente do lado de cima/esquerda.
      const sx = (x - cx - rx * 0.22) / (rx * 0.8); const sy = (y - cy - ry * 0.22) / (ry * 0.8);
      const shadow = Math.hypot(sx, sy) > 1;
      p.set(x, y, shadow ? "#0d0c13e6" : d > 0.62 && !upperLeft ? "#373244e6" : "#1f1c28e6");
    } else if (d < 1) p.set(x, y, upperLeft ? "#4a4359f0" : "#15131ce6");
    else if (d < 1.4 && r() < 0.4 * (1.4 - d)) p.set(x, y, r() < 0.5 ? "#373244aa" : "#686f7ecc");
  }
  if (rx > 14) for (let i = 0; i < 4; i += 1) { const a = r() * Math.PI * 2; p.set(cx + Math.cos(a) * rx * 0.4, cy + Math.sin(a) * ry * 0.4, W.hull4); }
  return p;
}

function energyLeak(seed) {
  const r = seeded(seed);
  const p = new Pixels(48, 30);
  for (let y = 0; y < 30; y += 1) for (let x = 0; x < 48; x += 1) {
    const d = Math.hypot((x - 24) / 22, (y - 15) / 13) / (1 + Math.sin(Math.atan2(y - 15, x - 24) * 4 + seed) * 0.1);
    if (d > 1) continue;
    p.set(x, y, d < 0.35 ? W.vio4 : d < 0.6 ? W.vio3 : d < 0.85 ? W.vio2 : W.vio1);
  }
  for (let i = 0; i < 6; i += 1) p.set(Math.floor(r() * 48), Math.floor(r() * 30), W.vio2);
  return p;
}

function oilStain(seed) {
  const r = seeded(seed);
  const p = new Pixels(44, 26);
  for (let i = 0; i < 4; i += 1) {
    const cx = 10 + r() * 24; const cy = 7 + r() * 12;
    for (let y = -5; y <= 5; y += 1) for (let x = -9; x <= 9; x += 1) if (Math.hypot(x / 9, y / 5) < 1) p.set(cx + x, cy + y, "#0a0910cc");
  }
  p.set(20, 10, W.vio1).set(21, 10, W.teal1);
  return p;
}

function bolts(seed) {
  const r = seeded(seed);
  const p = new Pixels(40, 24);
  for (let i = 0; i < 14; i += 1) {
    const x = Math.floor(r() * 38); const y = Math.floor(r() * 22);
    p.set(x, y, W.hull5).set(x + 1, y, W.hull3);
    if (r() < 0.3) p.set(x, y + 1, W.rust2);
  }
  return p;
}

function cables(seed) {
  const r = seeded(seed);
  const p = new Pixels(70, 26);
  for (let k = 0; k < 3; k += 1) {
    let y = 6 + k * 6; const color = [W.black, W.redDark, W.blue1][k];
    for (let x = 1; x < 69; x += 1) { p.set(x, y, color); if (r() < 0.3) y += r() < 0.5 ? 1 : -1; y = Math.max(1, Math.min(24, y)); }
  }
  return p;
}

function hullFragment(seed) {
  const r = seeded(seed);
  const p = new Pixels(46, 28);
  const pts = [[4, 8], [30, 2], [43, 14], [26, 26], [6, 22]];
  for (let y = 0; y < 28; y += 1) for (let x = 0; x < 46; x += 1) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i += 1) {
      const [xi, yi] = pts[i]; const [xj, yj] = pts[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    if (inside) p.set(x, y, r() < 0.05 ? W.rust1 : (x + y) % 11 === 0 ? W.hull1 : W.hull3);
  }
  p.line(4, 8, 30, 2, W.hull5).line(8, 14, 36, 12, W.hull2);
  return p;
}

function dragTracks(seed) {
  const r = seeded(seed);
  const p = new Pixels(96, 18);
  const bend = r() * 3;
  for (let x = 0; x < 96; x += 1) {
    const y = 4 + Math.round(Math.sin(x / 22 + bend) * 2);
    for (const lane of [0, 9]) { p.set(x, y + lane, "#0d0c13cc"); if (x % 2 === 0) p.set(x, y + lane + 1, "#0d0c1388"); }
  }
  return p;
}

// ---------- Estruturas ----------

// Fragata partida ao meio: proa inclinada, costelas expostas e fogo fraco.
function frigateWreck() {
  const p = new Pixels(170, 90);
  // Casco principal (proa à esquerda).
  for (let x = 6; x < 112; x += 1) {
    const t = (x - 6) / 106;
    const top = Math.round(40 - Math.min(t * 3, 1) * 26);
    const bottom = 80 - Math.round((1 - Math.min(t * 4, 1)) * 18);
    for (let y = top; y < bottom; y += 1) {
      const v = (y - top) / (bottom - top);
      p.set(x, y, v < 0.15 ? W.hull5 : v < 0.45 ? W.hull4 : v < 0.75 ? W.hull3 : W.hull2);
    }
    if (x % 14 === 0) p.vline(x, top + 2, bottom - top - 4, W.hull2);
  }
  // Faixa de pintura da antiga frota e janelas apagadas.
  p.rect(30, 34, 82, 5, W.vio1).hline(30, 34, 82, W.vio2);
  for (let x = 36; x < 108; x += 9) p.rect(x, 44, 5, 3, W.black).set(x + 1, 44, W.blue1);
  // Ponte de comando.
  p.rect(60, 4, 30, 12, W.hull3).hline(60, 4, 30, W.hull5).rect(64, 7, 22, 5, W.black).rect(66, 8, 6, 2, W.blue2);
  // Seção partida: costelas expostas e popa caída à direita.
  for (let x = 112; x < 136; x += 4) p.line(x, 16, x + 6, 78, W.hull2).line(x + 1, 16, x + 7, 78, W.hull4);
  p.rect(136, 44, 30, 38, W.hull2).hline(136, 44, 30, W.hull4).rect(142, 54, 18, 20, W.black).rect(146, 58, 10, 12, W.vio0).rect(148, 61, 6, 6, W.vio2);
  for (let i = 0; i < 6; i += 1) p.set(114 + i * 3, 30 + i * 7, W.orange).set(115 + i * 3, 31 + i * 7, W.orangeDark);
  // Ferrugem e amassados.
  const r = seeded(4401);
  for (let i = 0; i < 40; i += 1) p.tint(10 + Math.floor(r() * 100), 20 + Math.floor(r() * 58), r() < 0.6 ? W.rust1 : W.hull1);
  return p.outline(W.ink);
}

function cockpitWreck() {
  const p = new Pixels(76, 52);
  shadedBlob(p, 34, 30, 30, 18, HULL, 7, 3, 0.04);
  p.ellipse(22, 22, 12, 7, W.blue0).ellipse(20, 20, 8, 4, W.blue1).line(14, 18, 24, 26, W.hull6).line(18, 16, 28, 24, W.hull5);
  p.rect(58, 18, 14, 26, W.hull2).hline(58, 18, 14, W.hull4);
  for (let y = 20; y < 44; y += 4) p.line(62, y, 74, y + 2, W.rust2);
  p.rect(30, 38, 26, 4, W.vio1).hline(30, 38, 26, W.vio2);
  return p.outline(W.ink);
}

function thrusterWreck() {
  const p = new Pixels(60, 50);
  for (let x = 6; x < 56; x += 1) {
    const t = (x - 6) / 50; const half = Math.round(10 + t * 12);
    for (let y = -half; y <= half; y += 1) p.set(x, 25 + y, y < -half / 2 ? W.hull4 : y < half / 3 ? W.hull3 : W.hull2);
  }
  p.ellipse(54, 25, 4, 21, W.hull1).ellipse(54, 25, 3, 16, W.vio0).ellipse(55, 25, 2, 11, W.vio2).ellipse(55, 25, 1, 6, W.vio4);
  for (let x = 12; x < 50; x += 8) p.vline(x, 12, 27, W.hull1);
  p.rect(2, 20, 6, 10, W.rust1);
  return p.outline(W.ink);
}

function satellite(broken = true) {
  const p = new Pixels(72, 56);
  p.rect(28, 22, 18, 20, W.yellow).hline(28, 22, 18, "#ffe08a").vline(45, 22, 20, W.yellowDark).rect(31, 26, 12, 4, W.yellowDark);
  // Painéis solares (um quebrado).
  for (const [x0, w] of [[2, 24], [48, broken ? 14 : 22]]) {
    p.rect(x0, 26, w, 12, W.blue1);
    for (let x = x0; x < x0 + w; x += 4) p.vline(x, 26, 12, W.blue0);
    p.hline(x0, 26, w, W.blue2);
  }
  if (broken) for (let i = 0; i < 4; i += 1) p.rect(62 + (i % 2) * 4, 30 + i * 4, 4, 2, W.blue1);
  p.ellipse(37, 14, 12, 5, W.hull5).ellipse(37, 15, 8, 3, W.hull3).vline(37, 4, 10, W.hull4).set(37, 3, W.red);
  p.line(30, 42, 22, 52, W.hull3).line(44, 42, 52, 52, W.hull3);
  return p.outline(W.ink);
}

function container(colors, seed) {
  const r = seeded(seed);
  const p = new Pixels(64, 40);
  p.rect(2, 10, 60, 28, colors[1]).hline(2, 37, 60, colors[0]).vline(61, 10, 28, colors[0]);
  p.rect(2, 4, 60, 8, colors[2]).hline(2, 4, 60, colors[3]);
  for (let x = 6; x < 60; x += 4) p.vline(x, 12, 24, colors[0]);
  p.rect(48, 14, 10, 20, colors[2]).vline(53, 14, 20, colors[0]);
  for (let i = 0; i < 10; i += 1) p.tint(4 + Math.floor(r() * 56), 6 + Math.floor(r() * 30), W.rust1);
  p.rect(10, 18, 14, 6, W.black).rect(11, 19, 12, 4, colors[3]);
  return p.outline(W.ink);
}

function containerStack(seed) {
  const p = new Pixels(68, 70);
  p.stamp(container([W.rust0, W.rust1, W.rust2, W.rust3], seed), 2, 30);
  p.stamp(container([W.blue0, W.blue1, W.blue2, "#7aa6e8"], seed + 1), 0, 0);
  return p;
}

// Guindaste magnético de sucata.
function magnetCrane() {
  const p = new Pixels(90, 120);
  p.rect(16, 104, 34, 14, W.hull2).hline(16, 104, 34, W.hull4).rect(20, 108, 26, 6, W.black);
  p.rect(28, 30, 10, 76, W.yellow).vline(28, 30, 76, "#ffe08a").vline(37, 30, 76, W.yellowDark);
  for (let y = 34; y < 102; y += 8) p.line(28, y, 37, y + 6, W.yellowDark);
  p.rect(10, 22, 76, 9, W.yellow).hline(10, 22, 76, "#ffe08a").hline(10, 30, 76, W.yellowDark);
  p.rect(22, 12, 22, 12, W.hull3).rect(25, 15, 10, 5, W.blue1);
  p.vline(76, 31, 44, W.hull1);
  p.ellipse(76, 80, 11, 5, W.hull2).ellipse(76, 78, 11, 4, W.hull4).ellipse(76, 78, 6, 2, W.vio2);
  return p.outline(W.ink);
}

function scrapPile(w, h, seed) {
  const r = seeded(seed);
  const p = new Pixels(w, h);
  for (let i = 0; i < Math.round(w * h / 40); i += 1) {
    const x = Math.floor(r() * (w - 10)); const y = Math.floor(h * 0.25 + r() * (h * 0.7 - 6));
    const pw = 4 + Math.floor(r() * 10); const ph = 2 + Math.floor(r() * 5);
    const dx = (x + pw / 2 - w / 2) / (w / 2); const dy = (y - h * 0.3) / h;
    if (Math.abs(dx) > 1 - dy * 0.2) continue;
    const tone = [W.hull2, W.hull3, W.hull4, W.rust1, W.rust2, W.blue1][Math.floor(r() * 6)];
    p.rect(x, y, pw, ph, tone).hline(x, y, pw, W.hull5);
  }
  for (let i = 0; i < 3; i += 1) p.line(Math.floor(r() * w), Math.floor(h * 0.3 + r() * h * 0.4), Math.floor(r() * w), Math.floor(h * 0.3 + r() * h * 0.4), W.hull5);
  return p.outline(W.ink);
}

function compactor() {
  const p = new Pixels(76, 62);
  p.rect(4, 18, 68, 42, W.hull2).vline(4, 18, 42, W.hull4).vline(71, 18, 42, W.hull0).hline(4, 59, 68, W.hull0);
  p.rect(2, 12, 72, 8, W.hull3).hline(2, 12, 72, W.hull5).stripes(2, 18, 72, 3, W.yellow, W.black, 4);
  p.rect(14, 28, 32, 24, W.black).rect(16, 30, 28, 20, W.hull1);
  for (let y = 32; y < 50; y += 4) p.hline(16, y, 28, W.rust1);
  p.rect(52, 28, 14, 10, W.black).rect(54, 30, 4, 2, W.vio2).rect(60, 30, 4, 2, W.red);
  p.rect(30, 2, 16, 12, W.hull3).hline(30, 2, 16, W.hull5);
  return p.outline(W.ink);
}

// Carcaça de um robô de carga gigante (desenho original).
function loaderHusk() {
  const p = new Pixels(70, 74);
  p.rect(14, 56, 16, 16, W.hull2).rect(40, 56, 16, 16, W.hull2).hline(14, 56, 16, W.hull4).hline(40, 56, 16, W.hull4);
  shadedBlob(p, 35, 38, 24, 18, HULL, 11, 2, 0.03);
  p.rect(23, 24, 24, 12, W.hull1).rect(26, 27, 18, 6, W.black).rect(28, 28, 5, 3, W.vio2).rect(37, 28, 5, 3, W.vio0);
  p.rect(2, 34, 10, 26, W.hull3).rect(4, 58, 6, 6, W.hull1);
  p.rect(58, 30, 10, 12, W.hull3).line(62, 42, 66, 52, W.hull2);
  p.rect(20, 44, 30, 4, W.yellow).stripes(20, 44, 30, 4, W.yellow, W.black, 3);
  for (let i = 0; i < 6; i += 1) p.tint(16 + i * 7, 30 + (i * 5) % 20, W.rust1);
  return p.outline(W.ink);
}

function relayTower() {
  const p = new Pixels(40, 104);
  p.ellipse(20, 100, 12, 3, W.hull0);
  p.line(10, 100, 18, 16, W.hull3).line(30, 100, 22, 16, W.hull3);
  for (let y = 24; y < 98; y += 9) p.line(12, y + 9, 28, y, W.hull2);
  p.rect(12, 8, 16, 9, W.hull4).hline(12, 8, 16, W.hull6).rect(18, 0, 4, 8, W.hull3);
  p.line(6, 12, 12, 12, W.hull4).line(28, 12, 34, 10, W.hull4);
  glowDot(p, 20, 1, 1, W.vio4, W.vio2);
  return p.outline(W.ink);
}

function reactorCore() {
  const p = new Pixels(72, 84);
  p.ellipse(36, 76, 34, 7, W.hull1).ellipse(36, 74, 30, 6, W.hull3);
  for (let y = 22; y < 74; y += 1) for (let x = 12; x < 60; x += 1) {
    const t = (x - 12) / 48;
    p.set(x, y, t < 0.2 ? W.hull4 : t < 0.5 ? W.hull3 : t < 0.8 ? W.hull2 : W.hull1);
  }
  // Rachadura com energia vazando.
  p.rect(28, 30, 16, 36, W.vio0).rect(31, 32, 10, 32, W.vio2).rect(34, 36, 4, 24, W.vio4);
  p.line(26, 30, 22, 22, W.vio2).line(44, 34, 52, 26, W.vio2);
  p.ellipse(36, 22, 24, 6, W.hull5).ellipse(36, 22, 16, 3, W.vio1).ellipse(36, 22, 8, 1, W.vio3);
  for (const y of [40, 56]) p.hline(12, y, 16, W.hull1).hline(44, y, 16, W.hull1);
  p.stripes(12, 66, 48, 4, W.yellow, W.black, 4);
  return p.outline(W.ink);
}

function fuelCell() {
  const p = new Pixels(20, 34);
  p.rect(3, 6, 14, 26, W.hull3).vline(3, 6, 26, W.hull5).vline(16, 6, 26, W.hull1);
  p.rect(6, 10, 8, 16, W.vio0).rect(7, 12, 6, 12, W.vio2).rect(8, 14, 2, 8, W.vio4);
  p.rect(5, 2, 10, 5, W.hull4).hline(5, 2, 10, W.hull6);
  return p.outline(W.ink);
}

function asteroidRock(w, h, seed) {
  const r = seeded(seed);
  const p = new Pixels(w + 4, h + 4);
  shadedBlob(p, (w + 4) / 2, (h + 4) / 2, w / 2, h / 2, ROCK, seed, 6, 0.1);
  for (let i = 0; i < Math.round(w / 10); i += 1) {
    const x = Math.floor((w + 4) * (0.2 + r() * 0.6)); const y = Math.floor((h + 4) * (0.25 + r() * 0.5));
    p.tint(x, y, W.rock1); p.tint(x + 1, y, W.rock1); p.tint(x, y - 1, W.rock6);
  }
  return p.outline(W.ink);
}

function voidCrystal(seed) {
  const r = seeded(seed);
  const p = new Pixels(34, 44);
  const shard = (cx, base, h, w, lean) => {
    for (let y = base - h; y < base; y += 1) {
      const t = (y - (base - h)) / h; const half = Math.max(0, Math.round(t * w)); const off = Math.round((1 - t) * lean);
      for (let x = -half; x <= half; x += 1) p.set(cx + x + off, y, x < -half / 3 ? W.vio3 : x < half / 3 ? W.vio2 : W.vio1);
    }
    p.set(cx + lean, base - h, W.vio4);
  };
  shard(17, 42, 38, 5, -2); shard(8, 42, 22, 4, -5); shard(26, 42, 26, 4, 5);
  p.hline(3, 42, 28, W.vio0);
  for (let i = 0; i < 3; i += 1) p.tint(10 + Math.floor(r() * 14), 12 + Math.floor(r() * 26), W.vio4);
  return p.outline(W.ink);
}

function violetBeacon() {
  const p = new Pixels(14, 36);
  p.ellipse(7, 33, 5, 2, W.hull1).rect(6, 10, 2, 23, W.hull3).vline(6, 10, 23, W.hull5);
  p.rect(3, 3, 8, 8, W.vio1).rect(4, 4, 6, 6, W.vio2).set(5, 5, W.vio4);
  p.rect(5, 0, 4, 3, W.hull3);
  return p.outline(W.ink);
}

function barrelDrum(colors) {
  const p = new Pixels(18, 24);
  p.rect(2, 3, 14, 19, colors[1]).vline(2, 3, 19, colors[2]).vline(15, 3, 19, colors[0]);
  p.ellipse(9, 3, 7, 2, colors[2]).hline(2, 9, 14, colors[0]).hline(2, 16, 14, colors[0]);
  return p.outline(W.ink);
}

export function buildWreckSprites() {
  const sprites = [];
  const add = (name, pixels, kind, extra = {}) => sprites.push({ name, pixels, meta: { kind, ...extra } });
  const prop = (name, pixels, extra = {}) => add(name, pixels, "prop", { ax: Math.floor(pixels.w / 2), ay: pixels.h - 2, ...extra });

  add("tile-rock-a", rock(1501), "tile");
  add("tile-rock-b", rock(1502), "tile");
  add("tile-rock-c", rock(1503), "tile");
  add("tile-plating-a", plating(1511), "tile");
  add("tile-plating-b", plating(1512), "tile");
  add("tile-gravel-a", gravel(1521), "tile");
  add("tile-gravel-b", gravel(1522), "tile");
  add("tile-road-a", road(1531), "tile");
  add("tile-road-b", road(1532), "tile");
  add("tile-deck-a", deck(1541), "tile");
  add("tile-deck-b", deck(1542), "tile");
  add("tile-pad", pad(0), "tile");
  add("tile-pad-strip", pad(1), "tile");
  add("tile-pad-light", pad(2), "tile");
  add("tile-scrapwall-a", scrapWall(1551), "tile");
  add("tile-scrapwall-b", scrapWall(1552), "tile");

  add("decal-impact-s", impact(9, 1601), "decal");
  add("decal-impact-m", impact(18, 1602), "decal");
  add("decal-impact-l", impact(36, 1603), "decal");
  add("decal-leak", energyLeak(1611), "decal");
  add("decal-oil", oilStain(1621), "decal");
  add("decal-bolts", bolts(1631), "decal");
  add("decal-cables", cables(1641), "decal");
  add("decal-hull", hullFragment(1651), "decal");
  add("decal-drag", dragTracks(1661), "decal");
  add("decal-drag-b", dragTracks(1662), "decal");

  prop("frigate", frigateWreck());
  prop("cockpit", cockpitWreck());
  prop("thruster", thrusterWreck());
  prop("satellite", satellite(true));
  prop("satellite-b", satellite(false));
  prop("container-rust", container([W.rust0, W.rust1, W.rust2, W.rust3], 1701));
  prop("container-blue", container([W.blue0, W.blue1, W.blue2, "#7aa6e8"], 1702));
  prop("container-green", container([W.green0, W.green1, W.green2, "#7fc48c"], 1703));
  prop("container-stack", containerStack(1704));
  prop("magnet-crane", magnetCrane());
  prop("scrap-pile-l", scrapPile(70, 40, 1711));
  prop("scrap-pile-m", scrapPile(42, 26, 1712));
  prop("compactor", compactor());
  prop("loader-husk", loaderHusk());
  prop("relay-tower", relayTower());
  prop("reactor-core", reactorCore());
  prop("fuel-cell", fuelCell());
  prop("asteroid-l", asteroidRock(46, 32, 1721));
  prop("asteroid-m", asteroidRock(28, 20, 1722));
  prop("asteroid-s", asteroidRock(14, 10, 1723));
  prop("void-crystal", voidCrystal(1731));
  prop("violet-beacon", violetBeacon());
  prop("drum", barrelDrum([W.rust0, W.rust1, W.rust2]));
  prop("drum-violet", barrelDrum([W.vio0, W.vio1, W.vio2]));
  return sprites;
}
