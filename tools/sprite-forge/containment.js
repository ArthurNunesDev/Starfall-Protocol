// Sprites do Setor de Contenção: instalação militar e científica em órbita.
// Perspectiva 3/4 de cima, como os operadores: teto visível e fachada frontal.
// Cada pixel da arte vira 2 unidades no mundo do jogo.

import { Pixels, seeded } from "./pixel.js";

const C = Object.freeze({
  ink: "#0a111c",
  steel0: "#141e29", steel1: "#1c2a38", steel2: "#26384a", steel3: "#33495e", steel4: "#456178",
  steel5: "#5d7b93", steel6: "#86a3b8", steel7: "#c2d6e2",
  conc0: "#30363c", conc1: "#3a4148", conc2: "#444c54", conc3: "#4f5860", conc4: "#5c656d", conc5: "#737d86", conc6: "#8f9aa3",
  asph0: "#181c21", asph1: "#1f242a", asph2: "#262c33",
  olive0: "#232b1f", olive1: "#2f3a2a", olive2: "#45543a", olive3: "#5d6e48", olive4: "#7d8d5c", olive5: "#a3b07a",
  hazard: "#e3b341", hazardDark: "#a87a22", black: "#15171a",
  red0: "#5c1d24", red1: "#8f2a33", red2: "#c43c45", red3: "#ff6b6b",
  cyan0: "#0f3a4a", cyan1: "#1b6b85", cyan2: "#3bb6d6", cyan3: "#69e5f5", cyan4: "#c9fbff",
  glass0: "#173247", glass1: "#2a5d7a", glass2: "#4fa3c7", glass3: "#a8e4f5",
  toxic0: "#0f2a14", toxic1: "#1f6b2a", toxic2: "#3fbf4a", toxic3: "#7dff6a", toxic4: "#d4ffc9",
  orange: "#ff9a3c", orangeDark: "#b8611f", white: "#e8f1f5",
  wood0: "#3b2d1f", wood1: "#5a4430", wood2: "#7a5d40",
});

// ---------- Pisos (32 × 32) ----------

function deckPlate(seed, variant = 0) {
  const r = seeded(seed);
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, C.steel2);
  p.speckle(1, 1, 30, 30, [C.steel1, C.steel3], 0.05, r);
  if (variant === 1) {
    // Piso antiderrapante: relevos em diagonal.
    for (let y = 3; y < 30; y += 5) for (let x = 3 + (y % 2) * 2; x < 29; x += 5) {
      p.set(x, y, C.steel4).set(x + 1, y + 1, C.steel4).set(x + 1, y + 2, C.steel1);
    }
  }
  if (variant === 2) {
    // Desgaste: riscos e mancha de óleo.
    for (let i = 0; i < 6; i += 1) {
      const x = 3 + Math.floor(r() * 24); const y = 3 + Math.floor(r() * 24);
      p.line(x, y, x + 3 + Math.floor(r() * 5), y + Math.floor(r() * 3), C.steel3);
    }
    p.ellipse(20, 20, 4, 3, C.steel1).ellipse(19, 19, 2, 1, C.steel0);
  }
  p.hline(0, 0, 32, C.steel0).vline(0, 0, 32, C.steel0);
  p.hline(1, 1, 31, C.steel3).vline(1, 1, 31, C.steel3);
  p.hline(1, 31, 31, C.steel1).vline(31, 1, 31, C.steel1);
  for (const [x, y] of [[4, 4], [27, 4], [4, 27], [27, 27]]) p.set(x, y, C.steel5).set(x + 1, y + 1, C.steel0);
  return p;
}

function grate(seed, toxic = false) {
  const r = seeded(seed);
  const base = toxic ? "#0b1a10" : C.steel0;
  const bar = toxic ? "#1c3324" : C.steel3;
  const shine = toxic ? "#27452f" : C.steel4;
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, base);
  for (let i = 0; i < 32; i += 4) {
    p.vline(i, 0, 32, bar).hline(0, i, 32, bar);
    p.vline(i + 1, 0, 32, shine);
  }
  if (toxic) p.speckle(0, 0, 32, 32, [C.toxic1], 0.012, r);
  else p.speckle(0, 0, 32, 32, [C.steel1], 0.04, r);
  return p;
}

function concrete(seed, light = false, crack = false) {
  const r = seeded(seed);
  const [a, b, c, d] = light ? [C.conc3, C.conc4, C.conc2, C.conc5] : [C.conc1, C.conc2, C.conc0, C.conc3];
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, b);
  p.speckle(0, 0, 32, 32, [a, c, d], 0.16, r);
  p.hline(0, 31, 32, c).vline(31, 0, 32, c).hline(0, 0, 32, d);
  if (crack) {
    let x = 6 + Math.floor(r() * 8); let y = 4;
    while (y < 28) {
      p.set(x, y, C.conc0).set(x + 1, y, a);
      y += 1;
      x += Math.floor(r() * 3) - 1;
    }
  }
  return p;
}

function asphalt(seed, line = null) {
  const r = seeded(seed);
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, C.asph1);
  p.speckle(0, 0, 32, 32, [C.asph0, C.asph2, C.conc0], 0.22, r);
  if (line === "h") p.rect(4, 15, 14, 2, C.hazard).hline(4, 17, 14, C.hazardDark);
  if (line === "v") p.rect(15, 4, 2, 14, C.hazard).vline(17, 4, 14, C.hazardDark);
  if (line === "edge-n") p.hline(0, 1, 32, C.conc6).hline(0, 2, 32, C.conc4);
  if (line === "edge-s") p.hline(0, 29, 32, C.conc4).hline(0, 30, 32, C.conc6);
  if (line === "edge-w") p.vline(1, 0, 32, C.conc6).vline(2, 0, 32, C.conc4);
  if (line === "edge-e") p.vline(29, 0, 32, C.conc4).vline(30, 0, 32, C.conc6);
  return p;
}

function hazardTile(horizontal) {
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, C.conc2);
  if (horizontal) p.stripes(0, 10, 32, 12, C.hazard, C.black, 4).hline(0, 9, 32, C.conc0).hline(0, 22, 32, C.conc5);
  else p.stripes(10, 0, 12, 32, C.hazard, C.black, 4).vline(9, 0, 32, C.conc0).vline(22, 0, 32, C.conc5);
  return p;
}

function ventTile() {
  const p = deckPlate(77);
  p.rect(6, 8, 20, 16, C.steel0).frame(6, 8, 20, 16, C.steel4);
  for (let y = 10; y < 23; y += 3) p.hline(8, y, 16, C.steel3).hline(8, y + 1, 16, C.ink);
  return p;
}

// ---------- Decalques (sem contorno, ficam no chão) ----------

function crackDecal(seed) {
  const r = seeded(seed);
  const p = new Pixels(40, 28);
  let x = 2; let y = 14;
  while (x < 38) {
    p.set(x, y, "#0a0d10cc").set(x, y + 1, "#ffffff14");
    if (r() < 0.25) {
      let bx = x; let by = y;
      for (let i = 0; i < 6; i += 1) { by += r() < 0.5 ? -1 : 1; bx += 1; p.set(bx, by, "#0a0d10aa"); }
    }
    x += 1; y = Math.max(2, Math.min(25, y + Math.floor(r() * 3) - 1));
  }
  return p;
}

function stainDecal(seed, color, edge) {
  const r = seeded(seed);
  const p = new Pixels(36, 26);
  for (let i = 0; i < 7; i += 1) p.ellipse(8 + Math.floor(r() * 20), 7 + Math.floor(r() * 12), 3 + Math.floor(r() * 5), 2 + Math.floor(r() * 3), color);
  for (let i = 0; i < 10; i += 1) p.set(Math.floor(r() * 36), Math.floor(r() * 26), edge);
  return p;
}

function scorchDecal() {
  const r = seeded(91);
  const p = new Pixels(40, 30);
  p.ellipse(20, 15, 17, 12, "#0a0a0a66").ellipse(20, 15, 11, 8, "#0a0a0a99").ellipse(20, 15, 5, 4, "#050505cc");
  for (let i = 0; i < 18; i += 1) { const a = r() * Math.PI * 2; p.set(20 + Math.cos(a) * (12 + r() * 6), 15 + Math.sin(a) * (9 + r() * 4), "#0a0a0a88"); }
  return p;
}

function tireDecal() {
  const p = new Pixels(56, 16);
  for (let x = 0; x < 56; x += 1) {
    const y = 4 + Math.round(Math.sin(x / 10) * 1.5);
    if (x % 3 !== 0) { p.set(x, y, "#0a0c0e88").set(x, y + 7, "#0a0c0e88"); }
  }
  return p;
}

function arrowDecal() {
  const p = new Pixels(24, 32);
  p.rect(9, 12, 6, 18, "#e8f1f5aa");
  for (let i = 0; i < 10; i += 1) p.hline(12 - i, 2 + i, i * 2 + 1, "#e8f1f5aa");
  return p;
}

function helipad() {
  const p = new Pixels(96, 96);
  p.ellipse(48, 48, 46, 46, C.conc2).ring(48, 48, 46, 46, C.conc0);
  p.ring(48, 48, 41, 41, C.hazard).ring(48, 48, 40, 40, C.hazard).ring(48, 48, 39, 39, C.hazardDark);
  p.ring(48, 48, 33, 33, C.white + "55");
  // "H" central.
  p.rect(32, 28, 7, 40, C.white).rect(57, 28, 7, 40, C.white).rect(32, 44, 32, 7, C.white);
  p.hline(32, 67, 7, C.conc6).hline(57, 67, 7, C.conc6).hline(39, 50, 18, C.conc6);
  for (let a = 0; a < 8; a += 1) {
    const angle = (a / 8) * Math.PI * 2;
    p.rect(48 + Math.cos(angle) * 44 - 1, 48 + Math.sin(angle) * 44 - 1, 3, 3, C.cyan3);
  }
  return p;
}

function cableDecal() {
  const p = new Pixels(64, 10);
  for (let x = 0; x < 64; x += 1) {
    const y = 4 + Math.round(Math.sin(x / 6) * 2);
    p.set(x, y, C.ink).set(x, y + 1, C.steel1).set(x, y + 2, C.ink);
  }
  return p;
}

// ---------- Estruturas ----------

// Caixa em perspectiva 3/4: teto (top) e fachada (front).
function box(p, x, y, w, roofH, frontH, roof, front) {
  p.rect(x, y, w, roofH, roof.base);
  p.hline(x, y, w, roof.light).vline(x, y, roofH, roof.light);
  p.hline(x, y + roofH - 1, w, roof.dark).vline(x + w - 1, y, roofH, roof.dark);
  p.rect(x, y + roofH, w, frontH, front.base);
  p.hline(x, y + roofH, w, front.light);
  p.hline(x, y + roofH + frontH - 1, w, front.dark);
  return p;
}

function windowStrip(p, x, y, count, width, height, gap, lit = true) {
  for (let i = 0; i < count; i += 1) {
    const wx = x + i * (width + gap);
    p.rect(wx, y, width, height, lit ? C.cyan2 : C.glass0).frame(wx, y, width, height, C.ink);
    if (lit) { p.hline(wx + 1, y + 1, width - 2, C.cyan4).set(wx + 1, y + 2, C.cyan3); p.hline(wx + 1, y + height - 2, width - 2, C.cyan1); }
  }
  return p;
}

function vent(p, x, y, w = 10, h = 8) {
  p.rect(x, y, w, h, C.steel3).frame(x, y, w, h, C.steel1);
  for (let j = y + 2; j < y + h - 1; j += 2) p.hline(x + 2, j, w - 4, C.steel0);
  p.hline(x, y, w, C.steel5);
  return p;
}

function fanUnit(p, cx, cy, r) {
  p.rect(cx - r - 2, cy - r - 2, r * 2 + 5, r * 2 + 5, C.steel4).frame(cx - r - 2, cy - r - 2, r * 2 + 5, r * 2 + 5, C.steel1);
  p.ellipse(cx, cy, r, r, C.steel0);
  p.line(cx - r + 1, cy, cx + r - 1, cy, C.steel5).line(cx, cy - r + 1, cx, cy + r - 1, C.steel5);
  p.set(cx, cy, C.steel7);
  return p;
}

function researchLab() {
  const p = new Pixels(112, 84);
  box(p, 0, 0, 112, 54, 28,
    { base: C.steel5, light: C.steel6, dark: C.steel3 },
    { base: C.steel4, light: C.steel6, dark: C.steel2 });
  // Telhado: painéis, claraboia, ventiladores e antena.
  for (let x = 14; x < 110; x += 16) p.vline(x, 2, 50, C.steel4);
  p.rect(10, 8, 40, 12, C.glass1).frame(10, 8, 40, 12, C.steel2);
  for (let x = 12; x < 48; x += 6) p.rect(x, 10, 4, 8, C.glass2).set(x, 10, C.glass3);
  fanUnit(p, 70, 18, 6);
  fanUnit(p, 92, 18, 6);
  vent(p, 62, 36, 14, 10);
  vent(p, 84, 36, 14, 10);
  p.rect(14, 30, 30, 16, C.steel3).frame(14, 30, 30, 16, C.steel2);
  for (let x = 16; x < 43; x += 3) p.vline(x, 32, 12, C.steel2);
  p.rect(102, 4, 2, 10, C.steel1).set(102, 3, C.red3);
  // Fachada: faixa de identificação, janelas iluminadas e porta.
  p.rect(0, 55, 112, 3, C.cyan1).hline(0, 55, 112, C.cyan2);
  windowStrip(p, 6, 60, 4, 9, 9, 3);
  windowStrip(p, 70, 60, 3, 9, 9, 3);
  p.rect(50, 59, 14, 23, C.steel1).rect(51, 60, 6, 21, C.glass1).rect(57, 60, 6, 21, C.glass1);
  p.vline(57, 60, 21, C.ink).vline(52, 61, 18, C.glass3).vline(58, 61, 18, C.glass2);
  p.rect(47, 58, 20, 2, C.cyan3);
  // Placa com o símbolo do laboratório.
  p.rect(100, 62, 8, 8, C.white).frame(100, 62, 8, 8, C.ink).ellipse(104, 66, 2, 2, C.cyan1);
  return p.outline(C.ink);
}

function quarantineBlock() {
  const p = new Pixels(96, 84);
  box(p, 0, 0, 96, 52, 30,
    { base: C.conc4, light: C.conc6, dark: C.conc2 },
    { base: C.conc3, light: C.conc5, dark: C.conc1 });
  // Telhado: filtros de ar, faixa de perigo e sirenes.
  p.stripes(0, 0, 96, 4, C.hazard, C.black, 3);
  for (const x of [8, 36, 64]) {
    p.rect(x, 12, 22, 22, C.steel3).frame(x, 12, 22, 22, C.steel1);
    p.ellipse(x + 11, 23, 8, 8, C.steel1).ellipse(x + 11, 23, 5, 5, C.toxic1).ellipse(x + 11, 23, 2, 2, C.toxic2);
  }
  p.rect(6, 40, 84, 6, C.conc2).hline(6, 40, 84, C.conc1);
  for (const x of [4, 88]) p.rect(x, 6, 4, 4, C.red2).set(x + 1, 6, C.red3);
  // Fachada: faixas vermelhas, eclusa listrada e visores.
  p.rect(0, 53, 96, 4, C.red1).hline(0, 53, 96, C.red2);
  p.rect(36, 58, 24, 24, C.steel2).frame(36, 58, 24, 24, C.ink);
  p.stripes(38, 60, 20, 20, C.hazard, C.black, 3);
  p.rect(43, 62, 10, 6, C.toxic1).frame(43, 62, 10, 6, C.ink).hline(44, 63, 8, C.toxic3);
  p.vline(47, 69, 11, C.ink).vline(48, 69, 11, C.ink);
  for (const x of [8, 66]) {
    p.rect(x, 62, 18, 7, C.toxic1).frame(x, 62, 18, 7, C.ink).hline(x + 1, 63, 16, C.toxic3).hline(x + 1, 67, 16, C.toxic0);
  }
  // Símbolo de risco biológico simplificado.
  p.rect(14, 72, 9, 8, C.hazard).frame(14, 72, 9, 8, C.ink).ellipse(18, 76, 2, 2, C.black);
  p.rect(73, 72, 9, 8, C.hazard).frame(73, 72, 9, 8, C.ink).ellipse(77, 76, 2, 2, C.black);
  return p.outline(C.ink);
}

function hangar() {
  const p = new Pixels(136, 100);
  // Telhado em arco: nervuras com degradê lateral simulando curvatura.
  const shades = [C.olive1, C.olive2, C.olive3, C.olive4, C.olive3, C.olive2, C.olive1];
  for (let x = 0; x < 136; x += 1) {
    const band = shades[Math.min(shades.length - 1, Math.floor((x / 136) * shades.length))];
    p.vline(x, 0, 64, band);
  }
  for (let y = 4; y < 62; y += 8) p.hline(0, y, 136, C.olive0).hline(0, y + 1, 136, C.olive5 + "40");
  p.rect(60, 6, 16, 52, C.olive3).frame(60, 6, 16, 52, C.olive1);
  for (let y = 10; y < 56; y += 6) p.rect(63, y, 10, 3, C.glass1).hline(63, y, 10, C.glass2);
  // Fachada com portão aberto, interior escuro e faixa de perigo no piso.
  p.rect(0, 64, 136, 34, C.olive1).hline(0, 64, 136, C.olive4).hline(0, 65, 136, C.olive3);
  p.rect(20, 68, 96, 30, C.ink).rect(22, 70, 92, 28, C.steel0);
  for (let x = 24; x < 114; x += 12) p.vline(x, 70, 28, C.steel1);
  p.rect(30, 84, 30, 12, C.olive2).frame(30, 84, 30, 12, C.olive0).rect(34, 86, 8, 4, C.glass1);
  p.stripes(20, 95, 96, 3, C.hazard, C.black, 3);
  p.rect(18, 66, 4, 32, C.olive3).rect(114, 66, 4, 32, C.olive3);
  for (const x of [6, 124]) p.rect(x, 70, 6, 6, C.hazard).frame(x, 70, 6, 6, C.ink);
  p.rect(40, 66, 56, 4, C.olive0).hline(44, 67, 48, C.hazard);
  return p.outline(C.ink);
}

function commandBunker() {
  const p = new Pixels(104, 76);
  box(p, 0, 6, 104, 46, 22,
    { base: C.conc3, light: C.conc5, dark: C.conc1 },
    { base: C.conc2, light: C.conc4, dark: C.conc0 });
  // Rede de camuflagem e equipamentos no teto.
  const r = seeded(44);
  for (let i = 0; i < 260; i += 1) {
    const x = 4 + Math.floor(r() * 60); const y = 10 + Math.floor(r() * 36);
    p.set(x, y, [C.olive1, C.olive2, C.olive3][Math.floor(r() * 3)]);
  }
  p.rect(70, 14, 26, 18, C.steel3).frame(70, 14, 26, 18, C.steel1);
  windowStrip(p, 73, 17, 3, 6, 5, 2);
  p.rect(74, 36, 18, 8, C.olive2).frame(74, 36, 18, 8, C.olive0);
  p.rect(84, 0, 2, 14, C.steel1).rect(80, 2, 10, 1, C.steel4).set(85, 0, C.red3);
  // Fachada: seteiras com luz âmbar e portão blindado.
  p.rect(0, 52, 104, 3, C.olive2);
  for (const x of [8, 26, 68, 86]) p.rect(x, 58, 12, 4, C.ink).hline(x + 1, 59, 10, C.orange);
  p.rect(44, 56, 16, 18, C.steel2).frame(44, 56, 16, 18, C.ink).vline(51, 57, 16, C.steel1).vline(52, 57, 16, C.steel4);
  p.rect(46, 64, 3, 2, C.hazard).rect(55, 64, 3, 2, C.hazard);
  // Sacos de areia na base.
  for (let x = 0; x < 104; x += 8) if (x < 40 || x > 60) p.ellipse(x + 4, 72, 4, 2, C.olive3).hline(x + 1, 71, 6, C.olive4);
  return p.outline(C.ink);
}

function watchtower() {
  const p = new Pixels(40, 72);
  // Pernas e travamentos.
  p.line(8, 70, 12, 30, C.steel2).line(9, 70, 13, 30, C.steel3);
  p.line(31, 70, 27, 30, C.steel2).line(30, 70, 26, 30, C.steel3);
  p.line(11, 40, 28, 58, C.steel2).line(28, 40, 11, 58, C.steel2);
  p.line(12, 56, 27, 56, C.steel1);
  // Cabine.
  box(p, 4, 6, 32, 10, 16,
    { base: C.olive3, light: C.olive4, dark: C.olive1 },
    { base: C.olive2, light: C.olive4, dark: C.olive0 });
  p.rect(2, 4, 36, 3, C.olive1).hline(2, 4, 36, C.olive4);
  windowStrip(p, 7, 19, 3, 7, 5, 2);
  // Holofote no topo.
  p.rect(16, 0, 8, 6, C.steel4).frame(16, 0, 8, 6, C.steel1).rect(18, 1, 4, 2, C.white);
  return p.outline(C.ink);
}

function containmentPod(broken = false) {
  const p = new Pixels(28, 50);
  // Base, cilindro de vidro e tampa com cabos.
  p.ellipse(14, 44, 13, 4, C.steel2).rect(1, 40, 27, 4, C.steel3).ellipse(14, 40, 13, 4, C.steel4);
  p.rect(4, 10, 21, 30, broken ? C.glass0 : C.toxic1);
  if (!broken) {
    p.rect(4, 10, 21, 30, C.toxic1).dither(4, 10, 21, 30, C.toxic2, 0);
    p.rect(9, 18, 10, 16, C.toxic0).ellipse(14, 16, 4, 4, C.toxic0).rect(7, 22, 3, 8, C.toxic0).rect(19, 22, 3, 8, C.toxic0);
    p.set(12, 15, C.toxic3).set(16, 15, C.toxic3);
    for (const [x, y] of [[6, 30], [21, 24], [8, 14], [19, 36]]) p.set(x, y, C.toxic4);
  } else {
    p.speckle(4, 10, 21, 30, [C.glass1], 0.25, seeded(5));
    p.rect(4, 34, 21, 6, C.toxic1).hline(4, 34, 21, C.toxic2);
    p.line(8, 12, 14, 24, C.glass3).line(14, 24, 11, 32, C.glass3).line(14, 24, 21, 20, C.glass3);
  }
  p.vline(5, 11, 28, broken ? C.glass2 : C.toxic3).vline(6, 11, 28, broken ? C.glass1 : C.toxic2);
  p.vline(23, 11, 28, broken ? C.glass1 : C.toxic1);
  p.ellipse(14, 9, 12, 4, C.steel4).rect(2, 6, 25, 4, C.steel3).ellipse(14, 6, 12, 4, C.steel5);
  p.rect(12, 0, 4, 6, C.steel2).set(13, 1, broken ? C.red3 : C.toxic3);
  return p.outline(C.ink);
}

function fuelTank() {
  const p = new Pixels(52, 40);
  p.rect(6, 30, 4, 8, C.steel2).rect(42, 30, 4, 8, C.steel2);
  p.rect(4, 10, 44, 22, C.white).ellipse(4, 21, 4, 11, C.conc6).ellipse(48, 21, 4, 11, C.white);
  p.hline(4, 11, 44, "#ffffff").hline(4, 13, 44, C.white).rect(4, 26, 44, 6, C.conc5).hline(4, 31, 44, C.conc4);
  p.rect(4, 18, 44, 4, C.red2).hline(4, 18, 44, C.red3);
  p.rect(22, 4, 8, 7, C.steel4).frame(22, 4, 8, 7, C.steel1).rect(24, 2, 4, 2, C.steel5);
  p.rect(36, 24, 8, 6, C.hazard).frame(36, 24, 8, 6, C.ink).set(40, 26, C.black).set(40, 27, C.black);
  return p.outline(C.ink);
}

function generator() {
  const p = new Pixels(44, 34);
  box(p, 0, 2, 44, 14, 16,
    { base: C.olive3, light: C.olive4, dark: C.olive1 },
    { base: C.olive2, light: C.olive4, dark: C.olive0 });
  vent(p, 4, 5, 16, 8);
  p.rect(26, 4, 14, 8, C.steel2).rect(30, 0, 4, 5, C.steel1);
  for (let x = 4; x < 24; x += 3) p.vline(x, 19, 10, C.olive0);
  p.rect(28, 19, 12, 10, C.hazard).frame(28, 19, 12, 10, C.ink).line(31, 21, 35, 24, C.black).line(35, 24, 32, 27, C.black);
  p.set(41, 20, C.toxic3);
  return p.outline(C.ink);
}

function radarDish() {
  const p = new Pixels(48, 52);
  p.rect(18, 38, 12, 12, C.conc3).frame(18, 38, 12, 12, C.conc1).rect(22, 26, 4, 14, C.steel3);
  p.ellipse(24, 20, 21, 15, C.steel6).ellipse(24, 21, 18, 12, C.steel5).ellipse(24, 22, 13, 8, C.steel4);
  p.ring(24, 20, 21, 15, C.steel3);
  p.line(24, 22, 24, 8, C.steel2).line(10, 18, 24, 8, C.steel3).line(38, 18, 24, 8, C.steel3);
  p.rect(22, 5, 5, 4, C.steel1).set(24, 6, C.red3);
  return p.outline(C.ink);
}

function serverRack() {
  const p = new Pixels(22, 34);
  box(p, 0, 0, 22, 6, 28,
    { base: C.steel3, light: C.steel5, dark: C.steel1 },
    { base: C.steel1, light: C.steel4, dark: C.steel0 });
  for (let y = 9; y < 32; y += 4) {
    p.hline(2, y, 18, C.steel0).set(4, y + 1, C.cyan3).set(6, y + 1, y % 8 === 1 ? C.toxic3 : C.cyan1).set(16, y + 1, C.steel4);
  }
  return p.outline(C.ink);
}

function floodlight() {
  const p = new Pixels(16, 38);
  p.ellipse(8, 35, 6, 2, C.steel2).rect(7, 10, 2, 25, C.steel3).vline(7, 10, 25, C.steel5);
  p.rect(1, 2, 14, 9, C.steel2).frame(1, 2, 14, 9, C.steel1).rect(3, 4, 10, 5, C.white).hline(3, 4, 10, "#ffffff");
  p.rect(6, 0, 4, 2, C.steel1);
  return p.outline(C.ink);
}

function antenna() {
  const p = new Pixels(16, 56);
  p.ellipse(8, 52, 6, 2, C.conc2);
  p.line(4, 52, 7, 4, C.steel3).line(12, 52, 9, 4, C.steel3);
  for (let y = 10; y < 50; y += 8) p.line(5, y + 8, 11, y, C.steel2);
  p.rect(6, 0, 4, 4, C.steel4).set(7, 1, C.red3).set(8, 1, C.red3);
  p.hline(2, 20, 12, C.steel4).hline(3, 34, 10, C.steel4);
  return p.outline(C.ink);
}

// ---------- Veículos ----------

function apc() {
  const p = new Pixels(72, 44);
  for (const x of [8, 22, 46, 60]) p.rect(x - 4, 0, 10, 6, C.ink).rect(x - 4, 38, 10, 6, C.ink).hline(x - 3, 2, 8, C.steel1).hline(x - 3, 41, 8, C.steel1);
  p.rect(2, 5, 68, 34, C.olive2).rect(4, 7, 64, 30, C.olive3);
  p.hline(4, 7, 64, C.olive4).hline(4, 36, 64, C.olive1);
  p.rect(56, 9, 12, 26, C.olive2).line(56, 9, 68, 12, C.olive4).rect(60, 14, 6, 6, C.glass1).rect(60, 24, 6, 6, C.glass1);
  // Torre giratória com canhão.
  p.ellipse(30, 22, 11, 10, C.olive1).ellipse(30, 21, 9, 8, C.olive4).ellipse(30, 21, 5, 4, C.olive3);
  p.rect(38, 20, 26, 3, C.steel2).hline(38, 20, 26, C.steel4).rect(62, 19, 4, 5, C.steel1);
  p.rect(8, 10, 10, 8, C.olive1).rect(8, 26, 10, 8, C.olive1).set(10, 12, C.hazard).set(10, 28, C.hazard);
  p.rect(2, 14, 3, 16, C.olive1);
  return p.outline(C.ink);
}

function truck() {
  const p = new Pixels(80, 40);
  for (const x of [10, 24, 62]) p.rect(x - 5, 0, 11, 5, C.ink).rect(x - 5, 35, 11, 5, C.ink);
  // Carroceria com lona.
  p.rect(2, 4, 52, 32, C.olive2).rect(4, 6, 48, 28, C.olive3);
  for (let x = 8; x < 52; x += 8) p.vline(x, 6, 28, C.olive2).vline(x + 1, 6, 28, C.olive4);
  p.hline(4, 6, 48, C.olive5).hline(4, 33, 48, C.olive1);
  // Cabine.
  p.rect(56, 5, 22, 30, C.olive2).rect(58, 7, 14, 26, C.olive3).rect(70, 8, 7, 24, C.glass1).vline(71, 9, 22, C.glass2);
  p.rect(77, 9, 2, 4, C.hazard).rect(77, 27, 2, 4, C.hazard);
  p.rect(54, 4, 2, 32, C.olive0);
  return p.outline(C.ink);
}

function jeep() {
  const p = new Pixels(46, 28);
  for (const x of [9, 35]) p.rect(x - 4, 0, 9, 4, C.ink).rect(x - 4, 24, 9, 4, C.ink);
  p.rect(2, 3, 42, 22, C.olive3).hline(2, 3, 42, C.olive4).hline(2, 24, 42, C.olive1);
  p.rect(6, 6, 18, 16, C.olive1).rect(8, 8, 6, 5, C.steel1).rect(8, 15, 6, 5, C.steel1).rect(16, 8, 6, 12, C.olive2);
  p.rect(26, 5, 3, 18, C.glass1).vline(27, 6, 16, C.glass2);
  p.rect(30, 6, 12, 16, C.olive4).hline(30, 14, 12, C.olive2).rect(42, 6, 2, 3, C.white).rect(42, 19, 2, 3, C.white);
  p.rect(10, 0, 2, 3, C.steel2);
  return p.outline(C.ink);
}

// ---------- Adereços ----------

function crate(metal = false) {
  const p = new Pixels(18, 18);
  const [a, b, c, d] = metal ? [C.steel1, C.steel3, C.steel4, C.steel5] : [C.wood0, C.wood1, C.olive3, C.olive4];
  box(p, 0, 0, 18, 8, 10, { base: c, light: d, dark: b }, { base: b, light: c, dark: a });
  p.line(1, 9, 16, 16, a).line(16, 9, 1, 16, a);
  if (!metal) p.rect(6, 2, 6, 3, C.olive1).set(8, 3, C.olive5);
  else p.rect(5, 2, 8, 3, C.hazard).hline(5, 3, 8, C.black);
  return p.outline(C.ink);
}

function crateStack() {
  const p = new Pixels(36, 30);
  p.stamp(crate(), 0, 12).stamp(crate(), 17, 12).stamp(crate(true), 8, 0);
  return p;
}

function barrel(kind) {
  const colors = {
    steel: [C.steel2, C.steel4, C.steel5], toxic: [C.toxic1, C.toxic2, C.toxic3], red: [C.red1, C.red2, C.red3],
  }[kind];
  const p = new Pixels(14, 18);
  p.rect(1, 3, 12, 13, colors[1]).ellipse(7, 16, 6, 2, colors[0]).ellipse(7, 3, 6, 2, colors[2]).ellipse(7, 3, 4, 1, colors[0]);
  p.hline(1, 7, 12, colors[0]).hline(1, 12, 12, colors[0]).vline(3, 4, 11, colors[2]);
  if (kind === "toxic") p.rect(5, 8, 4, 3, C.black).set(6, 9, C.toxic3);
  if (kind === "red") p.rect(5, 8, 4, 3, C.white).set(6, 9, C.red1);
  return p.outline(C.ink);
}

function sandbags() {
  const p = new Pixels(36, 16);
  for (let row = 0; row < 2; row += 1) {
    for (let x = row * 4; x < 32; x += 8) {
      const y = row === 0 ? 10 : 5;
      p.ellipse(x + 4, y, 4, 3, C.olive3).hline(x + 1, y - 2, 6, C.olive5).hline(x + 1, y + 2, 6, C.olive1);
    }
  }
  return p.outline(C.ink);
}

function jerseyBarrier() {
  const p = new Pixels(36, 16);
  box(p, 0, 2, 36, 5, 9, { base: C.conc5, light: C.conc6, dark: C.conc3 }, { base: C.conc4, light: C.conc5, dark: C.conc2 });
  p.stripes(2, 9, 32, 4, C.hazard, C.black, 3);
  return p.outline(C.ink);
}

function fence() {
  const p = new Pixels(64, 24);
  for (const x of [1, 31, 61]) p.rect(x, 2, 2, 21, C.steel4).set(x, 2, C.steel6);
  for (let x = 3; x < 61; x += 1) for (let y = 4; y < 20; y += 1) if ((x + y) % 4 === 0 || (x - y + 64) % 4 === 0) p.set(x, y, C.steel3 + "cc");
  p.hline(1, 3, 62, C.steel5).hline(1, 20, 62, C.steel2);
  for (let x = 3; x < 61; x += 3) p.set(x, 1, C.steel5);
  p.rect(26, 9, 10, 7, C.hazard).frame(26, 9, 10, 7, C.ink).set(30, 11, C.black).set(31, 11, C.black).set(30, 13, C.black);
  return p.outline(C.ink);
}

// Cerca no sentido norte-sul: na vista 3/4 aparece quase de perfil.
function fenceVertical() {
  const p = new Pixels(10, 72);
  for (const y of [4, 36, 68]) p.rect(3, y - 4, 4, 6, C.steel4).hline(3, y - 4, 4, C.steel6).ellipse(5, y + 2, 3, 1, C.steel1);
  for (let y = 4; y < 68; y += 1) {
    p.set(4, y, (y % 3 === 0) ? C.steel4 : C.steel3 + "cc").set(5, y, (y % 3 === 1) ? C.steel5 : C.steel2 + "cc");
  }
  p.vline(3, 0, 68, C.steel5);
  for (let y = 2; y < 66; y += 3) p.set(6, y, C.steel5);
  return p.outline(C.ink);
}

function warningSign(kind) {
  const p = new Pixels(16, 24);
  p.rect(7, 12, 2, 11, C.steel3);
  if (kind === "bio") {
    p.rect(1, 1, 14, 12, C.hazard).frame(1, 1, 14, 12, C.ink);
    p.ellipse(8, 7, 3, 3, C.black).ellipse(8, 7, 1, 1, C.hazard).set(4, 4, C.black).set(12, 4, C.black).set(8, 11, C.black);
  } else {
    for (let i = 0; i < 12; i += 1) p.hline(8 - Math.ceil(i / 2), 1 + i, Math.ceil(i / 2) * 2, C.hazard);
    p.vline(8, 4, 5, C.black).set(8, 10, C.black);
  }
  return p.outline(C.ink);
}

function cone() {
  const p = new Pixels(12, 14);
  p.rect(1, 11, 10, 3, C.orangeDark);
  for (let i = 0; i < 10; i += 1) p.hline(6 - Math.ceil(i / 3), 1 + i, Math.ceil(i / 3) * 2 || 1, i % 4 === 2 ? C.white : C.orange);
  return p.outline(C.ink);
}

function debris(seed) {
  const r = seeded(seed);
  const p = new Pixels(28, 18);
  for (let i = 0; i < 5; i += 1) {
    const x = 2 + Math.floor(r() * 18); const y = 3 + Math.floor(r() * 10);
    p.rect(x, y, 3 + Math.floor(r() * 6), 2 + Math.floor(r() * 3), [C.steel3, C.steel4, C.conc4, C.red1][Math.floor(r() * 4)]);
  }
  p.line(3, 14, 18, 9, C.steel5);
  return p.outline(C.ink);
}

function cableSpool() {
  const p = new Pixels(18, 18);
  p.ellipse(9, 9, 8, 8, C.wood1).ellipse(9, 9, 6, 6, C.ink).ellipse(9, 9, 5, 5, C.steel2);
  for (let a = 0; a < 6; a += 1) p.ring(9, 9, 5 - (a % 3), 5 - (a % 3), a % 2 ? C.orange : C.orangeDark);
  p.ellipse(9, 9, 2, 2, C.wood2);
  return p.outline(C.ink);
}

function consoleDesk() {
  const p = new Pixels(30, 22);
  box(p, 0, 0, 30, 10, 12, { base: C.steel3, light: C.steel5, dark: C.steel1 }, { base: C.steel2, light: C.steel4, dark: C.steel0 });
  p.rect(3, 2, 10, 6, C.cyan1).hline(4, 3, 8, C.cyan3).rect(16, 2, 10, 6, C.toxic1).hline(17, 3, 8, C.toxic3);
  for (let x = 3; x < 27; x += 3) p.set(x, 14, x % 2 ? C.red3 : C.hazard);
  return p.outline(C.ink);
}

// Lista completa. "kind" decide como o jogo usa cada sprite:
// tile (piso 32×32), decal (no chão, sem sombra) e prop (objeto com sombra e base).
export function buildContainmentSprites() {
  const sprites = [];
  const add = (name, pixels, kind, extra = {}) => sprites.push({ name, pixels, meta: { kind, ...extra } });
  const prop = (name, pixels, extra = {}) => add(name, pixels, "prop", { ax: Math.floor(pixels.w / 2), ay: pixels.h - 2, ...extra });

  add("tile-deck-a", deckPlate(11, 0), "tile");
  add("tile-deck-b", deckPlate(12, 1), "tile");
  add("tile-deck-worn", deckPlate(13, 2), "tile");
  add("tile-grate", grate(21), "tile");
  add("tile-grate-toxic", grate(22, true), "tile");
  add("tile-concrete", concrete(31), "tile");
  add("tile-concrete-crack", concrete(32, false, true), "tile");
  add("tile-concrete-light", concrete(33, true), "tile");
  add("tile-concrete-light-crack", concrete(34, true, true), "tile");
  add("tile-asphalt", asphalt(41), "tile");
  add("tile-asphalt-b", asphalt(42), "tile");
  add("tile-asphalt-line-h", asphalt(43, "h"), "tile");
  add("tile-asphalt-line-v", asphalt(44, "v"), "tile");
  for (const edge of ["n", "s", "w", "e"]) add(`tile-asphalt-edge-${edge}`, asphalt(45, `edge-${edge}`), "tile");
  add("tile-hazard-h", hazardTile(true), "tile");
  add("tile-hazard-v", hazardTile(false), "tile");
  add("tile-vent", ventTile(), "tile");

  add("decal-crack-a", crackDecal(51), "decal");
  add("decal-crack-b", crackDecal(52), "decal");
  add("decal-oil", stainDecal(53, "#05070acc", "#05070a88"), "decal");
  add("decal-acid", stainDecal(54, "#3fbf4a77", "#7dff6a99"), "decal");
  add("decal-scorch", scorchDecal(), "decal");
  add("decal-tires", tireDecal(), "decal");
  add("decal-arrow", arrowDecal(), "decal");
  add("decal-helipad", helipad(), "decal");
  add("decal-cable", cableDecal(), "decal");

  prop("research-lab", researchLab(), { footprint: 52 });
  prop("quarantine-block", quarantineBlock(), { footprint: 46 });
  prop("hangar", hangar(), { footprint: 64 });
  prop("command-bunker", commandBunker(), { footprint: 50 });
  prop("watchtower", watchtower(), { footprint: 14 });
  prop("pod", containmentPod(false), { footprint: 12 });
  prop("pod-broken", containmentPod(true), { footprint: 12 });
  prop("fuel-tank", fuelTank(), { footprint: 22 });
  prop("generator", generator(), { footprint: 20 });
  prop("radar-dish", radarDish(), { footprint: 16 });
  prop("server-rack", serverRack(), { footprint: 10 });
  prop("floodlight", floodlight(), { footprint: 4 });
  prop("antenna", antenna(), { footprint: 6 });
  prop("apc", apc(), { footprint: 30 });
  prop("apc-v", apc().rotate90(), { footprint: 20 });
  prop("truck", truck(), { footprint: 34 });
  prop("truck-v", truck().rotate90(), { footprint: 18 });
  prop("jeep", jeep(), { footprint: 20 });
  prop("crate", crate(), { footprint: 8 });
  prop("crate-metal", crate(true), { footprint: 8 });
  prop("crate-stack", crateStack(), { footprint: 16 });
  prop("barrel", barrel("steel"), { footprint: 6 });
  prop("barrel-toxic", barrel("toxic"), { footprint: 6 });
  prop("barrel-red", barrel("red"), { footprint: 6 });
  prop("sandbags", sandbags(), { footprint: 16 });
  prop("barrier", jerseyBarrier(), { footprint: 16 });
  prop("fence-h", fence(), { footprint: 30 });
  prop("fence-v", fenceVertical(), { footprint: 6 });
  prop("sign-bio", warningSign("bio"), { footprint: 4 });
  prop("sign-warning", warningSign("warning"), { footprint: 4 });
  prop("cone", cone(), { footprint: 4 });
  prop("debris-a", debris(61), { footprint: 10 });
  prop("debris-b", debris(62), { footprint: 10 });
  prop("cable-spool", cableSpool(), { footprint: 8 });
  prop("console", consoleDesk(), { footprint: 14 });
  return sprites;
}
