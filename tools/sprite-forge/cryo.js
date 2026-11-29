// Sprites do Laboratório Criogênico: setor de pesquisa tomado pelo gelo.
// Neve azulada, gelo negro brilhante, módulos brancos com faixas ciano e
// poucos pontos quentes (aquecedores âmbar). Luz fria de cima e da esquerda.
// Cada pixel da arte vira 2 unidades no mundo do jogo.

import { Pixels, seeded, shadedBlob, glowDot } from "./pixel.js";

const C = Object.freeze({
  ink: "#04080e",
  snow0: "#3b5068", snow1: "#4b6480", snow2: "#5d7896", snow3: "#7690ad", snow4: "#94acc6", snow5: "#bdd0e3", snow6: "#e3eef8",
  bice0: "#081521", bice1: "#0c1e2e", bice2: "#12293c", bice3: "#1a3850",
  ice0: "#2a5f80", ice1: "#3f86ad", ice2: "#6cb7da", ice3: "#a6e2f6", ice4: "#e4fbff",
  deck0: "#1c2733", deck1: "#26333f", deck2: "#334352", deck3: "#465a6b", deck4: "#62798c", deck5: "#8ea4b6",
  white0: "#6e7f8f", white1: "#97a8b6", white2: "#bcc9d3", white3: "#dbe4ea", white4: "#f2f7fa",
  cyan: "#5fe3ff", cyanDark: "#1c8fb0", cyanGlow: "#c6f6ff",
  amber: "#ffb347", amberDark: "#a9661c", red: "#ff5a64", redDark: "#962b35", green: "#7dffb0",
  black: "#0a0f14",
});

const ICE = [C.ice0, C.ice1, C.ice2, C.ice3, C.ice4];
const SNOW = [C.snow1, C.snow2, C.snow3, C.snow4, C.snow5];

// ---------- Terreno (32 × 32) ----------

function snow(seed, fresh = false) {
  const r = seeded(seed);
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, fresh ? C.snow3 : C.snow2);
  p.speckle(0, 0, 32, 32, fresh ? [C.snow2, C.snow4, C.snow4] : [C.snow1, C.snow3, C.snow3], 0.22, r);
  // Ondulações do vento.
  for (let i = 0; i < 3; i += 1) {
    const x = Math.floor(r() * 24); const y = 3 + Math.floor(r() * 26);
    p.hline(x, y, 5 + Math.floor(r() * 4), fresh ? C.snow5 : C.snow4).hline(x + 1, y + 1, 4, fresh ? C.snow2 : C.snow1);
  }
  if (r() < 0.5) { const x = 3 + Math.floor(r() * 26); const y = 3 + Math.floor(r() * 26); p.set(x, y, C.snow6); }
  return p;
}

function blackIce(seed) {
  const r = seeded(seed);
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, C.bice1);
  p.speckle(0, 0, 32, 32, [C.bice0, C.bice2, C.bice2], 0.2, r);
  // Reflexos diagonais e rachaduras finas.
  for (let i = 0; i < 2; i += 1) {
    const x = Math.floor(r() * 26); const y = Math.floor(r() * 26);
    for (let k = 0; k < 5; k += 1) p.set(x + k, y + k, C.ice0);
  }
  let x = Math.floor(r() * 32); let y = 0;
  while (y < 32) { p.set(x, y, C.bice3); y += 1; if (r() < 0.4) x += r() < 0.5 ? 1 : -1; }
  return p;
}

function drift(seed) {
  const r = seeded(seed);
  const p = snow(seed + 5, true);
  for (let i = 0; i < 3; i += 1) shadedBlob(p, Math.floor(r() * 32), Math.floor(r() * 32), 6 + r() * 3, 3 + r() * 2, [C.snow3, C.snow4, C.snow4, C.snow5, C.snow6], i + seed, 4, 0.1);
  return p;
}

// Passarela aquecida: grade metálica sem neve, com faixas amarelas.
function walkway(seed) {
  const r = seeded(seed);
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, C.deck1);
  for (let y = 0; y < 32; y += 1) for (let x = 0; x < 32; x += 1) if ((x + y) % 4 === 0) p.set(x, y, C.deck2);
  p.speckle(0, 0, 32, 32, [C.snow1, C.deck0], 0.06, r);
  for (let y = 2; y < 32; y += 8) p.set(2, y, C.amber).set(29, y + 4, C.amber);
  return p;
}

function deck(variant = 0) {
  const r = seeded(90 + variant);
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, C.deck2);
  p.speckle(0, 0, 32, 32, [C.deck1, C.deck3], 0.08, r);
  p.hline(0, 0, 32, C.deck4).vline(0, 0, 32, C.deck4).hline(0, 31, 32, C.deck0).vline(31, 0, 32, C.deck0);
  p.hline(1, 16, 30, C.deck1).vline(16, 1, 30, C.deck1);
  for (const [x, y] of [[4, 4], [27, 4], [4, 27], [27, 27]]) p.set(x, y, C.deck5).set(x + 1, y + 1, C.deck0);
  // Geada nos cantos.
  for (let i = 0; i < 10; i += 1) { const x = r() < 0.5 ? Math.floor(r() * 5) : 27 + Math.floor(r() * 5); p.set(x, Math.floor(r() * 32), C.snow3); }
  if (variant === 1) p.rect(0, 14, 32, 4, C.cyanDark).hline(0, 15, 32, C.cyan).hline(0, 16, 32, C.cyanGlow);
  if (variant === 2) { p.rect(11, 11, 10, 10, C.cyanDark); glowDot(p, 16, 16, 4, C.cyanGlow, C.cyan); }
  return p;
}

// Paredão de gelo que fecha o mapa.
function glacier(seed) {
  const r = seeded(seed);
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, C.ice0);
  for (let i = 0; i < 6; i += 1) shadedBlob(p, Math.floor(r() * 32), Math.floor(r() * 32), 6 + r() * 4, 4 + r() * 3, [C.bice3, C.ice0, C.ice1, C.ice2, C.ice3], i + seed, 4, 0.06);
  for (let i = 0; i < 3; i += 1) { const x = Math.floor(r() * 30); const y = Math.floor(r() * 30); p.set(x, y, C.ice4).set(x + 1, y + 1, C.ice3); }
  return p;
}

// ---------- Decalques ----------

// Fenda no gelo: escura no fundo, borda de gelo azul iluminada.
function crevasse(length, seed) {
  const r = seeded(seed);
  const w = length; const h = 30;
  const p = new Pixels(w, h);
  for (let x = 2; x < w - 2; x += 1) {
    const t = x / w;
    const half = Math.max(1, Math.round(Math.sin(t * Math.PI) * 9 + Math.sin(x / 5 + seed) * 1.5));
    const mid = 15 + Math.round(Math.sin(x / 13 + seed) * 2);
    for (let y = mid - half; y <= mid + half; y += 1) {
      const edge = y - (mid - half);
      p.set(x, y, edge === 0 ? C.ice3 : edge < 3 ? C.ice1 : y >= mid + half - 1 ? C.ice0 : C.black);
    }
    if (r() < 0.3) p.set(x, mid - half - 1, C.snow5);
  }
  return p;
}

function frostPatch(seed) {
  const r = seeded(seed);
  const p = new Pixels(44, 28);
  for (let i = 0; i < 6; i += 1) {
    const cx = 6 + r() * 32; const cy = 5 + r() * 18;
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 3) {
      for (let k = 1; k < 5; k += 1) p.set(cx + Math.cos(a) * k, cy + Math.sin(a) * k * 0.7, k < 3 ? C.ice3 : C.ice2);
    }
  }
  return p;
}

function frozenPuddle(seed) {
  const r = seeded(seed);
  const p = new Pixels(46, 28);
  for (let y = 0; y < 28; y += 1) for (let x = 0; x < 46; x += 1) {
    const d = Math.hypot((x - 23) / 21, (y - 14) / 12) / (1 + Math.sin(Math.atan2(y - 14, x - 23) * 3 + seed) * 0.08);
    if (d > 1) continue;
    p.set(x, y, d > 0.85 ? C.ice2 : (x + y) % 9 === 0 ? C.ice3 : C.ice1);
  }
  for (let i = 0; i < 3; i += 1) { const x = 8 + Math.floor(r() * 30); const y = 6 + Math.floor(r() * 14); p.line(x, y, x + 5, y + 2, C.ice4); }
  return p;
}

function coolantSpill(seed) {
  const r = seeded(seed);
  const p = new Pixels(40, 26);
  for (let i = 0; i < 4; i += 1) {
    const cx = 10 + r() * 20; const cy = 8 + r() * 10;
    for (let y = -5; y <= 5; y += 1) for (let x = -8; x <= 8; x += 1) if (Math.hypot(x / 8, y / 5) < 1) p.set(cx + x, cy + y, Math.hypot(x / 8, y / 5) < 0.5 ? C.cyan : C.cyanDark);
  }
  return p;
}

function sledTracks(seed) {
  const r = seeded(seed);
  const p = new Pixels(96, 18);
  const bend = r() * 3;
  for (let x = 0; x < 96; x += 1) {
    const y = 4 + Math.round(Math.sin(x / 20 + bend) * 2);
    p.set(x, y, C.snow1).set(x, y + 9, C.snow1);
    if (x % 4 === 0) p.set(x, y + 1, C.snow0).set(x, y + 10, C.snow0);
  }
  return p;
}

function bootPrints() {
  const p = new Pixels(60, 16);
  for (let i = 0; i < 6; i += 1) {
    const x = 4 + i * 9; const y = i % 2 ? 3 : 9;
    p.rect(x, y, 4, 3, C.snow1).set(x + 1, y + 1, C.snow0);
  }
  return p;
}

function cableRun() {
  const p = new Pixels(90, 12);
  for (let x = 0; x < 90; x += 1) {
    const y = 5 + Math.round(Math.sin(x / 9) * 1.5);
    p.set(x, y, C.black).set(x, y + 1, C.deck1);
    if (x % 15 === 0) p.rect(x, y - 1, 3, 4, C.deck3);
  }
  return p;
}

// ---------- Estruturas ----------

// Cápsula criogênica: cilindro de vidro com líquido ciano e vapor no topo.
function cryoPod(broken = false) {
  const p = new Pixels(30, 62);
  p.rect(3, 52, 24, 8, C.white1).hline(3, 52, 24, C.white3).hline(3, 59, 24, C.white0);
  p.rect(5, 54, 6, 2, C.cyan).rect(19, 54, 3, 2, broken ? C.red : C.green);
  for (let y = 12; y < 52; y += 1) {
    for (let x = 6; x < 24; x += 1) {
      const edge = x === 6 || x === 23;
      p.set(x, y, edge ? C.white1 : broken && y < 30 ? C.bice2 : x < 10 ? C.ice3 : x < 16 ? C.ice2 : C.ice1);
    }
  }
  if (!broken) {
    for (let i = 0; i < 6; i += 1) p.set(10 + (i * 5) % 11, 46 - i * 6, C.ice4);
    p.rect(11, 22, 8, 22, C.ice0).rect(12, 24, 6, 18, C.ice1);
  } else {
    for (let x = 6; x < 24; x += 1) p.set(x, 30 + ((x * 7) % 5), C.ice3);
    p.line(8, 14, 14, 26, C.white3).line(20, 16, 16, 28, C.white3);
  }
  p.rect(4, 4, 22, 9, C.white2).hline(4, 4, 22, C.white4).hline(4, 12, 22, C.white0).rect(12, 0, 6, 4, C.white1);
  p.rect(8, 7, 14, 2, C.cyanDark).hline(9, 7, 4, C.cyan);
  return p.outline(C.ink);
}

// Módulo de laboratório com neve no telhado.
function labModule(wide = false) {
  const w = wide ? 120 : 84; const p = new Pixels(w, 76);
  p.rect(2, 22, w - 4, 52, C.white1).vline(2, 22, 52, C.white3).vline(w - 3, 22, 52, C.white0).hline(2, 73, w - 4, C.white0);
  p.rect(0, 14, w, 10, C.white2).hline(0, 14, w, C.white4).hline(0, 23, w, C.white0);
  // Neve acumulada no telhado.
  for (let x = 0; x < w; x += 1) { const hgt = 4 + Math.round(Math.sin(x / 7) * 1.5 + Math.sin(x / 3) * 0.8); p.vline(x, 14 - hgt, hgt + 2, x % 11 < 6 ? C.snow6 : C.snow5); }
  p.rect(2, 34, w - 4, 4, C.cyanDark).hline(2, 35, w - 4, C.cyan);
  for (let x = 10; x < w - 30; x += 22) p.rect(x, 44, 14, 10, C.black).rect(x + 1, 45, 12, 8, C.bice3).rect(x + 2, 46, 4, 3, C.ice2);
  const dx = w - 26; p.rect(dx, 46, 16, 27, C.deck3).rect(dx + 2, 48, 12, 25, C.deck1).rect(dx + 6, 40, 4, 4, C.amber);
  for (let i = 0; i < w; i += 9) p.vline(i, 24, 3 + (i % 4), C.ice3);
  return p.outline(C.ink);
}

function serverRack() {
  const p = new Pixels(26, 50);
  p.rect(2, 6, 22, 42, C.deck1).vline(2, 6, 42, C.deck3).vline(23, 6, 42, C.deck0).rect(2, 2, 22, 5, C.snow5).hline(2, 2, 22, C.snow6);
  for (let y = 10; y < 46; y += 5) { p.hline(4, y, 18, C.deck0); p.set(6, y + 2, y % 10 ? C.cyan : C.green).set(9, y + 2, C.cyanDark); }
  for (let y = 8; y < 46; y += 3) p.set(23, y, C.ice2);
  return p.outline(C.ink);
}

// Núcleo criogênico: cilindro grande com anéis brilhantes.
function cryoReactor() {
  const p = new Pixels(84, 100);
  p.ellipse(42, 92, 40, 7, C.deck1).ellipse(42, 90, 38, 6, C.deck3);
  for (let y = 18; y < 90; y += 1) for (let x = 14; x < 70; x += 1) {
    const t = (x - 14) / 56;
    p.set(x, y, t < 0.2 ? C.white3 : t < 0.5 ? C.white2 : t < 0.8 ? C.white1 : C.white0);
  }
  for (const y of [30, 52, 74]) { p.rect(12, y, 60, 5, C.cyanDark).hline(12, y + 1, 60, C.cyan).hline(12, y + 2, 60, C.cyanGlow); }
  p.ellipse(42, 18, 28, 7, C.white3).ellipse(42, 18, 20, 4, C.cyanDark).ellipse(42, 18, 12, 2, C.cyan);
  p.rect(36, 2, 12, 14, C.white1).rect(38, 0, 8, 3, C.white2);
  glowDot(p, 42, 8, 3, C.cyanGlow, C.cyan);
  for (let i = 0; i < 14; i += 1) p.vline(14 + i * 4, 90, 1 + (i % 3), C.ice3);
  return p.outline(C.ink);
}

function coolantTank() {
  const p = new Pixels(40, 56);
  for (let y = 10; y < 52; y += 1) for (let x = 4; x < 36; x += 1) {
    const t = (x - 4) / 32;
    p.set(x, y, t < 0.25 ? C.white2 : t < 0.6 ? C.white1 : C.white0);
  }
  p.ellipse(20, 10, 16, 5, C.snow5).ellipse(20, 9, 13, 3, C.snow6);
  p.rect(14, 22, 12, 20, C.black).rect(15, 30, 10, 11, C.cyan).hline(15, 30, 10, C.cyanGlow);
  for (const y of [18, 46]) p.hline(4, y, 32, C.white0);
  p.stripes(4, 47, 32, 3, C.amber, C.black, 3);
  return p.outline(C.ink);
}

function iceCrystal(w, h, seed) {
  const r = seeded(seed);
  const p = new Pixels(w, h);
  const shard = (cx, base, height, half, lean) => {
    for (let y = base - height; y < base; y += 1) {
      const t = (y - (base - height)) / height;
      const hw = Math.max(0, Math.round(t * half));
      const off = Math.round((1 - t) * lean);
      for (let x = -hw; x <= hw; x += 1) p.set(cx + x + off, y, x < -hw / 3 ? C.ice4 : x < hw / 3 ? C.ice3 : C.ice1);
    }
  };
  const count = Math.max(3, Math.round(w / 9));
  for (let i = 0; i < count; i += 1) {
    const cx = Math.round(w * (0.18 + (i / (count - 1)) * 0.64));
    const height = Math.round(h * (0.45 + r() * 0.5));
    shard(cx, h - 2, i === Math.floor(count / 2) ? h - 4 : height, 3 + Math.floor(r() * 3), Math.round((r() - 0.5) * 8));
  }
  p.hline(Math.round(w * 0.1), h - 2, Math.round(w * 0.8), C.ice0);
  return p.outline(C.ink);
}

function iceBoulder(w, h, seed) {
  const r = seeded(seed);
  const p = new Pixels(w + 4, h + 4);
  shadedBlob(p, (w + 4) / 2, (h + 4) / 2, w / 2, h / 2, SNOW, seed, 5, 0.09);
  // Capa de neve por cima e gelo exposto embaixo.
  for (let y = 0; y < h + 4; y += 1) for (let x = 0; x < w + 4; x += 1) {
    if (!p.get(x, y)) continue;
    if (y < (h + 4) * 0.35 && r() < 0.7) p.set(x, y, r() < 0.5 ? C.snow5 : C.snow6);
    else if (y > (h + 4) * 0.7 && r() < 0.35) p.set(x, y, C.ice1);
  }
  return p.outline(C.ink);
}

function snowCrate() {
  const p = new Pixels(26, 26);
  p.rect(0, 6, 26, 9, C.deck3).hline(0, 6, 26, C.deck4).rect(0, 15, 26, 11, C.deck2).hline(0, 25, 26, C.deck0);
  p.rect(0, 2, 26, 6, C.snow5).hline(2, 1, 20, C.snow6);
  p.rect(9, 17, 8, 5, C.black).rect(10, 18, 6, 3, C.cyan);
  p.vline(0, 6, 20, C.deck4).vline(25, 6, 20, C.deck0);
  return p.outline(C.ink);
}

// Aquecedor âmbar: o único ponto quente do mapa.
function heater() {
  const p = new Pixels(22, 46);
  p.ellipse(11, 43, 8, 2, C.deck0).rect(9, 16, 4, 27, C.deck3).vline(9, 16, 27, C.deck5);
  p.rect(3, 4, 16, 13, C.deck2).rect(5, 6, 12, 9, C.amberDark).rect(6, 7, 10, 7, C.amber);
  for (let y = 8; y < 14; y += 2) p.hline(6, y, 10, C.amberDark);
  p.rect(3, 2, 16, 3, C.snow5);
  return p.outline(C.ink);
}

function radarMast() {
  const p = new Pixels(40, 100);
  p.ellipse(20, 96, 10, 3, C.deck0);
  p.line(14, 96, 18, 22, C.deck3).line(26, 96, 22, 22, C.deck3);
  for (let y = 30; y < 94; y += 10) p.line(15, y + 10, 25, y, C.deck2);
  p.rect(6, 12, 28, 8, C.white2).hline(6, 12, 28, C.white4).rect(18, 2, 4, 10, C.white1);
  for (let i = 0; i < 28; i += 3) p.set(6 + i, 11, C.snow6);
  p.set(20, 1, C.red);
  return p.outline(C.ink);
}

function snowDish() {
  const p = new Pixels(64, 72);
  p.rect(26, 50, 12, 20, C.deck3).rect(20, 66, 24, 5, C.deck2);
  for (let y = 4; y < 44; y += 1) {
    const t = (y - 4) / 40;
    const half = Math.round(Math.sqrt(Math.max(0, 1 - (t * 2 - 1) ** 2)) * 28);
    for (let x = -half; x <= half; x += 1) p.set(32 + x - Math.round((1 - t) * 4), y, t < 0.35 ? C.snow6 : x < 0 ? C.white2 : C.white1);
  }
  p.line(32, 24, 46, 12, C.deck4).rect(45, 9, 4, 4, C.amber);
  p.line(28, 44, 30, 50, C.deck3).line(36, 44, 34, 50, C.deck3);
  return p.outline(C.ink);
}

// Veículo de neve abandonado, meio enterrado.
function snowcat() {
  const p = new Pixels(92, 52);
  p.rect(4, 34, 84, 14, C.black);
  for (let x = 6; x < 86; x += 6) p.rect(x, 36, 4, 10, C.deck2).hline(x, 36, 4, C.deck4);
  p.rect(10, 18, 70, 18, C.amber).hline(10, 18, 70, "#ffd28a").hline(10, 35, 70, C.amberDark).vline(79, 18, 18, C.amberDark);
  p.rect(16, 6, 34, 14, C.amberDark).rect(18, 8, 30, 10, C.bice3).rect(20, 9, 10, 4, C.ice2);
  p.rect(60, 22, 16, 6, C.black).set(74, 24, C.amber);
  for (let x = 0; x < 92; x += 1) { const hgt = 3 + Math.round(Math.sin(x / 6) * 1.5); p.vline(x, 49 - hgt, hgt + 2, C.snow5); }
  for (let x = 16; x < 50; x += 1) p.set(x, 5, C.snow6);
  return p.outline(C.ink);
}

function icicleSpire(seed) {
  return iceCrystal(30, 58, seed);
}

function barrier() {
  const p = new Pixels(60, 26);
  p.rect(2, 8, 56, 12, C.white2).hline(2, 8, 56, C.white4).hline(2, 19, 56, C.white0);
  p.stripes(4, 11, 52, 6, C.red, C.white3, 5);
  p.rect(6, 20, 4, 5, C.deck3).rect(50, 20, 4, 5, C.deck3);
  for (let x = 2; x < 58; x += 1) if (x % 3) p.set(x, 7, C.snow6);
  return p.outline(C.ink);
}

function specimen() {
  const p = new Pixels(30, 30);
  p.rect(3, 22, 24, 6, C.deck2).hline(3, 22, 24, C.deck4);
  p.rect(6, 6, 18, 17, C.ice1).rect(7, 7, 16, 15, C.ice2).vline(8, 8, 13, C.ice4);
  // Amostra mineral cristalizada (rosa) dentro do bloco de gelo.
  shadedBlob(p, 15, 15, 5, 4, ["#6a2a58", "#9b4386", "#d673c0", "#f2a6e3", "#ffd6f5"], 3, 5, 0.12);
  p.rect(5, 3, 20, 4, C.deck3).hline(5, 3, 20, C.deck5);
  return p.outline(C.ink);
}

export function buildCryoSprites() {
  const sprites = [];
  const add = (name, pixels, kind, extra = {}) => sprites.push({ name, pixels, meta: { kind, ...extra } });
  const prop = (name, pixels, extra = {}) => add(name, pixels, "prop", { ax: Math.floor(pixels.w / 2), ay: pixels.h - 2, ...extra });

  add("tile-snow-a", snow(1101), "tile");
  add("tile-snow-b", snow(1102), "tile");
  add("tile-snow-c", snow(1103), "tile");
  add("tile-snow-fresh", snow(1104, true), "tile");
  add("tile-blackice-a", blackIce(1111), "tile");
  add("tile-blackice-b", blackIce(1112), "tile");
  add("tile-drift-a", drift(1121), "tile");
  add("tile-drift-b", drift(1122), "tile");
  add("tile-walk-a", walkway(1131), "tile");
  add("tile-walk-b", walkway(1132), "tile");
  add("tile-deck", deck(0), "tile");
  add("tile-deck-strip", deck(1), "tile");
  add("tile-deck-light", deck(2), "tile");
  add("tile-glacier-a", glacier(1141), "tile");
  add("tile-glacier-b", glacier(1142), "tile");

  add("decal-crevasse", crevasse(160, 1201), "decal");
  add("decal-crevasse-s", crevasse(80, 1202), "decal");
  add("decal-frost", frostPatch(1211), "decal");
  add("decal-frost-b", frostPatch(1212), "decal");
  add("decal-puddle", frozenPuddle(1221), "decal");
  add("decal-coolant", coolantSpill(1231), "decal");
  add("decal-sled", sledTracks(1241), "decal");
  add("decal-sled-b", sledTracks(1242), "decal");
  add("decal-boots", bootPrints(), "decal");
  add("decal-cables", cableRun(), "decal");

  prop("cryo-pod", cryoPod(false));
  prop("cryo-pod-broken", cryoPod(true));
  prop("lab-module", labModule(false));
  prop("lab-module-wide", labModule(true));
  prop("server-rack", serverRack());
  prop("cryo-reactor", cryoReactor());
  prop("coolant-tank", coolantTank());
  prop("ice-crystal-l", iceCrystal(56, 70, 1301));
  prop("ice-crystal-m", iceCrystal(34, 44, 1302));
  prop("icicle-spire", icicleSpire(1303));
  prop("ice-boulder-l", iceBoulder(46, 30, 1311));
  prop("ice-boulder-m", iceBoulder(28, 18, 1312));
  prop("ice-boulder-s", iceBoulder(14, 10, 1313));
  prop("snow-crate", snowCrate());
  prop("heater", heater());
  prop("radar-mast", radarMast());
  prop("snow-dish", snowDish());
  prop("snowcat", snowcat());
  prop("barrier", barrier());
  prop("specimen", specimen());
  return sprites;
}
