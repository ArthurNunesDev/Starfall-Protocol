// Sprites da Floresta Bioluminescente: mata alienígena à noite, iluminada pela
// própria vegetação (ciano, verde-água e magenta). Luz fraca vindo de cima e da
// esquerda; o brilho das plantas é que dá vida ao cenário.
// Cada pixel da arte vira 2 unidades no mundo do jogo.

import { Pixels, seeded, shadedBlob, glowDot } from "./pixel.js";

const F = Object.freeze({
  ink: "#03080a",
  moss0: "#071512", moss1: "#0b1e1a", moss2: "#102822", moss3: "#16332b", moss4: "#1d4035", moss5: "#275142",
  soil0: "#140f12", soil1: "#1e1619", soil2: "#2a1f21", soil3: "#38292a", soil4: "#4a3634",
  wet0: "#050f14", wet1: "#08171d", wet2: "#0c2027",
  bark0: "#1a1016", bark1: "#2a1a22", bark2: "#3b2530", bark3: "#52343f", bark4: "#6b4552",
  leaf0: "#06231f", leaf1: "#0a3a32", leaf2: "#0f5446", leaf3: "#17705a", leaf4: "#23906f",
  cyan0: "#0d4f5c", cyan1: "#1d90a3", cyan2: "#45d6e6", cyan3: "#aef8ff",
  mint0: "#14604a", mint1: "#25a57a", mint2: "#5be8ad", mint3: "#c6ffe6",
  pink0: "#4c1240", pink1: "#8d2477", pink2: "#e04fc1", pink3: "#ffb3ef",
  gold0: "#6b4a12", gold1: "#b5822a", gold2: "#f2c25a", gold3: "#fff0b0",
  stone0: "#151b1f", stone1: "#212a2f", stone2: "#2e3a40", stone3: "#3e4c53", stone4: "#53656c", stone5: "#6f858c",
  cloth0: "#26313a", cloth1: "#3a4a56", cloth2: "#56697a", cloth3: "#7d93a3",
  metal0: "#222a30", metal1: "#36424b", metal2: "#556570", metal3: "#7d909b",
  water0: "#03131c", water1: "#06202d", water2: "#0b3243", water3: "#145067",
});

// ---------- Terreno (32 × 32) ----------

function moss(seed, dense = false) {
  const r = seeded(seed);
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, dense ? F.moss3 : F.moss2);
  p.speckle(0, 0, 32, 32, dense ? [F.moss2, F.moss4, F.moss4] : [F.moss1, F.moss3, F.moss3], 0.24, r);
  // Tufos de capim com ponta clara.
  for (let i = 0; i < (dense ? 7 : 5); i += 1) {
    const x = 2 + Math.floor(r() * 27); const y = 3 + Math.floor(r() * 26);
    p.set(x, y, F.moss5).set(x + 1, y - 1, F.moss4).set(x - 1, y - 1, F.moss4).set(x, y + 1, F.moss1);
  }
  // Raros pontinhos de musgo luminoso.
  if (r() < 0.6) {
    const x = 3 + Math.floor(r() * 26); const y = 3 + Math.floor(r() * 26);
    p.set(x, y, F.mint1).set(x + 1, y, F.mint0);
  }
  return p;
}

function soil(seed) {
  const r = seeded(seed);
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, F.soil2);
  p.speckle(0, 0, 32, 32, [F.soil1, F.soil3, F.soil3], 0.22, r);
  for (let i = 0; i < 4; i += 1) {
    const x = 2 + Math.floor(r() * 27); const y = 2 + Math.floor(r() * 27);
    p.rect(x, y, 2, 1, F.soil4).set(x + 2, y + 1, F.soil0);
  }
  // Folhas caídas.
  for (let i = 0; i < 2; i += 1) {
    const x = 3 + Math.floor(r() * 25); const y = 3 + Math.floor(r() * 25);
    p.set(x, y, F.leaf2).set(x + 1, y, F.leaf3).set(x + 1, y + 1, F.leaf1);
  }
  return p;
}

function marsh(seed) {
  const r = seeded(seed);
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, F.wet1);
  p.speckle(0, 0, 32, 32, [F.wet0, F.wet2, F.moss1], 0.26, r);
  // Reflexos de luz na água rasa.
  for (let i = 0; i < 3; i += 1) {
    const x = 2 + Math.floor(r() * 26); const y = 2 + Math.floor(r() * 28);
    p.hline(x, y, 3, F.cyan0).set(x + 1, y, F.cyan1);
  }
  return p;
}

function roots(seed) {
  const r = seeded(seed);
  const p = moss(seed + 9, true);
  for (let i = 0; i < 3; i += 1) {
    let x = Math.floor(r() * 32); let y = Math.floor(r() * 32);
    const dx = r() < 0.5 ? 1 : -1;
    for (let k = 0; k < 18; k += 1) {
      p.set(x, y, F.bark2).set(x, y + 1, F.bark0);
      x += dx; if (r() < 0.45) y += r() < 0.5 ? 1 : -1;
    }
  }
  return p;
}

// Plataforma de pedra antiga com runas que brilham.
function plate(variant = 0) {
  const r = seeded(60 + variant);
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, F.stone2);
  p.speckle(0, 0, 32, 32, [F.stone1, F.stone3], 0.12, r);
  p.hline(0, 0, 32, F.stone4).vline(0, 0, 32, F.stone4).hline(0, 31, 32, F.stone0).vline(31, 0, 32, F.stone0);
  p.hline(1, 16, 30, F.stone1).vline(16, 1, 30, F.stone1);
  // Musgo nas frestas.
  for (let i = 0; i < 6; i += 1) p.set(Math.floor(r() * 32), r() < 0.5 ? 16 : 15, F.moss3);
  if (variant === 1) {
    // Faixa de runas na borda da plataforma.
    for (let x = 3; x < 30; x += 6) p.rect(x, 13, 3, 1, F.cyan1).rect(x + 1, 12, 1, 3, F.cyan1).set(x + 1, 13, F.cyan3);
  }
  if (variant === 2) {
    p.ring(16, 16, 7, 7, F.cyan1).ring(16, 16, 4, 4, F.cyan0);
    glowDot(p, 16, 16, 3, F.cyan3, F.cyan2);
  }
  return p;
}

// Mata fechada que cerca o mapa.
function thicket(seed) {
  const r = seeded(seed);
  const p = new Pixels(32, 32).rect(0, 0, 32, 32, F.leaf0);
  for (let i = 0; i < 7; i += 1) {
    const x = Math.floor(r() * 32); const y = Math.floor(r() * 32);
    shadedBlob(p, x, y, 5 + r() * 4, 4 + r() * 3, [F.moss0, F.leaf0, F.leaf1, F.leaf2, F.leaf3], i + seed, 6, 0.15);
  }
  for (let i = 0; i < 3; i += 1) p.set(Math.floor(r() * 32), Math.floor(r() * 32), r() < 0.5 ? F.mint1 : F.cyan1);
  return p;
}

// ---------- Decalques ----------

function flowerPatch(seed, palette) {
  const r = seeded(seed);
  const p = new Pixels(30, 20);
  for (let i = 0; i < 11; i += 1) {
    const x = 3 + Math.floor(r() * 24); const y = 3 + Math.floor(r() * 14);
    p.set(x, y + 1, F.leaf2).set(x - 1, y + 1, F.leaf1);
    p.set(x, y, palette[2]).set(x + 1, y, palette[1]).set(x, y - 1, palette[1]);
    if (r() < 0.4) p.set(x, y, palette[3]);
  }
  return p;
}

function fungusRing() {
  const p = new Pixels(40, 26);
  for (let a = 0; a < Math.PI * 2; a += Math.PI / 7) {
    const x = Math.round(20 + Math.cos(a) * 15); const y = Math.round(13 + Math.sin(a) * 9);
    p.rect(x - 1, y - 1, 3, 2, F.cyan1).set(x, y - 1, F.cyan3).set(x, y + 1, F.bark2);
  }
  return p;
}

function leafLitter(seed) {
  const r = seeded(seed);
  const p = new Pixels(60, 30);
  for (let i = 0; i < 40; i += 1) {
    const x = Math.floor(r() * 58); const y = Math.floor(r() * 28);
    if (Math.hypot((x - 30) / 30, (y - 15) / 15) > 1) continue;
    p.set(x, y, [F.leaf1, F.leaf2, F.soil3, F.pink0][Math.floor(r() * 4)]).set(x + 1, y, F.leaf1);
  }
  return p;
}

function rootDecal(seed) {
  const r = seeded(seed);
  const p = new Pixels(70, 24);
  for (let k = 0; k < 3; k += 1) {
    let x = 2; let y = 8 + k * 5;
    while (x < 68) {
      p.set(x, y, F.bark2).set(x, y + 1, F.bark0);
      if (r() < 0.2) p.set(x, y - 1, F.bark3);
      x += 1; if (r() < 0.3) y += r() < 0.5 ? 1 : -1;
      y = Math.max(2, Math.min(21, y));
    }
  }
  return p;
}

// Lago luminoso: margem de musgo, água escura e reflexos.
function pond(rx, ry, seed) {
  const r = seeded(seed);
  const w = rx * 2 + 8; const h = ry * 2 + 8;
  const cx = w / 2; const cy = h / 2;
  const p = new Pixels(w, h);
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const dx = (x - cx) / rx; const dy = (y - cy) / ry;
    const wob = 1 + Math.sin(Math.atan2(dy, dx) * 4 + seed) * 0.07;
    const d = Math.hypot(dx, dy) / wob;
    if (d > 1.12) continue;
    if (d > 1) p.set(x, y, r() < 0.6 ? F.moss4 : F.mint0);
    else if (d > 0.9) p.set(x, y, dy < 0 ? F.water1 : F.water2);
    else p.set(x, y, d < 0.5 && r() < 0.06 ? F.water2 : F.water1);
  }
  for (let i = 0; i < Math.round(rx / 2); i += 1) {
    const x = Math.round(cx + (r() - 0.5) * rx * 1.3); const y = Math.round(cy + (r() - 0.5) * ry * 1.1);
    p.hline(x, y, 3 + Math.floor(r() * 3), F.cyan0).set(x + 1, y, F.cyan1);
  }
  // Vitórias-régias que brilham.
  for (let i = 0; i < Math.round(rx / 5); i += 1) {
    const x = Math.round(cx + (r() - 0.5) * rx * 1.2); const y = Math.round(cy + (r() - 0.5) * ry);
    p.ellipse(x, y, 3, 2, F.leaf3).set(x + 1, y - 1, F.leaf4).set(x - 1, y, F.mint2).set(x, y, F.mint3);
  }
  return p;
}

function spores(seed) {
  const r = seeded(seed);
  const p = new Pixels(36, 24);
  for (let i = 0; i < 16; i += 1) p.set(Math.floor(r() * 36), Math.floor(r() * 24), r() < 0.5 ? F.mint1 : F.cyan1);
  return p;
}

function footsteps() {
  const p = new Pixels(60, 16);
  for (let i = 0; i < 6; i += 1) {
    const x = 4 + i * 9; const y = i % 2 ? 4 : 10;
    p.rect(x, y, 4, 2, F.moss1).set(x + 4, y, F.moss0);
  }
  return p;
}

// ---------- Estruturas ----------

// Árvore gigante: tronco retorcido com veias que brilham e copa larga.
function giantTree(seed, glow = F.cyan2) {
  const r = seeded(seed);
  const p = new Pixels(96, 132);
  // Raízes na base.
  for (const [x0, x1] of [[30, 14], [40, 30], [56, 70], [62, 84], [46, 50]]) p.line(48, 116, x1, 126 + Math.floor(r() * 3), F.bark2).line(48, 117, x1, 127, F.bark1);
  // Tronco.
  for (let y = 54; y < 124; y += 1) {
    const sway = Math.round(Math.sin(y / 14 + seed) * 2);
    const half = 7 + Math.round((y - 54) / 12);
    for (let x = -half; x <= half; x += 1) {
      const light = -x / half;
      p.set(48 + sway + x, y, light > 0.4 ? F.bark3 : light > -0.2 ? F.bark2 : F.bark1);
    }
    if (y % 5 === 0) p.set(48 + sway - Math.floor(half / 2), y, F.bark4);
  }
  // Veias luminosas subindo pelo tronco.
  let vx = 44; for (let y = 120; y > 60; y -= 1) { p.set(vx, y, glow); if (r() < 0.3) vx += r() < 0.5 ? 1 : -1; }
  let wx = 53; for (let y = 118; y > 70; y -= 1) { p.set(wx, y, F.mint1); if (r() < 0.3) wx += r() < 0.5 ? 1 : -1; }
  // Copa em camadas.
  const leaves = [F.leaf0, F.leaf1, F.leaf2, F.leaf3, F.leaf4];
  shadedBlob(p, 48, 40, 44, 26, leaves, seed, 7, 0.1);
  shadedBlob(p, 30, 32, 22, 16, leaves, seed + 2, 6, 0.12);
  shadedBlob(p, 66, 30, 24, 17, leaves, seed + 4, 6, 0.12);
  shadedBlob(p, 46, 18, 22, 14, leaves, seed + 6, 6, 0.12);
  // Frutos/flores luminosos pendurados.
  for (let i = 0; i < 9; i += 1) {
    const x = 12 + Math.floor(r() * 72); const y = 20 + Math.floor(r() * 36);
    if (!p.get(x, y)) continue;
    glowDot(p, x, y, 2, i % 3 === 0 ? F.pink3 : F.cyan3, i % 3 === 0 ? F.pink1 : F.cyan1);
  }
  return p.outline(F.ink);
}

function smallTree(seed) {
  const r = seeded(seed);
  const p = new Pixels(48, 70);
  for (let y = 34; y < 66; y += 1) {
    const half = 3 + Math.round((y - 34) / 14);
    for (let x = -half; x <= half; x += 1) p.set(24 + x, y, x < 0 ? F.bark3 : F.bark1);
  }
  p.line(24, 64, 14, 68, F.bark2).line(24, 64, 34, 68, F.bark1);
  const leaves = [F.leaf0, F.leaf1, F.leaf2, F.leaf3, F.leaf4];
  shadedBlob(p, 24, 24, 21, 18, leaves, seed, 6, 0.12);
  shadedBlob(p, 18, 16, 11, 9, leaves, seed + 3, 5, 0.12);
  for (let i = 0; i < 5; i += 1) {
    const x = 8 + Math.floor(r() * 32); const y = 10 + Math.floor(r() * 26);
    if (p.get(x, y)) glowDot(p, x, y, 1, F.mint3, F.mint1);
  }
  return p.outline(F.ink);
}

// Cogumelo gigante: chapéu brilhante com pintas e lamelas por baixo.
function giantMushroom(palette, seed) {
  const p = new Pixels(56, 64);
  for (let y = 26; y < 60; y += 1) {
    const half = 5 + Math.round(Math.max(0, y - 50) / 3);
    for (let x = -half; x <= half; x += 1) p.set(28 + x, y, x < -1 ? "#9fb3b0" : x < 2 ? "#74888a" : "#4d5d60");
  }
  p.hline(22, 40, 12, "#5a6766");
  // Lamelas (embaixo do chapéu).
  p.ellipse(28, 26, 24, 5, palette[0]);
  for (let x = 6; x < 50; x += 3) p.set(x, 27, palette[1]);
  shadedBlob(p, 28, 18, 26, 13, palette, seed, 4, 0.04);
  // Apaga a metade de baixo do chapéu para ficar em cúpula.
  for (let y = 24; y < 32; y += 1) for (let x = 0; x < 56; x += 1) if (p.get(x, y) && y > 25 && Math.abs(x - 28) > 22) p.data[y * 56 + x] = null;
  for (const [x, y, rr] of [[18, 12, 3], [34, 9, 2], [40, 16, 3], [24, 19, 2], [12, 18, 2]]) glowDot(p, x, y, rr, "#ffffff", palette[4]);
  return p.outline(F.ink);
}

function mushroomCluster(seed) {
  const r = seeded(seed);
  const p = new Pixels(40, 28);
  for (let i = 0; i < 5; i += 1) {
    const x = 6 + Math.floor(r() * 28); const h = 6 + Math.floor(r() * 9); const base = 25 - Math.floor(r() * 3);
    p.vline(x, base - h, h, "#a7b6b4").vline(x + 1, base - h, h, "#6d7c7b");
    const cap = 3 + Math.floor(r() * 3);
    shadedBlob(p, x + 0.5, base - h - 1, cap, cap * 0.6, [F.cyan0, F.cyan1, F.cyan2, F.cyan2, F.cyan3], i, 3, 0.02);
  }
  return p.outline(F.ink);
}

// Flor-bulbo alta que acende como lanterna.
function bulbFlower(palette) {
  const p = new Pixels(22, 50);
  p.line(11, 48, 10, 18, F.leaf2).line(12, 48, 11, 18, F.leaf1);
  p.ellipse(6, 36, 5, 2, F.leaf3).ellipse(16, 30, 5, 2, F.leaf2).set(3, 36, F.leaf4);
  shadedBlob(p, 10.5, 11, 7, 9, palette, 3, 4, 0.03);
  glowDot(p, 10, 10, 3, "#ffffff", palette[4]);
  p.set(10, 1, palette[3]).set(9, 2, palette[3]).set(11, 2, palette[3]);
  return p.outline(F.ink);
}

function glowBush(seed) {
  const r = seeded(seed);
  const p = new Pixels(40, 26);
  shadedBlob(p, 20, 15, 18, 10, [F.leaf0, F.leaf1, F.leaf2, F.leaf3, F.leaf4], seed, 7, 0.14);
  for (let i = 0; i < 7; i += 1) {
    const x = 5 + Math.floor(r() * 30); const y = 7 + Math.floor(r() * 14);
    if (p.get(x, y)) p.set(x, y, i % 2 ? F.mint3 : F.cyan3).set(x + 1, y, i % 2 ? F.mint1 : F.cyan1);
  }
  return p.outline(F.ink);
}

function fallenLog(seed) {
  const r = seeded(seed);
  const p = new Pixels(84, 26);
  for (let x = 6; x < 76; x += 1) {
    for (let y = 6; y < 22; y += 1) {
      const t = (y - 6) / 16;
      p.set(x, y, t < 0.25 ? F.bark3 : t < 0.6 ? F.bark2 : F.bark1);
    }
    if (x % 7 === 0) p.vline(x, 8, 12, F.bark0);
  }
  // Ponta cortada (anéis) à direita.
  p.ellipse(76, 14, 5, 8, F.bark3).ring(76, 14, 3, 5, F.bark1).set(76, 14, F.bark4);
  // Musgo e fungos brilhantes por cima.
  for (let x = 8; x < 72; x += 1) if (r() < 0.5) p.set(x, 6, F.moss5).set(x, 5, r() < 0.3 ? F.moss4 : null);
  for (let i = 0; i < 4; i += 1) {
    const x = 12 + Math.floor(r() * 56);
    p.rect(x, 3, 3, 2, F.cyan2).set(x + 1, 3, F.cyan3);
  }
  return p.outline(F.ink);
}

function mossRock(w, h, seed) {
  const r = seeded(seed);
  const p = new Pixels(w + 4, h + 4);
  shadedBlob(p, (w + 4) / 2, (h + 4) / 2, w / 2, h / 2, [F.stone1, F.stone2, F.stone3, F.stone4, F.stone5], seed, 5, 0.08);
  // Manto de musgo por cima.
  for (let y = 0; y < (h + 4) * 0.55; y += 1) for (let x = 0; x < w + 4; x += 1) {
    if (p.get(x, y) && r() < 0.75 - y / (h + 4)) p.set(x, y, r() < 0.5 ? F.moss4 : F.moss5);
  }
  if (r() < 0.6) glowDot(p, Math.floor(w * 0.3) + 2, Math.floor(h * 0.3) + 2, 1, F.mint3, F.mint1);
  return p.outline(F.ink);
}

// Ruínas de uma civilização antiga, com runas que ainda brilham.
function ruinPillar(height, broken, seed) {
  const r = seeded(seed);
  const p = new Pixels(26, height + 8);
  p.rect(2, height, 22, 6, F.stone2).hline(2, height, 22, F.stone4).hline(2, height + 5, 22, F.stone0);
  const top = broken ? 10 : 6;
  for (let y = top; y < height; y += 1) {
    p.hline(5, y, 6, F.stone4).hline(11, y, 6, F.stone3).hline(17, y, 4, F.stone2);
  }
  if (broken) {
    for (let x = 5; x < 21; x += 1) for (let y = top; y < top + 5; y += 1) if (r() < (x - 5) / 16) p.data[y * 26 + x] = null;
  } else {
    p.rect(3, 2, 20, 4, F.stone4).hline(3, 2, 20, F.stone5).hline(3, 5, 20, F.stone1);
  }
  for (let y = top + 8; y < height - 4; y += 9) p.rect(11, y, 4, 4, F.cyan1).set(12, y + 1, F.cyan3).set(13, y + 2, F.cyan2);
  for (let i = 0; i < 12; i += 1) p.tint(5 + Math.floor(r() * 16), top + Math.floor(r() * (height - top)), F.moss4);
  return p.outline(F.ink);
}

function ruinArch() {
  const p = new Pixels(92, 76);
  p.stamp(ruinPillar(64, false, 3), 0, 2).stamp(ruinPillar(64, false, 5), 66, 2);
  for (let x = 10; x < 82; x += 1) {
    const arch = Math.round(Math.sqrt(Math.max(0, 1 - ((x - 46) / 36) ** 2)) * 10);
    for (let y = 4 - Math.floor(arch / 3); y < 14 - arch; y += 1) p.set(x, y + 6, y < 6 - arch / 3 ? F.stone4 : F.stone3);
  }
  p.rect(40, 2, 12, 8, F.stone4).rect(43, 4, 6, 4, F.cyan1).rect(45, 5, 2, 2, F.cyan3);
  for (let x = 14; x < 80; x += 5) p.set(x, 8, F.moss5);
  return p.outline(F.ink);
}

function ruinWall(seed) {
  const r = seeded(seed);
  const p = new Pixels(84, 34);
  for (let row = 0; row < 4; row += 1) {
    const y = 6 + row * 6;
    for (let x = (row % 2) * 6; x < 84; x += 12) {
      const h = row === 0 ? 4 + Math.floor(r() * 3) : 6;
      if (row === 0 && r() < 0.3) continue;
      p.rect(x + 1, y + (6 - h), 11, h, F.stone3).hline(x + 1, y + (6 - h), 11, F.stone5).hline(x + 1, y + 5, 11, F.stone1);
    }
  }
  p.rect(0, 30, 84, 4, F.stone1);
  for (let i = 0; i < 16; i += 1) p.tint(Math.floor(r() * 84), 6 + Math.floor(r() * 10), F.moss5);
  p.rect(38, 16, 6, 6, F.cyan1).set(40, 18, F.cyan3).set(41, 19, F.cyan3);
  return p.outline(F.ink);
}

// Altar central com um cristal que flutua.
function shrine() {
  const p = new Pixels(56, 74);
  p.ellipse(28, 66, 26, 7, F.stone1).ellipse(28, 64, 24, 6, F.stone3).ellipse(28, 63, 22, 5, F.stone4);
  p.ring(28, 64, 18, 4, F.cyan1);
  p.rect(18, 46, 20, 16, F.stone3).rect(18, 46, 20, 3, F.stone5).vline(37, 46, 16, F.stone1);
  p.rect(25, 51, 6, 6, F.cyan1).rect(27, 53, 2, 2, F.cyan3);
  // Cristal flutuante.
  const crystal = [[28, 8], [36, 22], [28, 38], [20, 22]];
  for (let y = 8; y <= 38; y += 1) {
    const t = y < 22 ? (y - 8) / 14 : (38 - y) / 16;
    const half = Math.round(t * 8);
    for (let x = -half; x <= half; x += 1) p.set(28 + x, y, x < -half / 3 ? F.cyan3 : x < half / 3 ? F.cyan2 : F.cyan1);
  }
  p.line(crystal[0][0], crystal[0][1], crystal[2][0], crystal[2][1], F.cyan3);
  return p.outline(F.ink);
}

function spireCrystal(palette, seed) {
  const r = seeded(seed);
  const p = new Pixels(36, 46);
  const shard = (cx, base, h, w) => {
    for (let y = base - h; y < base; y += 1) {
      const t = (y - (base - h)) / h;
      const half = Math.max(0, Math.round(t * w));
      for (let x = -half; x <= half; x += 1) p.set(cx + x, y, x < 0 ? palette[3] : x === 0 ? palette[2] : palette[1]);
    }
    p.set(cx, base - h, "#ffffff");
  };
  shard(18, 44, 40, 5); shard(9, 44, 24, 3); shard(27, 44, 28, 4); shard(14, 44, 14, 2);
  p.hline(4, 44, 28, palette[0]);
  for (let i = 0; i < 4; i += 1) p.tint(8 + Math.floor(r() * 20), 10 + Math.floor(r() * 30), palette[3]);
  return p.outline(F.ink);
}

// Acampamento da expedição.
function tent(color0, color1, color2) {
  const p = new Pixels(64, 46);
  for (let y = 6; y < 42; y += 1) {
    const t = (y - 6) / 36;
    const half = Math.round(4 + t * 28);
    for (let x = -half; x <= half; x += 1) p.set(32 + x, y, x < -half / 3 ? color2 : x < half / 3 ? color1 : color0);
  }
  p.line(32, 4, 32, 42, F.cloth3);
  // Entrada escura e luz de dentro.
  for (let y = 22; y < 42; y += 1) { const half = Math.round((y - 22) / 2.4); p.hline(32 - half, y, half * 2 + 1, "#0b1218"); }
  p.rect(29, 36, 7, 6, F.gold1).rect(31, 38, 3, 3, F.gold2);
  p.line(4, 42, 0, 45, F.metal2).line(60, 42, 63, 45, F.metal2);
  return p.outline(F.ink);
}

function generator() {
  const p = new Pixels(40, 34);
  p.rect(2, 8, 36, 10, F.metal3).hline(2, 8, 36, "#a5b5be").rect(2, 18, 36, 14, F.metal1).hline(2, 31, 36, F.metal0);
  for (let x = 6; x < 26; x += 4) p.vline(x, 20, 9, F.metal0);
  p.rect(28, 20, 7, 8, "#0b1218").rect(29, 22, 5, 2, F.mint2).rect(29, 25, 3, 1, F.cyan2);
  p.rect(8, 2, 6, 6, F.metal2).rect(9, 0, 4, 2, F.metal1);
  p.stripes(2, 14, 36, 3, F.gold2, "#16110a", 3);
  return p.outline(F.ink);
}

function cargoCrate() {
  const p = new Pixels(26, 24);
  p.rect(0, 0, 26, 9, "#4b6a5a").hline(0, 0, 26, "#6d9180").rect(0, 9, 26, 15, "#35503f").hline(0, 23, 26, "#1d2d24");
  p.rect(9, 12, 8, 6, "#1d2d24").rect(10, 13, 6, 4, F.mint1).set(12, 14, F.mint3);
  p.vline(0, 0, 24, "#6d9180").vline(25, 0, 24, "#1d2d24");
  return p.outline(F.ink);
}

function lanternPost() {
  const p = new Pixels(16, 48);
  p.ellipse(8, 45, 5, 2, F.metal0).rect(7, 12, 2, 33, F.metal2).vline(7, 12, 33, F.metal3);
  p.hline(4, 10, 9, F.metal3);
  p.rect(4, 2, 8, 9, F.gold1).rect(5, 3, 6, 7, F.gold2).rect(6, 4, 3, 4, F.gold3);
  return p.outline(F.ink);
}

function scanner() {
  const p = new Pixels(30, 56);
  p.line(15, 52, 6, 54, F.metal2).line(15, 52, 24, 54, F.metal2).line(15, 52, 15, 54, F.metal2);
  p.rect(14, 18, 3, 34, F.metal2).vline(14, 18, 34, F.metal3);
  p.ellipse(15, 12, 12, 6, F.metal3).ellipse(15, 13, 9, 4, F.metal1).rect(14, 2, 3, 10, F.metal2);
  glowDot(p, 15, 2, 2, F.pink3, F.pink1);
  return p.outline(F.ink);
}

function seedPod(palette) {
  const p = new Pixels(34, 34);
  shadedBlob(p, 17, 19, 14, 13, [F.bark0, F.bark1, F.bark2, F.bark3, F.bark4], 7, 6, 0.05);
  for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) p.line(17, 19, Math.round(17 + Math.cos(a) * 11), Math.round(19 + Math.sin(a) * 10), palette[1]);
  glowDot(p, 17, 17, 4, "#ffffff", palette[2]);
  return p.outline(F.ink);
}

function vineStalk(seed) {
  const r = seeded(seed);
  const p = new Pixels(30, 64);
  for (let k = 0; k < 3; k += 1) {
    let x = 9 + k * 6;
    for (let y = 62; y > 6 + k * 5; y -= 1) {
      p.set(x, y, F.leaf2).set(x + 1, y, F.leaf1);
      if (y % 6 === 0) p.set(x - 1, y, F.leaf3).set(x + 2, y + 1, F.leaf3);
      if (r() < 0.25) x += r() < 0.5 ? 1 : -1;
    }
    glowDot(p, x, 6 + k * 5, 2, k === 1 ? F.pink3 : F.mint3, k === 1 ? F.pink1 : F.mint1);
  }
  return p.outline(F.ink);
}

export function buildForestSprites() {
  const sprites = [];
  const add = (name, pixels, kind, extra = {}) => sprites.push({ name, pixels, meta: { kind, ...extra } });
  const prop = (name, pixels, extra = {}) => add(name, pixels, "prop", { ax: Math.floor(pixels.w / 2), ay: pixels.h - 2, ...extra });
  const cyan = [F.cyan0, F.cyan1, F.cyan2, F.cyan2, F.cyan3];
  const pink = [F.pink0, F.pink1, F.pink2, F.pink2, F.pink3];
  const mint = [F.mint0, F.mint1, F.mint2, F.mint2, F.mint3];

  add("tile-moss-a", moss(401), "tile");
  add("tile-moss-b", moss(402), "tile");
  add("tile-moss-c", moss(403), "tile");
  add("tile-moss-dense", moss(404, true), "tile");
  add("tile-moss-dense-b", moss(405, true), "tile");
  add("tile-soil-a", soil(411), "tile");
  add("tile-soil-b", soil(412), "tile");
  add("tile-marsh-a", marsh(421), "tile");
  add("tile-marsh-b", marsh(422), "tile");
  add("tile-roots-a", roots(431), "tile");
  add("tile-roots-b", roots(432), "tile");
  add("tile-plate", plate(0), "tile");
  add("tile-plate-rune", plate(1), "tile");
  add("tile-plate-glow", plate(2), "tile");
  add("tile-thicket-a", thicket(441), "tile");
  add("tile-thicket-b", thicket(442), "tile");

  add("decal-flowers-cyan", flowerPatch(501, cyan), "decal");
  add("decal-flowers-pink", flowerPatch(502, pink), "decal");
  add("decal-flowers-mint", flowerPatch(503, mint), "decal");
  add("decal-fungus-ring", fungusRing(), "decal");
  add("decal-leaves", leafLitter(511), "decal");
  add("decal-leaves-b", leafLitter(512), "decal");
  add("decal-roots", rootDecal(521), "decal");
  add("decal-pond-s", pond(16, 10, 531), "decal");
  add("decal-pond-l", pond(72, 44, 532), "decal");
  add("decal-spores", spores(541), "decal");
  add("decal-steps", footsteps(), "decal");

  prop("giant-tree", giantTree(601));
  prop("giant-tree-pink", giantTree(602, F.pink2));
  prop("small-tree", smallTree(611));
  prop("small-tree-b", smallTree(612));
  prop("mushroom-cyan", giantMushroom(cyan, 621));
  prop("mushroom-pink", giantMushroom(pink, 622));
  prop("mushroom-cluster", mushroomCluster(631));
  prop("bulb-cyan", bulbFlower(cyan));
  prop("bulb-pink", bulbFlower(pink));
  prop("glow-bush", glowBush(641));
  prop("glow-bush-b", glowBush(642));
  prop("fallen-log", fallenLog(651));
  prop("moss-rock-l", mossRock(44, 30, 661));
  prop("moss-rock-m", mossRock(26, 18, 662));
  prop("moss-rock-s", mossRock(14, 10, 663));
  prop("ruin-pillar", ruinPillar(58, false, 671));
  prop("ruin-pillar-broken", ruinPillar(40, true, 672));
  prop("ruin-arch", ruinArch());
  prop("ruin-wall", ruinWall(681));
  prop("shrine", shrine());
  prop("spire-cyan", spireCrystal(cyan, 691));
  prop("spire-pink", spireCrystal(pink, 692));
  prop("tent", tent(F.cloth0, F.cloth1, F.cloth2));
  prop("tent-b", tent("#2d2a1a", "#4a452a", "#6d6640"));
  prop("generator", generator());
  prop("cargo-crate", cargoCrate());
  prop("lantern-post", lanternPost());
  prop("scanner", scanner());
  prop("seed-pod", seedPod(pink));
  prop("vine-stalk", vineStalk(701));
  return sprites;
}
