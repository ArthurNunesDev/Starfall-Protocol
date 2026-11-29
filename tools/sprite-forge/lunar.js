// Sprites dos Ermos Lunares: posto de mineração e pesquisa na superfície da Lua.
// Mesma perspectiva 3/4 dos operadores; sol baixo vindo de cima e da esquerda.
// Cada pixel da arte vira 2 unidades no mundo do jogo.

import { Pixels, seeded } from "./pixel.js";

const L = Object.freeze({
  ink: "#07090f",
  reg0: "#1f2330", reg1: "#282d3b", reg2: "#313747", reg3: "#3b4255", reg4: "#475066", reg5: "#566079", reg6: "#6b7690", reg7: "#8a95ae",
  mare0: "#15181f", mare1: "#1b1f28", mare2: "#222733",
  high0: "#4a5368", high1: "#5a6580", high2: "#6f7a96",
  w0: "#4f5866", w1: "#6f7a8a", w2: "#97a3b3", w3: "#c0cad6", w4: "#e6edf4",
  gold0: "#6e4e17", gold1: "#a37a2a", gold2: "#d2a542", gold3: "#f2d27a",
  sol0: "#10213f", sol1: "#1d3d74", sol2: "#2f63b0", sol3: "#7fb2f0",
  amber: "#ffb347", amberDark: "#b8701f", red: "#ff5a5a", redDark: "#a8343a",
  cyan: "#9fe4ff", cyanDark: "#3a8fb8", glass: "#1d3a52",
  ore0: "#164a66", ore1: "#2a8fc0", ore2: "#5ad1ff", ore3: "#c8f6ff",
  y0: "#7a5410", y1: "#c08a1e", y2: "#eab23c", y3: "#ffd774",
  black: "#121418", green: "#7dff9a",
});

// ---------- Terreno (32 × 32) ----------

function pebbles(p, r, count, light, dark) {
  for (let i = 0; i < count; i += 1) {
    const x = 2 + Math.floor(r() * 27); const y = 2 + Math.floor(r() * 27);
    const big = r() < 0.3;
    p.rect(x, y, big ? 3 : 2, big ? 2 : 1, light).set(x + (big ? 3 : 2), y + 1, dark).hline(x + 1, y + (big ? 2 : 1), big ? 3 : 2, dark);
  }
  return p;
}

function regolith(seed, smooth = false) {
  const r = seeded(seed);
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, smooth ? L.reg3 : L.reg2);
  p.speckle(0, 0, 32, 32, smooth ? [L.reg2, L.reg4] : [L.reg1, L.reg3, L.reg3], smooth ? 0.1 : 0.2, r);
  if (!smooth) pebbles(p, r, 4, L.reg5, L.reg0);
  // Micro crateras.
  if (r() < 0.5) {
    const x = 6 + Math.floor(r() * 18); const y = 6 + Math.floor(r() * 18);
    p.ellipse(x, y, 2, 1, L.reg1).set(x - 1, y - 1, L.reg0).set(x + 2, y + 1, L.reg5);
  }
  return p;
}

function mare(seed) {
  const r = seeded(seed);
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, L.mare1);
  p.speckle(0, 0, 32, 32, [L.mare0, L.mare2, L.mare2], 0.22, r);
  pebbles(p, r, 2, L.reg2, L.mare0);
  return p;
}

function highland(seed) {
  const r = seeded(seed);
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, L.high0);
  p.speckle(0, 0, 32, 32, [L.reg4, L.high1, L.high1], 0.2, r);
  pebbles(p, r, 3, L.high2, L.reg2);
  return p;
}

function trail(seed) {
  const r = seeded(seed);
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, L.reg4);
  p.speckle(0, 0, 32, 32, [L.reg3, L.reg5], 0.12, r);
  for (let y = 3; y < 32; y += 6) for (let x = (y % 12) / 2; x < 32; x += 7) p.set(x, y, L.reg5).set(x + 1, y, L.reg3);
  return p;
}

function padPlate(variant = 0) {
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, L.w1);
  p.speckle(0, 0, 32, 32, [L.w0, L.w2], 0.04, seeded(70 + variant));
  p.hline(0, 0, 32, L.w0).vline(0, 0, 32, L.w0).hline(1, 1, 31, L.w2).vline(1, 1, 31, L.w2);
  p.hline(0, 16, 32, L.w0).vline(16, 0, 32, L.w0);
  for (const [x, y] of [[4, 4], [27, 4], [4, 27], [27, 27], [20, 20], [11, 11]]) p.set(x, y, L.w3).set(x + 1, y + 1, L.w0);
  if (variant === 1) p.stripes(0, 12, 32, 8, L.amber, L.black, 4);
  if (variant === 2) p.rect(13, 13, 6, 6, L.cyanDark).rect(14, 14, 4, 4, L.cyan).set(14, 14, "#ffffff");
  return p;
}

function ridge(seed) {
  const r = seeded(seed);
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, L.reg1);
  p.speckle(0, 0, 32, 32, [L.mare1, L.reg2], 0.25, r);
  for (let i = 0; i < 5; i += 1) {
    const x = Math.floor(r() * 26); const y = Math.floor(r() * 26);
    const w = 5 + Math.floor(r() * 7); const h = 4 + Math.floor(r() * 5);
    p.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, L.reg3);
    p.hline(x + 1, y, w - 1, L.reg5).vline(x, y + 1, h - 2, L.reg4);
    p.hline(x + 1, y + h, w - 1, L.mare0).vline(x + w, y + 1, h - 1, L.mare0);
  }
  return p;
}

// ---------- Decalques ----------

// Cratera com sombra em crescente do lado do sol e borda iluminada do outro.
function crater(rx, seed) {
  const r = seeded(seed);
  const ry = Math.round(rx * 0.72);
  const w = Math.ceil(rx * 2.6); const h = Math.ceil(ry * 2.6);
  const cx = w / 2; const cy = h / 2;
  const p = new Pixels(w, h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const dx = (x - cx) / rx; const dy = (y - cy) / ry;
      const d = Math.hypot(dx, dy);
      const upperLeft = dx + dy < 0;
      if (d < 0.8) {
        // Fundo da cratera; o lado de cima/esquerda fica em sombra dura.
        const sx = (x - cx - rx * 0.22) / (rx * 0.8); const sy = (y - cy - ry * 0.22) / (ry * 0.8);
        const shadow = Math.hypot(sx, sy) > 1;
        p.set(x, y, shadow ? "#101319e6" : (d > 0.62 && !upperLeft ? "#4a5368e6" : "#262b38e6"));
      } else if (d < 1) {
        p.set(x, y, upperLeft ? "#5e6884f0" : "#232836e6");
      } else if (d < 1.28 && r() < 0.35 * (1.28 - d) / 0.28) {
        p.set(x, y, r() < 0.5 ? "#566079aa" : "#1f233099");
      }
    }
  }
  for (let i = 0; i < Math.round(rx / 3); i += 1) {
    const a = r() * Math.PI * 2; const d = 0.25 + r() * 0.45;
    p.set(cx + Math.cos(a) * rx * d, cy + Math.sin(a) * ry * d, "#475066");
  }
  return p;
}

function roverTracks(seed) {
  const r = seeded(seed);
  const p = new Pixels(96, 18);
  const bend = (r() - 0.5) * 3;
  for (let x = 0; x < 96; x += 1) {
    const y = 4 + Math.round(Math.sin(x / 18 + bend) * 2);
    for (const lane of [0, 8]) {
      p.set(x, y + lane, "#14171ecc");
      if (x % 3 === 0) p.set(x, y + lane + 1, "#14171e99");
      if (x % 3 === 1) p.set(x, y + lane - 1, "#56607955");
    }
  }
  return p;
}

function footprints() {
  const p = new Pixels(64, 14);
  for (let i = 0; i < 8; i += 1) {
    const x = 3 + i * 8; const y = i % 2 ? 3 : 8;
    p.ellipse(x, y, 2, 1, "#14171ecc").set(x - 2, y, "#5660795e");
  }
  return p;
}

function landingBurn() {
  const r = seeded(9);
  const p = new Pixels(120, 90);
  for (let i = 0; i < 900; i += 1) {
    const a = r() * Math.PI * 2; const d = Math.sqrt(r());
    const x = 60 + Math.cos(a) * d * 58; const y = 45 + Math.sin(a) * d * 43;
    p.set(x, y, d < 0.5 ? "#0b0d1288" : "#0b0d1244");
  }
  for (let i = 0; i < 30; i += 1) {
    const a = r() * Math.PI * 2;
    for (let d = 0.5; d < 1; d += 0.04) p.set(60 + Math.cos(a) * d * 58, 45 + Math.sin(a) * d * 43, "#0b0d1266");
  }
  return p;
}

function oreSpill(seed) {
  const r = seeded(seed);
  const p = new Pixels(40, 24);
  for (let i = 0; i < 14; i += 1) {
    const x = 4 + Math.floor(r() * 32); const y = 4 + Math.floor(r() * 16);
    p.set(x, y, L.ore2).set(x + 1, y, L.ore1).set(x, y + 1, L.ore0);
    if (r() < 0.3) p.set(x, y - 1, L.ore3);
  }
  return p;
}

// ---------- Estruturas ----------

function habitatDome() {
  const p = new Pixels(100, 84);
  // Anel de base.
  p.ellipse(50, 70, 46, 12, L.w0).ellipse(50, 68, 46, 12, L.w2).ellipse(50, 68, 42, 10, L.w1);
  // Cúpula: faixas de luz do canto superior esquerdo para o inferior direito.
  for (let y = 0; y < 68; y += 1) {
    for (let x = 0; x < 100; x += 1) {
      const dx = (x - 50) / 42; const dy = (y - 64) / 58;
      if (dy > 0 || dx * dx + dy * dy > 1) continue;
      const light = -dx * 0.6 - dy * 0.8;
      const color = light > 0.75 ? L.w4 : light > 0.45 ? L.w3 : light > 0.1 ? L.w2 : L.w1;
      p.set(x, y, color);
    }
  }
  // Nervuras geodésicas.
  for (let k = -3; k <= 3; k += 1) {
    for (let t = 0; t <= 1; t += 0.01) {
      const angle = Math.PI + t * Math.PI;
      const x = 50 + Math.cos(angle) * 42 * (1 - Math.abs(k) * 0.02);
      const y = 64 + Math.sin(angle) * 58 * (0.25 + (k + 3) * 0.12);
      if (p.get(Math.round(x), Math.round(y))) p.set(x, y, L.w1);
    }
    for (let y = 8; y < 64; y += 1) {
      const span = Math.sqrt(Math.max(0, 1 - ((y - 64) / 58) ** 2)) * 42;
      p.tint(50 + (k / 3.5) * span, y, L.w1);
    }
  }
  // Faixa de janelas iluminadas.
  for (let x = 14; x < 88; x += 7) {
    const y = 56 + Math.round(Math.abs(x - 50) * 0.06);
    p.rect(x, y, 4, 3, L.cyan).hline(x, y + 3, 4, L.cyanDark);
  }
  // Eclusa de acesso.
  p.rect(40, 62, 20, 16, L.w2).rect(40, 62, 20, 3, L.w3).rect(44, 66, 12, 12, L.w0).rect(45, 67, 10, 10, L.glass);
  p.rect(44, 63, 12, 2, L.amber).set(50, 70, L.cyan);
  p.rect(12, 6, 2, 18, L.w0).rect(9, 4, 8, 3, L.w2).set(13, 2, L.red);
  return p.outline(L.ink);
}

function habitatModule() {
  const p = new Pixels(108, 56);
  // Cilindro deitado: faixas horizontais de luz e tampas nas pontas.
  const bands = [L.w4, L.w3, L.w3, L.w2, L.w2, L.w1, L.w1, L.w0];
  for (let y = 8; y < 48; y += 1) p.hline(8, y, 92, bands[Math.min(bands.length - 1, Math.floor(((y - 8) / 40) * bands.length))]);
  p.ellipse(8, 28, 7, 20, L.w2).ellipse(8, 28, 4, 14, L.w1);
  p.ellipse(100, 28, 7, 20, L.w1).ellipse(100, 28, 4, 14, L.w0);
  for (let x = 20; x < 96; x += 14) p.vline(x, 8, 40, L.w1).vline(x + 1, 8, 40, L.w3);
  p.rect(10, 22, 88, 4, L.redDark).hline(10, 22, 88, L.red);
  for (let x = 24; x < 92; x += 14) p.rect(x, 30, 8, 5, L.cyan).hline(x, 35, 8, L.cyanDark).set(x + 1, 30, "#ffffff");
  // Painéis no teto.
  p.rect(30, 0, 22, 8, L.sol1).frame(30, 0, 22, 8, L.w1).rect(58, 0, 22, 8, L.sol1).frame(58, 0, 22, 8, L.w1);
  for (let x = 32; x < 52; x += 4) p.vline(x, 1, 6, L.sol2);
  for (let x = 60; x < 80; x += 4) p.vline(x, 1, 6, L.sol2);
  p.rect(4, 48, 4, 6, L.w0).rect(100, 48, 4, 6, L.w0).rect(50, 48, 6, 6, L.w0);
  return p.outline(L.ink);
}

function tube(horizontal = true) {
  if (horizontal) {
    const p = new Pixels(48, 22);
    const bands = [L.w3, L.w3, L.w2, L.w2, L.w1, L.w0];
    for (let y = 3; y < 19; y += 1) p.hline(0, y, 48, bands[Math.min(5, Math.floor(((y - 3) / 16) * 6))]);
    for (let x = 4; x < 48; x += 8) p.vline(x, 3, 16, L.w0).vline(x + 1, 3, 16, L.w4);
    p.hline(0, 19, 48, L.w0).rect(0, 19, 48, 2, L.reg1);
    return p.outline(L.ink);
  }
  const p = new Pixels(22, 48);
  const bands = [L.w3, L.w4, L.w3, L.w2, L.w1, L.w0];
  for (let x = 3; x < 19; x += 1) p.vline(x, 0, 48, bands[Math.min(5, Math.floor(((x - 3) / 16) * 6))]);
  for (let y = 4; y < 48; y += 8) p.hline(3, y, 16, L.w0).hline(3, y + 1, 16, L.w4);
  return p.outline(L.ink);
}

function lander() {
  const p = new Pixels(80, 88);
  // Pernas com sapatas.
  for (const [x0, x1] of [[18, 4], [62, 76]]) {
    p.line(x0, 50, x1, 80, L.w1).line(x0 + 1, 50, x1 + 1, 80, L.w3);
    p.ellipse(x1, 82, 5, 2, L.w2);
  }
  p.line(28, 56, 22, 84, L.w1).line(52, 56, 58, 84, L.w1);
  p.ellipse(22, 85, 4, 2, L.w2).ellipse(58, 85, 4, 2, L.w2);
  // Estágio de descida em folha dourada amassada.
  p.rect(14, 38, 52, 22, L.gold1);
  const r = seeded(17);
  p.speckle(14, 38, 52, 22, [L.gold0, L.gold2, L.gold2, L.gold3], 0.35, r);
  p.hline(14, 38, 52, L.gold3).hline(14, 59, 52, L.gold0).vline(14, 38, 22, L.gold2).vline(65, 38, 22, L.gold0);
  p.rect(36, 58, 8, 6, L.w0).ellipse(40, 64, 5, 2, L.black);
  // Estágio de subida (cabine).
  p.rect(20, 10, 40, 28, L.w2).rect(20, 10, 40, 6, L.w3).hline(20, 10, 40, L.w4).vline(59, 10, 28, L.w0);
  p.rect(24, 18, 10, 8, L.black).line(24, 26, 33, 18, L.glass).rect(46, 18, 10, 8, L.black).line(46, 18, 55, 26, L.glass);
  p.rect(36, 24, 8, 14, L.w1).rect(37, 25, 6, 12, L.w0);
  for (const x of [16, 60]) p.rect(x, 20, 4, 6, L.w1).set(x + 1, 21, L.w3);
  p.rect(56, 2, 2, 10, L.w1).ellipse(57, 3, 5, 2, L.w3);
  return p.outline(L.ink);
}

function solarArray() {
  const p = new Pixels(76, 44);
  p.rect(36, 26, 4, 16, L.w1).rect(30, 40, 16, 3, L.w0);
  // Painel inclinado: paralelogramo de células.
  for (let y = 0; y < 26; y += 1) {
    const offset = Math.round((26 - y) * 0.25);
    p.hline(offset + 2, y + 2, 70, L.sol1);
  }
  for (let y = 2; y < 28; y += 5) for (let x = 0; x < 76; x += 1) p.tint(x, y, L.sol0);
  for (let x = 4; x < 76; x += 9) for (let y = 2; y < 28; y += 1) p.tint(x + Math.round((28 - y) * 0.25), y, L.sol0);
  for (let i = 0; i < 40; i += 1) p.tint(10 + i, 3 + Math.floor(i / 6), L.sol3);
  for (let y = 2; y < 28; y += 1) for (let x = 0; x < 76; x += 1) if (p.get(x, y) === L.sol1 && (x + y) % 7 === 0) p.set(x, y, L.sol2);
  return p.outline(L.ink);
}

function bigDish() {
  const p = new Pixels(68, 76);
  p.rect(26, 56, 16, 18, L.w1).rect(26, 56, 16, 3, L.w2).rect(30, 42, 8, 16, L.w0);
  p.ellipse(34, 30, 32, 22, L.w4).ellipse(35, 32, 28, 18, L.w3).ellipse(36, 34, 20, 12, L.w2);
  p.ring(34, 30, 32, 22, L.w1);
  for (let a = 0; a < 6; a += 1) {
    const angle = (a / 6) * Math.PI * 2;
    p.line(34, 31, 34 + Math.round(Math.cos(angle) * 28), 31 + Math.round(Math.sin(angle) * 19), L.w2);
  }
  p.line(34, 32, 34, 10, L.w0).line(12, 26, 34, 10, L.w1).line(56, 26, 34, 10, L.w1);
  p.rect(31, 6, 7, 6, L.gold2).frame(31, 6, 7, 6, L.gold0).set(34, 5, L.red);
  return p.outline(L.ink);
}

function drillRig() {
  const p = new Pixels(64, 112);
  // Plataforma de base.
  p.rect(4, 92, 56, 16, L.reg5).rect(4, 92, 56, 3, L.reg6).hline(4, 107, 56, L.reg1);
  p.stripes(6, 100, 52, 4, L.y2, L.black, 3);
  // Torre treliçada amarela.
  p.line(14, 94, 26, 16, L.y1).line(15, 94, 27, 16, L.y2);
  p.line(50, 94, 38, 16, L.y1).line(49, 94, 37, 16, L.y2);
  for (let y = 24; y < 92; y += 12) {
    const inset = Math.round((92 - y) * 0.15);
    p.line(16 + inset - 2, y, 48 - inset + 2, y + 10, L.y0).line(48 - inset + 2, y, 16 + inset - 2, y + 10, L.y0);
    p.hline(14 + inset, y, 36 - inset * 2, L.y1);
  }
  // Haste de perfuração e casa de máquinas no topo.
  p.rect(30, 16, 4, 82, L.w1).vline(30, 16, 82, L.w3);
  p.rect(20, 2, 24, 16, L.y1).rect(20, 2, 24, 4, L.y3).hline(20, 17, 24, L.y0);
  p.rect(24, 8, 6, 4, L.glass).rect(34, 8, 6, 4, L.amber);
  p.set(21, 1, L.red).set(42, 1, L.red);
  p.ellipse(32, 100, 6, 3, L.ore1).ellipse(32, 99, 3, 1, L.ore2);
  return p.outline(L.ink);
}

function conveyor() {
  const p = new Pixels(76, 24);
  for (const x of [6, 36, 66]) p.rect(x, 12, 4, 10, L.w0);
  p.rect(0, 4, 76, 9, L.black).hline(0, 4, 76, L.w1).hline(0, 12, 76, L.w0);
  for (let x = 2; x < 76; x += 6) p.vline(x, 5, 7, "#22262e");
  const r = seeded(33);
  for (let x = 4; x < 72; x += 7) p.rect(x + Math.floor(r() * 3), 2, 3, 3, r() < 0.4 ? L.ore2 : L.reg5).set(x + 1, 2, L.reg7);
  return p.outline(L.ink);
}

function orePile() {
  const r = seeded(41);
  const p = new Pixels(48, 30);
  for (let y = 0; y < 30; y += 1) for (let x = 0; x < 48; x += 1) {
    const dx = (x - 24) / 23; const dy = (y - 26) / 24;
    if (dy > 0.15 || dx * dx + dy * dy > 1) continue;
    p.set(x, y, -dx - dy > 0.9 ? L.reg6 : -dx - dy > 0.3 ? L.reg5 : L.reg3);
  }
  for (let i = 0; i < 18; i += 1) {
    const x = 6 + Math.floor(r() * 36); const y = 8 + Math.floor(r() * 18);
    if (p.get(x, y)) p.set(x, y, L.ore2).set(x + 1, y, L.ore1).tint(x, y - 1, L.ore3);
  }
  return p.outline(L.ink);
}

function oreCrystal() {
  const p = new Pixels(28, 34);
  const shard = (x, y, h, w) => {
    for (let i = 0; i < h; i += 1) {
      const span = Math.max(1, Math.round(w * (1 - i / h)));
      p.hline(x - Math.floor(span / 2), y - i, span, i > h * 0.6 ? L.ore3 : i % 3 ? L.ore2 : L.ore1);
    }
    p.vline(x - Math.floor(w / 2), y - h + 2, h - 2, L.ore0);
  };
  p.ellipse(14, 30, 12, 3, L.reg3);
  shard(14, 30, 26, 8); shard(7, 31, 16, 6); shard(21, 31, 18, 6); shard(10, 31, 10, 4);
  return p.outline(L.ink);
}

function hauler() {
  const p = new Pixels(92, 52);
  for (const x of [12, 30, 74]) {
    p.rect(x - 8, 0, 16, 8, L.black).rect(x - 8, 44, 16, 8, L.black);
    for (let i = x - 7; i < x + 8; i += 3) { p.set(i, 3, "#2a2e36"); p.set(i, 47, "#2a2e36"); }
  }
  // Caçamba com minério e cabine amarela.
  p.rect(2, 6, 58, 40, L.y1).rect(4, 8, 54, 36, L.y0).hline(2, 6, 58, L.y3).vline(2, 6, 40, L.y2);
  const r = seeded(55);
  for (let y = 10; y < 42; y += 1) for (let x = 6; x < 56; x += 1) {
    const d = Math.hypot((x - 31) / 26, (y - 26) / 17);
    if (d < 1) p.set(x, y, r() < 0.08 ? L.ore2 : d < 0.5 ? L.reg6 : d < 0.8 ? L.reg5 : L.reg4);
  }
  p.rect(62, 8, 28, 36, L.y1).rect(64, 10, 18, 32, L.y2).hline(62, 8, 28, L.y3);
  p.rect(82, 12, 6, 28, L.glass).vline(83, 13, 26, L.cyanDark);
  p.rect(89, 12, 2, 4, L.w4).rect(89, 36, 2, 4, L.w4).rect(64, 14, 4, 4, L.amber);
  p.rect(58, 4, 4, 44, L.black);
  return p.outline(L.ink);
}

function rover() {
  const p = new Pixels(56, 38);
  for (const x of [8, 28, 48]) p.rect(x - 5, 0, 10, 6, L.black).rect(x - 5, 32, 10, 6, L.black).hline(x - 4, 2, 8, "#2a2e36").hline(x - 4, 35, 8, "#2a2e36");
  p.rect(2, 5, 52, 28, L.w2).rect(4, 7, 48, 24, L.w3).hline(4, 7, 48, L.w4).hline(4, 30, 48, L.w1);
  p.rect(8, 10, 22, 18, L.sol1).frame(8, 10, 22, 18, L.w1);
  for (let x = 10; x < 30; x += 4) p.vline(x, 11, 16, L.sol2);
  p.rect(34, 12, 12, 14, L.gold1).speckle(34, 12, 12, 14, [L.gold2, L.gold0], 0.3, seeded(3));
  p.rect(48, 12, 4, 14, L.glass).set(53, 14, L.w4).set(53, 23, L.w4);
  p.rect(40, 0, 2, 8, L.w1).ellipse(41, 0, 3, 1, L.w4);
  return p.outline(L.ink);
}

function shipHull() {
  const p = new Pixels(156, 88);
  const r = seeded(77);
  // Fuselagem em ângulo, com a ponta rasgada à direita.
  for (let y = 10; y < 74; y += 1) {
    const tear = 128 + Math.floor(Math.sin(y * 0.7) * 6 + r() * 8);
    const nose = Math.round(Math.abs(y - 42) * 0.9);
    for (let x = nose; x < tear; x += 1) {
      const band = y < 20 ? L.w4 : y < 36 ? L.w3 : y < 56 ? L.w2 : y < 66 ? L.w1 : L.w0;
      p.set(x, y, band);
    }
    for (let x = tear; x < tear + 4; x += 1) p.set(x, y, r() < 0.5 ? L.reg1 : L.amberDark);
  }
  for (let x = 30; x < 126; x += 16) for (let y = 12; y < 72; y += 1) p.tint(x, y, L.w1);
  p.hline(10, 44, 116, L.redDark).hline(10, 45, 116, L.red);
  for (let x = 36; x < 120; x += 11) p.rect(x, 26, 6, 5, L.black).set(x + 1, 26, L.glass);
  // Queimaduras e costelas expostas.
  p.speckle(70, 50, 56, 24, ["#1a1d24", "#2a2e36"], 0.3, r);
  for (let y = 16; y < 70; y += 7) p.hline(126, y, 14, L.w0).set(139, y, L.amber);
  p.rect(20, 74, 110, 8, L.reg1);
  return p.outline(L.ink);
}

function shipWing() {
  const p = new Pixels(100, 46);
  for (let y = 4; y < 40; y += 1) {
    const start = Math.round((40 - y) * 1.4);
    const end = 96 - Math.round(Math.abs(y - 22) * 0.6);
    p.hline(start, y, end - start, y < 14 ? L.w3 : y < 28 ? L.w2 : L.w1);
  }
  for (let x = 30; x < 96; x += 12) for (let y = 4; y < 40; y += 1) p.tint(x, y, L.w0);
  p.rect(70, 10, 16, 6, L.redDark).speckle(40, 24, 50, 14, ["#1a1d24"], 0.25, seeded(8));
  for (let y = 12; y < 36; y += 5) p.set(96 - Math.round(Math.abs(y - 22) * 0.6), y, L.amber);
  return p.outline(L.ink);
}

function engineWreck() {
  const p = new Pixels(60, 48);
  p.rect(4, 10, 30, 30, L.w1).rect(4, 10, 30, 6, L.w2).speckle(4, 16, 30, 24, ["#1a1d24", L.w0], 0.3, seeded(4));
  // Tubeira com interior escuro.
  p.ellipse(44, 25, 14, 18, L.w0).ellipse(45, 25, 11, 15, "#1a1d24").ellipse(46, 25, 7, 10, L.black);
  p.ring(44, 25, 14, 18, L.w2);
  p.set(48, 22, L.amber).set(50, 28, L.amberDark);
  return p.outline(L.ink);
}

function lunarDebris(seed) {
  const r = seeded(seed);
  const p = new Pixels(32, 20);
  for (let i = 0; i < 5; i += 1) {
    const x = 2 + Math.floor(r() * 20); const y = 3 + Math.floor(r() * 10);
    const w = 3 + Math.floor(r() * 7); const h = 2 + Math.floor(r() * 4);
    p.rect(x, y, w, h, [L.w2, L.w1, L.w3, L.reg5][Math.floor(r() * 4)]).hline(x, y, w, L.w4);
  }
  p.line(4, 16, 22, 10, L.w1);
  return p.outline(L.ink);
}

function boulder(w, h, seed) {
  const r = seeded(seed);
  const p = new Pixels(w + 4, h + 4);
  const cx = (w + 4) / 2; const cy = (h + 4) / 2;
  for (let y = 0; y < h + 4; y += 1) for (let x = 0; x < w + 4; x += 1) {
    const dx = (x - cx) / (w / 2); const dy = (y - cy) / (h / 2);
    const wobble = 1 + Math.sin(Math.atan2(dy, dx) * 5 + seed) * 0.08;
    const d = Math.hypot(dx, dy);
    if (d > wobble) continue;
    const light = -dx * 0.7 - dy * 0.9;
    p.set(x, y, light > 0.7 ? L.reg7 : light > 0.25 ? L.reg6 : light > -0.3 ? L.reg5 : light > -0.7 ? L.reg4 : L.reg3);
  }
  // Textura só dentro da rocha (tint não pinta fora do contorno).
  for (let y = 0; y < h + 4; y += 1) for (let x = 0; x < w + 4; x += 1) if (r() < 0.06) p.tint(x, y, r() < 0.5 ? L.reg3 : L.reg7);
  for (let i = 0; i < 3; i += 1) {
    const x = Math.floor(cx + (r() - 0.5) * w * 0.6); const y = Math.floor(cy + (r() - 0.3) * h * 0.5);
    const x1 = x + 3 + Math.floor(r() * 4); const y1 = y + 1 + Math.floor(r() * 2);
    for (let k = 0; k <= 6; k += 1) p.tint(Math.round(x + ((x1 - x) * k) / 6), Math.round(y + ((y1 - y) * k) / 6), L.reg3);
  }
  return p.outline(L.ink);
}

function rockCluster() {
  const p = new Pixels(44, 26);
  p.stamp(boulder(14, 10, 3), 2, 10).stamp(boulder(18, 13, 5), 14, 4).stamp(boulder(10, 8, 9), 30, 14);
  return p;
}

function batteryUnit() {
  const p = new Pixels(36, 32);
  p.rect(2, 4, 32, 10, L.w3).hline(2, 4, 32, L.w4).rect(2, 14, 32, 16, L.w1).hline(2, 29, 32, L.w0);
  for (let x = 6; x < 32; x += 6) p.rect(x, 7, 3, 4, L.w2);
  for (let x = 6; x < 30; x += 5) p.rect(x, 18, 3, 3, x % 2 ? L.green : L.cyan);
  p.rect(6, 23, 24, 4, L.black).rect(7, 24, 15, 2, L.green);
  return p.outline(L.ink);
}

function beacon() {
  const p = new Pixels(14, 34);
  p.ellipse(7, 31, 5, 2, L.w0).rect(6, 10, 2, 22, L.w1).vline(6, 10, 22, L.w3);
  p.rect(3, 3, 8, 8, L.amberDark).rect(4, 4, 6, 6, L.amber).set(5, 5, "#ffffff");
  p.rect(5, 0, 4, 3, L.w1);
  return p.outline(L.ink);
}

function supplyCrate() {
  const p = new Pixels(22, 22);
  p.rect(0, 0, 22, 9, L.w3).hline(0, 0, 22, L.w4).rect(0, 9, 22, 13, L.w2).hline(0, 21, 22, L.w0);
  p.rect(0, 12, 22, 3, L.amber).rect(8, 2, 6, 4, L.amber).set(10, 3, L.ink).set(11, 3, L.ink);
  p.vline(0, 0, 22, L.w4).vline(21, 0, 22, L.w1);
  return p.outline(L.ink);
}

function lunarAntenna() {
  const p = new Pixels(20, 64);
  p.ellipse(10, 60, 7, 2, L.w0);
  p.line(6, 60, 9, 8, L.w1).line(14, 60, 11, 8, L.w1);
  for (let y = 14; y < 58; y += 9) p.line(7, y + 9, 13, y, L.w0);
  p.ellipse(10, 12, 8, 4, L.w3).ellipse(10, 13, 5, 2, L.w2).rect(9, 0, 2, 10, L.w1).set(10, 0, L.red);
  return p.outline(L.ink);
}

export function buildLunarSprites() {
  const sprites = [];
  const add = (name, pixels, kind, extra = {}) => sprites.push({ name, pixels, meta: { kind, ...extra } });
  const prop = (name, pixels, extra = {}) => add(name, pixels, "prop", { ax: Math.floor(pixels.w / 2), ay: pixels.h - 2, ...extra });

  add("tile-regolith-a", regolith(101), "tile");
  add("tile-regolith-b", regolith(102), "tile");
  add("tile-regolith-c", regolith(103), "tile");
  add("tile-regolith-dust", regolith(104, true), "tile");
  add("tile-mare-a", mare(111), "tile");
  add("tile-mare-b", mare(112), "tile");
  add("tile-highland-a", highland(121), "tile");
  add("tile-highland-b", highland(122), "tile");
  add("tile-trail-a", trail(131), "tile");
  add("tile-trail-b", trail(132), "tile");
  add("tile-pad", padPlate(0), "tile");
  add("tile-pad-stripe", padPlate(1), "tile");
  add("tile-pad-light", padPlate(2), "tile");
  add("tile-ridge-a", ridge(141), "tile");
  add("tile-ridge-b", ridge(142), "tile");

  add("decal-crater-s", crater(9, 201), "decal");
  add("decal-crater-m", crater(18, 202), "decal");
  add("decal-crater-l", crater(34, 203), "decal");
  add("decal-crater-xl", crater(56, 204), "decal");
  add("decal-tracks", roverTracks(211), "decal");
  add("decal-tracks-b", roverTracks(212), "decal");
  add("decal-footprints", footprints(), "decal");
  add("decal-burn", landingBurn(), "decal");
  add("decal-ore", oreSpill(221), "decal");

  prop("habitat-dome", habitatDome());
  prop("habitat-module", habitatModule());
  prop("tube-h", tube(true));
  prop("tube-v", tube(false));
  prop("lander", lander());
  prop("solar-array", solarArray());
  prop("big-dish", bigDish());
  prop("drill-rig", drillRig());
  prop("conveyor", conveyor());
  prop("ore-pile", orePile());
  prop("ore-crystal", oreCrystal());
  prop("hauler", hauler());
  prop("hauler-v", hauler().rotate90());
  prop("rover", rover());
  prop("ship-hull", shipHull());
  prop("ship-wing", shipWing());
  prop("engine-wreck", engineWreck());
  prop("debris-white-a", lunarDebris(301));
  prop("debris-white-b", lunarDebris(302));
  prop("boulder-l", boulder(48, 34, 311));
  prop("boulder-m", boulder(30, 22, 312));
  prop("rock-s", boulder(14, 10, 313));
  prop("rock-cluster", rockCluster());
  prop("battery", batteryUnit());
  prop("beacon", beacon());
  prop("supply-crate", supplyCrate());
  prop("lunar-antenna", lunarAntenna());
  return sprites;
}
