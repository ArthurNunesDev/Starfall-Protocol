// Sprites da Forja Magmática: complexo industrial sobre rocha vulcânica, com
// rios de magma, fornalhas e chaminés. A luz vem mais do magma (laranja) do
// que do céu; o metal pega reflexo quente por baixo.
// Cada pixel da arte vira 2 unidades no mundo do jogo.

import { Pixels, seeded, shadedBlob, glowDot } from "./pixel.js";

const M = Object.freeze({
  ink: "#070303",
  bas0: "#0f0b0b", bas1: "#171111", bas2: "#201817", bas3: "#2b201e", bas4: "#382a27", bas5: "#4a3833",
  ash0: "#262321", ash1: "#33302d", ash2: "#423e3a", ash3: "#55504b",
  lava0: "#5a0f08", lava1: "#9c2410", lava2: "#e0501a", lava3: "#ff8a2a", lava4: "#ffc861", lava5: "#fff3c4",
  crust0: "#1c0d0a", crust1: "#2e1510", crust2: "#46201a",
  steel0: "#1c1a1c", steel1: "#2c2a2d", steel2: "#403c40", steel3: "#5a5559", steel4: "#7f7878", steel5: "#ada49f",
  rust0: "#3a1a10", rust1: "#5e2a18", rust2: "#8a4224",
  hazard: "#f2b231", hazardDark: "#1a1209",
  sulfur0: "#6b5a12", sulfur1: "#b49a22", sulfur2: "#e8d24a",
  obs0: "#0b0710", obs1: "#1a1022", obs2: "#2c1c3a", obs3: "#4a3560",
  steam: "#c9c3bb",
});

const LAVA = [M.lava1, M.lava2, M.lava3, M.lava3, M.lava4];
const BASALT = [M.bas1, M.bas2, M.bas3, M.bas4, M.bas5];
const STEEL = [M.steel0, M.steel1, M.steel2, M.steel3, M.steel4];

// ---------- Terreno (32 × 32) ----------

function basalt(seed) {
  const r = seeded(seed);
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, M.bas2);
  p.speckle(0, 0, 32, 32, [M.bas1, M.bas3, M.bas3], 0.24, r);
  // Placas poligonais de basalto (juntas escuras).
  for (let i = 0; i < 3; i += 1) {
    let x = Math.floor(r() * 32); let y = Math.floor(r() * 32);
    for (let k = 0; k < 10; k += 1) {
      p.set(x, y, M.bas0);
      if (r() < 0.5) x += r() < 0.5 ? 1 : -1; else y += r() < 0.5 ? 1 : -1;
    }
  }
  for (let i = 0; i < 3; i += 1) {
    const x = 2 + Math.floor(r() * 27); const y = 2 + Math.floor(r() * 27);
    p.rect(x, y, 2, 1, M.bas5).set(x + 2, y + 1, M.bas0);
  }
  return p;
}

// Basalto rachado com magma brilhando nas frestas.
function cracked(seed) {
  const r = seeded(seed);
  const p = basalt(seed + 3);
  for (let i = 0; i < 2; i += 1) {
    let x = Math.floor(r() * 32); let y = Math.floor(r() * 32);
    for (let k = 0; k < 16; k += 1) {
      p.set(x, y, k % 5 === 0 ? M.lava3 : M.lava1);
      if (k % 4 === 1) p.set(x + 1, y, M.lava0);
      if (r() < 0.55) x += r() < 0.5 ? 1 : -1; else y += 1;
    }
  }
  return p;
}

function ash(seed) {
  const r = seeded(seed);
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, M.ash1);
  p.speckle(0, 0, 32, 32, [M.ash0, M.ash2, M.ash2, M.bas3], 0.28, r);
  for (let i = 0; i < 2; i += 1) {
    const x = 3 + Math.floor(r() * 25); const y = 3 + Math.floor(r() * 25);
    p.hline(x, y, 4, M.ash3).hline(x + 1, y + 1, 3, M.ash0);
  }
  return p;
}

// Caminho de escória compactada.
function slag(seed) {
  const r = seeded(seed);
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, M.crust1);
  p.speckle(0, 0, 32, 32, [M.crust0, M.crust2, M.bas3], 0.22, r);
  for (let y = 4; y < 32; y += 7) for (let x = (y % 14) / 2; x < 32; x += 8) p.set(x, y, M.bas5).set(x + 1, y, M.crust0);
  if (r() < 0.4) { const x = 4 + Math.floor(r() * 22); const y = 4 + Math.floor(r() * 22); p.set(x, y, M.lava2).set(x + 1, y, M.lava1); }
  return p;
}

function steelPlate(variant = 0) {
  const r = seeded(80 + variant);
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, M.steel1);
  p.speckle(0, 0, 32, 32, [M.steel0, M.steel2, M.rust0], 0.08, r);
  p.hline(0, 0, 32, M.steel3).vline(0, 0, 32, M.steel3).hline(0, 31, 32, M.steel0).vline(31, 0, 32, M.steel0);
  for (const [x, y] of [[3, 3], [28, 3], [3, 28], [28, 28]]) p.set(x, y, M.steel4).set(x + 1, y + 1, M.steel0);
  // Placa antiderrapante.
  for (let y = 6; y < 27; y += 4) for (let x = 6 + (y % 8 ? 2 : 0); x < 27; x += 4) p.set(x, y, M.steel2).set(x + 1, y - 1, M.steel3);
  if (variant === 1) p.stripes(0, 12, 32, 8, M.hazard, M.hazardDark, 4);
  if (variant === 2) { p.rect(11, 11, 10, 10, M.lava0).rect(12, 12, 8, 8, M.lava2); glowDot(p, 16, 16, 3, M.lava5, M.lava3); }
  return p;
}

function grating(seed) {
  const r = seeded(seed);
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, M.lava0);
  // Grade com magma lá embaixo.
  for (let y = 0; y < 32; y += 1) for (let x = 0; x < 32; x += 1) {
    if (x % 4 === 0 || y % 4 === 0) p.set(x, y, x % 4 === 0 && y % 4 === 0 ? M.steel4 : M.steel2);
    else if (r() < 0.25) p.set(x, y, M.lava1);
  }
  p.hline(0, 0, 32, M.steel4).hline(0, 31, 32, M.steel0);
  return p;
}

// Paredão de rocha vulcânica que fecha o mapa.
function cliff(seed) {
  const r = seeded(seed);
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, M.bas0);
  for (let i = 0; i < 6; i += 1) shadedBlob(p, Math.floor(r() * 32), Math.floor(r() * 32), 6 + r() * 4, 4 + r() * 3, [M.bas0, M.bas1, M.bas2, M.bas3, M.bas4], i + seed, 5, 0.12);
  for (let i = 0; i < 2; i += 1) { const x = Math.floor(r() * 30); const y = Math.floor(r() * 30); p.set(x, y, M.lava2).set(x + 1, y, M.lava1); }
  return p;
}

// ---------- Decalques ----------

// Poço de magma com crosta escura na borda e núcleo quase branco.
function lavaPool(rx, ry, seed) {
  const r = seeded(seed);
  const w = rx * 2 + 10; const h = ry * 2 + 10;
  const cx = w / 2; const cy = h / 2;
  const p = new Pixels(w, h);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const dx = (x - cx) / rx; const dy = (y - cy) / ry;
    const wob = 1 + Math.sin(Math.atan2(dy, dx) * 5 + seed) * 0.08 + Math.sin(Math.atan2(dy, dx) * 11 + seed * 2) * 0.03;
    const d = Math.hypot(dx, dy) / wob;
    if (d > 1.18) continue;
    if (d > 1.04) { if (r() < 0.8) p.set(x, y, r() < 0.5 ? M.crust1 : M.bas1); }
    else if (d > 0.92) p.set(x, y, dy < 0 ? M.lava0 : M.lava1);
    else if (d > 0.62) p.set(x, y, r() < 0.15 ? M.lava3 : M.lava2);
    else if (d > 0.3) p.set(x, y, r() < 0.2 ? M.lava4 : M.lava3);
    else p.set(x, y, r() < 0.3 ? M.lava5 : M.lava4);
  }
  // Placas de crosta boiando.
  for (let i = 0; i < Math.round(rx / 6); i += 1) {
    const x = Math.round(cx + (r() - 0.5) * rx * 1.3); const y = Math.round(cy + (r() - 0.5) * ry * 1.2);
    p.rect(x, y, 3 + Math.floor(r() * 3), 2, M.crust2).set(x, y, M.crust0);
  }
  return p;
}

function lavaVein(seed) {
  const r = seeded(seed);
  const p = new Pixels(80, 22);
  let y = 11;
  for (let x = 1; x < 79; x += 1) {
    p.set(x, y, M.lava2).set(x, y + 1, M.lava1).set(x, y - 1, M.lava0);
    if (x % 9 === 4) p.set(x, y, M.lava4);
    if (r() < 0.35) y += r() < 0.5 ? 1 : -1;
    y = Math.max(3, Math.min(18, y));
    if (r() < 0.05) { let by = y; for (let k = 0; k < 5; k += 1) { by += 1; p.set(x + k, by, M.lava1); } }
  }
  return p;
}

function scorch(seed) {
  const r = seeded(seed);
  const p = new Pixels(48, 32);
  for (let y = 0; y < 32; y += 1) for (let x = 0; x < 48; x += 1) {
    const d = Math.hypot((x - 24) / 22, (y - 16) / 14);
    if (d < 1 && r() < 1 - d * 0.8) p.set(x, y, d < 0.4 ? "#0a0606dd" : "#120c0b99");
  }
  return p;
}

function ashPile(seed) {
  const p = new Pixels(40, 24);
  shadedBlob(p, 20, 14, 18, 9, [M.ash0, M.ash1, M.ash2, M.ash3, M.ash3], seed, 6, 0.1);
  p.speckle(4, 6, 32, 14, [M.bas3, M.ash0], 0.1, seeded(seed));
  return p;
}

function embers(seed) {
  const r = seeded(seed);
  const p = new Pixels(36, 24);
  for (let i = 0; i < 12; i += 1) p.set(Math.floor(r() * 36), Math.floor(r() * 24), r() < 0.4 ? M.lava4 : M.lava2);
  return p;
}

function rails() {
  const p = new Pixels(96, 16);
  for (let x = 2; x < 94; x += 6) p.rect(x, 2, 3, 12, M.rust0).hline(x, 2, 3, M.rust1);
  p.hline(0, 4, 96, M.steel3).hline(0, 5, 96, M.steel1).hline(0, 11, 96, M.steel3).hline(0, 12, 96, M.steel1);
  return p;
}

function sulfurPatch(seed) {
  const r = seeded(seed);
  const p = new Pixels(40, 26);
  for (let i = 0; i < 40; i += 1) {
    const x = Math.floor(r() * 40); const y = Math.floor(r() * 26);
    if (Math.hypot((x - 20) / 20, (y - 13) / 13) > 1) continue;
    p.set(x, y, [M.sulfur0, M.sulfur1, M.sulfur2][Math.floor(r() * 3)]);
  }
  return p;
}

// ---------- Estruturas ----------

// Fornalha de fundição: corpo de tijolo refratário, boca incandescente e chaminé curta.
function smelter() {
  const p = new Pixels(110, 104);
  p.rect(6, 40, 98, 62, M.rust1);
  for (let y = 42; y < 100; y += 5) for (let x = 6 + ((y / 5) % 2) * 5; x < 102; x += 10) p.rect(x, y, 9, 4, (x + y) % 3 ? M.rust1 : M.rust2).hline(x, y + 4, 9, M.rust0);
  p.rect(6, 34, 98, 8, M.steel3).hline(6, 34, 98, M.steel5).hline(6, 41, 98, M.steel1);
  p.vline(6, 34, 68, M.steel4).vline(103, 34, 68, M.steel0);
  // Boca da fornalha.
  p.rect(34, 62, 42, 34, M.steel1).rect(38, 66, 34, 30, M.lava1).rect(42, 72, 26, 24, M.lava2).rect(46, 80, 18, 16, M.lava3).rect(50, 88, 10, 8, M.lava4);
  p.stripes(30, 58, 50, 4, M.hazard, M.hazardDark, 4);
  // Chaminés.
  for (const x of [16, 84]) {
    p.rect(x, 2, 12, 34, M.steel2).vline(x, 2, 34, M.steel4).vline(x + 11, 2, 34, M.steel0).rect(x - 1, 0, 14, 4, M.steel3);
    p.rect(x + 2, 1, 8, 2, M.lava2);
  }
  for (let i = 0; i < 4; i += 1) p.rect(14 + i * 22, 46, 6, 4, M.lava2).set(16 + i * 22, 47, M.lava4);
  return p.outline(M.ink);
}

// Cadinho suspenso derramando metal derretido numa forma.
function crucible() {
  const p = new Pixels(64, 80);
  p.rect(6, 8, 4, 70, M.steel2).vline(6, 8, 70, M.steel4).rect(54, 8, 4, 70, M.steel2).vline(57, 8, 70, M.steel0);
  p.rect(4, 4, 56, 6, M.steel3).hline(4, 4, 56, M.steel5).stripes(4, 8, 56, 2, M.hazard, M.hazardDark, 3);
  p.line(32, 10, 32, 18, M.steel4);
  shadedBlob(p, 30, 30, 15, 12, STEEL, 5, 4, 0.03);
  p.ellipse(30, 21, 12, 3, M.lava3).ellipse(30, 21, 7, 2, M.lava4);
  // Jato de metal caindo.
  for (let y = 26; y < 66; y += 1) p.set(43 + Math.floor((y - 26) / 14), y, M.lava4).set(44 + Math.floor((y - 26) / 14), y, M.lava3);
  p.rect(30, 66, 30, 10, M.steel1).rect(32, 67, 26, 5, M.lava2).hline(33, 67, 24, M.lava4);
  return p.outline(M.ink);
}

function smokestack(seed) {
  const r = seeded(seed);
  const p = new Pixels(36, 120);
  p.rect(4, 104, 28, 14, M.steel2).hline(4, 104, 28, M.steel4);
  for (let y = 8; y < 106; y += 1) {
    const half = 9 + Math.round((y - 8) / 30);
    for (let x = -half; x <= half; x += 1) p.set(18 + x, y, x < -half / 2 ? M.rust2 : x < half / 3 ? M.rust1 : M.rust0);
  }
  for (let y = 20; y < 100; y += 22) p.rect(6, y, 24, 3, M.steel3).hline(6, y, 24, M.steel5);
  p.stripes(7, 10, 22, 6, M.hazard, M.hazardDark, 3);
  p.rect(7, 2, 22, 7, M.steel1).rect(9, 3, 18, 3, M.lava1);
  for (let i = 0; i < 6; i += 1) p.tint(8 + Math.floor(r() * 20), 30 + Math.floor(r() * 60), M.rust0);
  return p.outline(M.ink);
}

function coolingTower() {
  const p = new Pixels(84, 96);
  for (let y = 6; y < 92; y += 1) {
    const t = (y - 6) / 86;
    const half = Math.round(26 + Math.pow(Math.abs(t - 0.62) * 1.6, 2) * 14);
    for (let x = -half; x <= half; x += 1) {
      const light = -x / half;
      p.set(42 + x, y, light > 0.4 ? M.ash3 : light > -0.2 ? M.ash2 : light > -0.7 ? M.ash1 : M.ash0);
    }
  }
  p.ellipse(42, 8, 30, 4, M.bas1).ellipse(42, 7, 26, 3, M.bas0);
  for (let y = 20; y < 88; y += 14) p.hline(18, y, 48, M.ash1);
  p.rect(32, 72, 20, 20, M.bas1).rect(35, 75, 14, 17, M.lava0);
  return p.outline(M.ink);
}

function tank(color, seed) {
  const r = seeded(seed);
  const p = new Pixels(48, 60);
  for (let y = 10; y < 56; y += 1) for (let x = 4; x < 44; x += 1) {
    const t = (x - 4) / 40;
    p.set(x, y, t < 0.25 ? color[3] : t < 0.55 ? color[2] : t < 0.85 ? color[1] : color[0]);
  }
  p.ellipse(24, 10, 20, 6, color[3]).ellipse(24, 10, 16, 4, color[2]);
  p.ellipse(24, 56, 20, 4, color[1]);
  for (let y = 22; y < 54; y += 12) p.hline(4, y, 40, color[0]);
  p.rect(30, 26, 8, 14, M.steel0).rect(31, 28, 6, 3, M.lava3).rect(31, 33, 6, 1, M.steel4);
  p.stripes(4, 46, 40, 3, M.hazard, M.hazardDark, 3);
  for (let i = 0; i < 4; i += 1) p.tint(6 + Math.floor(r() * 36), 14 + Math.floor(r() * 38), M.rust1);
  return p.outline(M.ink);
}

function pipe(horizontal) {
  const w = horizontal ? 96 : 20; const h = horizontal ? 26 : 96;
  const p = new Pixels(w, h);
  if (horizontal) {
    p.rect(0, 6, 96, 12, M.steel2).hline(0, 6, 96, M.steel4).hline(0, 7, 96, M.steel3).hline(0, 17, 96, M.steel0);
    for (const x of [10, 46, 82]) p.rect(x, 4, 5, 16, M.steel3).hline(x, 4, 5, M.steel5).rect(x + 1, 20, 3, 5, M.steel1);
    p.rect(60, 9, 8, 6, M.lava1).rect(62, 10, 4, 3, M.lava3);
  } else {
    p.rect(4, 0, 12, 96, M.steel2).vline(4, 0, 96, M.steel4).vline(5, 0, 96, M.steel3).vline(15, 0, 96, M.steel0);
    for (const y of [10, 46, 82]) p.rect(2, y, 16, 5, M.steel3).hline(2, y, 16, M.steel5);
  }
  return p.outline(M.ink);
}

function steamVent() {
  const p = new Pixels(30, 40);
  p.ellipse(15, 34, 12, 5, M.bas1).ellipse(15, 33, 10, 4, M.steel2).ellipse(15, 32, 6, 2, M.bas0);
  for (const [x, y, rr] of [[15, 24, 5], [12, 15, 6], [17, 7, 5]]) for (let j = -rr; j <= rr; j += 1) for (let i = -rr; i <= rr; i += 1) {
    if (Math.hypot(i, j) <= rr && (i * 3 + j * 5) % 4 !== 0) p.set(x + i, y + j, Math.hypot(i, j) < rr * 0.5 ? "#d9d3cbcc" : "#a59f9799");
  }
  return p.outline("#07030399");
}

function oreCart(full = true) {
  const p = new Pixels(44, 34);
  p.rect(4, 10, 36, 16, M.rust1).hline(4, 10, 36, M.rust2).hline(4, 25, 36, M.rust0);
  p.vline(4, 10, 16, M.rust2).vline(39, 10, 16, M.rust0);
  for (let x = 10; x < 36; x += 8) p.vline(x, 12, 12, M.rust0);
  if (full) { shadedBlob(p, 22, 9, 16, 5, [M.bas1, M.bas2, M.bas3, M.lava2, M.lava3], 3, 6, 0.15); }
  for (const x of [11, 33]) p.ellipse(x, 28, 4, 4, M.steel1).set(x, 28, M.steel4);
  return p.outline(M.ink);
}

// Prensa/martelo de forja.
function forgePress() {
  const p = new Pixels(70, 90);
  p.rect(6, 6, 10, 82, M.steel2).vline(6, 6, 82, M.steel4).rect(54, 6, 10, 82, M.steel2).vline(63, 6, 82, M.steel0);
  p.rect(2, 2, 66, 10, M.steel3).hline(2, 2, 66, M.steel5).stripes(2, 10, 66, 3, M.hazard, M.hazardDark, 4);
  p.rect(30, 12, 10, 26, M.steel4).vline(30, 12, 26, M.steel5);
  p.rect(18, 38, 34, 16, M.steel3).hline(18, 38, 34, M.steel5).hline(18, 53, 34, M.steel0);
  p.rect(14, 70, 42, 18, M.steel1).hline(14, 70, 42, M.steel3);
  p.rect(22, 64, 26, 7, M.lava2).hline(22, 64, 26, M.lava4).rect(28, 66, 14, 3, M.lava5);
  return p.outline(M.ink);
}

function ingotStack() {
  const p = new Pixels(40, 26);
  const bar = (x, y, hot) => p.rect(x, y, 12, 5, hot ? M.lava3 : M.steel3).hline(x, y, 12, hot ? M.lava5 : M.steel5).hline(x, y + 4, 12, hot ? M.lava1 : M.steel1);
  bar(2, 19, false); bar(14, 19, false); bar(26, 19, true); bar(8, 14, false); bar(20, 14, true); bar(14, 9, true);
  return p.outline(M.ink);
}

function gantryCrane() {
  const p = new Pixels(120, 110);
  for (const x of [8, 104]) {
    p.rect(x, 14, 8, 92, M.hazard).vline(x, 14, 92, "#ffd77a").vline(x + 7, 14, 92, "#a8761c");
    for (let y = 18; y < 102; y += 10) p.line(x, y, x + 7, y + 8, "#a8761c");
    p.rect(x - 4, 104, 16, 5, M.steel2);
  }
  p.rect(4, 8, 112, 10, M.hazard).hline(4, 8, 112, "#ffd77a").hline(4, 17, 112, "#a8761c");
  for (let x = 8; x < 112; x += 8) p.line(x, 9, x + 6, 16, "#a8761c");
  p.rect(52, 16, 16, 10, M.steel3).vline(60, 26, 40, M.steel1);
  p.rect(54, 66, 12, 4, M.steel4).line(56, 70, 52, 76, M.steel4).line(64, 70, 68, 76, M.steel4);
  return p.outline(M.ink);
}

function volcanicRock(w, h, seed, glowing = false) {
  const r = seeded(seed);
  const p = new Pixels(w + 4, h + 4);
  shadedBlob(p, (w + 4) / 2, (h + 4) / 2, w / 2, h / 2, BASALT, seed, 6, 0.12);
  for (let i = 0; i < 3; i += 1) {
    const x = Math.floor((w + 4) * (0.25 + r() * 0.5)); let y = Math.floor((h + 4) * 0.3);
    for (let k = 0; k < h * 0.5; k += 1) { p.tint(x + (k % 3 === 0 ? 1 : 0), y, glowing ? M.lava2 : M.bas0); y += 1; }
  }
  return p.outline(M.ink);
}

function obsidianSpire(seed) {
  const r = seeded(seed);
  const p = new Pixels(40, 62);
  const shard = (cx, base, h, w) => {
    for (let y = base - h; y < base; y += 1) {
      const half = Math.max(0, Math.round(((y - (base - h)) / h) * w));
      for (let x = -half; x <= half; x += 1) p.set(cx + x, y, x < -half / 3 ? M.obs3 : x < half / 3 ? M.obs2 : M.obs1);
    }
    p.set(cx - 1, base - h + 3, "#8d76a8");
  };
  shard(20, 60, 56, 7); shard(10, 60, 30, 5); shard(30, 60, 36, 5);
  p.hline(4, 60, 32, M.obs0);
  for (let i = 0; i < 3; i += 1) p.tint(12 + Math.floor(r() * 16), 30 + Math.floor(r() * 26), M.lava1);
  return p.outline(M.ink);
}

// Bomba de magma (cavalo-de-pau) sobre o lago de lava.
function lavaPump() {
  const p = new Pixels(76, 70);
  p.rect(6, 58, 64, 10, M.steel2).hline(6, 58, 64, M.steel4);
  p.line(24, 58, 36, 18, M.steel3).line(48, 58, 36, 18, M.steel3).line(25, 58, 37, 18, M.steel1);
  p.rect(4, 14, 66, 7, M.steel3).hline(4, 14, 66, M.steel5).rect(33, 12, 7, 10, M.steel4);
  p.ellipse(8, 22, 6, 9, M.hazard).ellipse(8, 22, 3, 5, "#a8761c");
  p.vline(66, 21, 30, M.steel4).rect(62, 50, 9, 9, M.steel1).rect(64, 52, 5, 5, M.lava3);
  return p.outline(M.ink);
}

function barrel(color) {
  const p = new Pixels(18, 24);
  p.rect(2, 3, 14, 19, color[1]).vline(2, 3, 19, color[2]).vline(15, 3, 19, color[0]);
  p.ellipse(9, 3, 7, 2, color[2]).hline(2, 9, 14, color[0]).hline(2, 16, 14, color[0]);
  p.rect(6, 11, 6, 4, M.hazard).set(8, 12, M.ink);
  return p.outline(M.ink);
}

function sodiumLamp() {
  const p = new Pixels(28, 70);
  p.ellipse(10, 67, 6, 2, M.steel0).rect(9, 10, 3, 57, M.steel2).vline(9, 10, 57, M.steel4);
  p.line(10, 10, 22, 6, M.steel3).rect(18, 6, 9, 4, M.steel3).rect(19, 10, 7, 2, M.sulfur2);
  return p.outline(M.ink);
}

function controlBooth() {
  const p = new Pixels(64, 60);
  p.rect(4, 16, 56, 42, M.steel2).vline(4, 16, 42, M.steel4).vline(59, 16, 42, M.steel0).hline(4, 57, 56, M.steel0);
  p.rect(2, 10, 60, 8, M.steel3).hline(2, 10, 60, M.steel5).stripes(2, 16, 60, 3, M.hazard, M.hazardDark, 4);
  p.rect(10, 24, 44, 14, M.steel0).rect(12, 26, 40, 10, "#3a1c12").rect(14, 28, 12, 6, M.lava2).rect(30, 28, 8, 3, M.sulfur2).rect(40, 30, 10, 4, M.lava1);
  p.rect(26, 42, 12, 15, M.steel1).set(35, 49, M.hazard);
  p.rect(48, 2, 3, 9, M.steel3).set(49, 1, M.lava4);
  return p.outline(M.ink);
}

function warningSign() {
  const p = new Pixels(22, 34);
  p.rect(10, 18, 2, 15, M.steel3);
  for (let y = 2; y < 18; y += 1) { const half = Math.round((y - 2) / 1.6); p.hline(11 - half, y, half * 2, M.hazard); }
  p.hline(1, 17, 20, M.hazardDark).vline(10, 7, 6, M.ink).vline(11, 7, 6, M.ink).set(10, 15, M.ink).set(11, 15, M.ink);
  return p.outline(M.ink);
}

function scrapHeap(seed) {
  const r = seeded(seed);
  const p = new Pixels(46, 28);
  for (let i = 0; i < 9; i += 1) {
    const x = 3 + Math.floor(r() * 32); const y = 8 + Math.floor(r() * 14); const w = 5 + Math.floor(r() * 9); const h = 3 + Math.floor(r() * 4);
    p.rect(x, y, w, h, [M.steel2, M.steel3, M.rust1, M.rust2][Math.floor(r() * 4)]).hline(x, y, w, M.steel4);
  }
  p.line(6, 10, 22, 4, M.steel4).line(26, 6, 40, 12, M.rust2);
  return p.outline(M.ink);
}

export function buildMagmaSprites() {
  const sprites = [];
  const add = (name, pixels, kind, extra = {}) => sprites.push({ name, pixels, meta: { kind, ...extra } });
  const prop = (name, pixels, extra = {}) => add(name, pixels, "prop", { ax: Math.floor(pixels.w / 2), ay: pixels.h - 2, ...extra });

  add("tile-basalt-a", basalt(801), "tile");
  add("tile-basalt-b", basalt(802), "tile");
  add("tile-basalt-c", basalt(803), "tile");
  add("tile-cracked-a", cracked(811), "tile");
  add("tile-cracked-b", cracked(812), "tile");
  add("tile-ash-a", ash(821), "tile");
  add("tile-ash-b", ash(822), "tile");
  add("tile-slag-a", slag(831), "tile");
  add("tile-slag-b", slag(832), "tile");
  add("tile-steel", steelPlate(0), "tile");
  add("tile-steel-stripe", steelPlate(1), "tile");
  add("tile-steel-core", steelPlate(2), "tile");
  add("tile-grating", grating(841), "tile");
  add("tile-cliff-a", cliff(851), "tile");
  add("tile-cliff-b", cliff(852), "tile");

  add("decal-lava-s", lavaPool(14, 9, 901), "decal");
  add("decal-lava-m", lavaPool(28, 17, 902), "decal");
  add("decal-lava-l", lavaPool(70, 42, 903), "decal");
  add("decal-vein", lavaVein(911), "decal");
  add("decal-vein-b", lavaVein(912), "decal");
  add("decal-scorch", scorch(921), "decal");
  add("decal-ash", ashPile(931), "decal");
  add("decal-embers", embers(941), "decal");
  add("decal-rails", rails(), "decal");
  add("decal-sulfur", sulfurPatch(951), "decal");

  prop("smelter", smelter());
  prop("crucible", crucible());
  prop("smokestack", smokestack(1001));
  prop("cooling-tower", coolingTower());
  prop("tank-steel", tank([M.steel1, M.steel2, M.steel3, M.steel4], 1011));
  prop("tank-rust", tank([M.rust0, M.rust1, M.rust2, "#a65a33"], 1012));
  prop("pipe-h", pipe(true));
  prop("pipe-v", pipe(false));
  prop("steam-vent", steamVent());
  prop("ore-cart", oreCart(true));
  prop("ore-cart-empty", oreCart(false));
  prop("forge-press", forgePress());
  prop("ingot-stack", ingotStack());
  prop("gantry", gantryCrane());
  prop("rock-l", volcanicRock(46, 32, 1021));
  prop("rock-m", volcanicRock(28, 20, 1022, true));
  prop("rock-s", volcanicRock(14, 10, 1023));
  prop("obsidian", obsidianSpire(1031));
  prop("lava-pump", lavaPump());
  prop("barrel", barrel([M.rust0, M.rust1, M.rust2]));
  prop("barrel-steel", barrel([M.steel1, M.steel2, M.steel3]));
  prop("sodium-lamp", sodiumLamp());
  prop("control-booth", controlBooth());
  prop("warning-sign", warningSign());
  prop("scrap-heap", scrapHeap(1041));
  return sprites;
}
