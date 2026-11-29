// Logotipo em pixel art desenhado por código (mesma linguagem visual dos mapas).
// Cada letra é uma grade 5 × 7; cada pixel da letra vira 2 × 2 "subpixels", o
// que permite contorno, brilho no topo e degradê pontilhado sem perder o
// aspecto de pixel. O canvas é pequeno e ampliado com image-rendering: pixelated.

const GLYPHS = Object.freeze({
  S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
  T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  F: ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
  L: ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
  P: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  C: [".####", "#....", "#....", "#....", "#....", "#....", ".####"],
  " ": [".....", ".....", ".....", ".....", ".....", ".....", "....."],
});

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

// Degradê de cima para baixo (subpixels): luz das estrelas → ciano → violeta.
const TITLE_BANDS = ["#ffffff", "#e9fbff", "#bff3ff", "#8fe6fb", "#5fcdf0", "#4aa4e6", "#4b78d8", "#5a56c8"];
const SUB_BANDS = ["#d8fbff", "#9cecf8", "#69e5f5", "#45b8d6"];

function textMask(text, gap) {
  const letters = [...text].map((char) => GLYPHS[char] ?? GLYPHS[" "]);
  const width = letters.length * 5 + (letters.length - 1) * gap;
  const mask = Array.from({ length: 7 }, () => new Array(width).fill(false));
  letters.forEach((glyph, index) => {
    const x0 = index * (5 + gap);
    glyph.forEach((row, y) => [...row].forEach((cell, x) => { if (cell === "#") mask[y][x0 + x] = true; }));
  });
  return mask;
}

// Desenha um texto em subpixels: preenchimento com degradê pontilhado, brilho
// na primeira linha, contorno escuro e sombra deslocada.
function drawText(ctx, text, ox, oy, { gap, bands, outline, shadow, cell = 2 }) {
  const mask = textMask(text, gap);
  const h = 7 * cell; const w = mask[0].length * cell;
  const filled = (x, y) => x >= 0 && y >= 0 && x < w && y < h && mask[Math.floor(y / cell)][Math.floor(x / cell)];
  const put = (x, y, color) => { ctx.fillStyle = color; ctx.fillRect(ox + x, oy + y, 1, 1); };
  // Sombra (para baixo e à direita) e contorno.
  for (let y = -1; y <= h + 1; y += 1) for (let x = -1; x <= w + 1; x += 1) {
    if (filled(x, y)) continue;
    if (filled(x - 1, y - 1) || filled(x - 2, y - 2)) put(x, y, shadow);
  }
  for (let y = -1; y <= h; y += 1) for (let x = -1; x <= w; x += 1) {
    if (filled(x, y)) continue;
    if (filled(x + 1, y) || filled(x - 1, y) || filled(x, y + 1) || filled(x, y - 1)) put(x, y, outline);
  }
  for (let y = 0; y < h; y += 1) {
    const position = (y / (h - 1)) * (bands.length - 1);
    const base = Math.floor(position);
    const blend = position - base;
    for (let x = 0; x < w; x += 1) {
      if (!filled(x, y)) continue;
      const threshold = BAYER[(y % 4) * 4 + (x % 4)] / 16;
      let color = bands[Math.min(bands.length - 1, base + (blend > threshold ? 1 : 0))];
      // Brilho no topo de cada traço e borda escura embaixo.
      if (!filled(x, y - 1)) color = "#ffffff";
      else if (!filled(x, y + 1)) color = bands[bands.length - 1];
      put(x, y, color);
    }
  }
  return { width: w, height: h };
}

// Pequeno meteoro caindo ao lado do título: o "starfall" do nome.
function drawMeteor(ctx, x, y) {
  const trail = ["#ffe7b8", "#ffc46b", "#ff9a3c", "#e0621f", "#9c3a17", "#5a2414"];
  for (let i = 0; i < 12; i += 1) {
    const color = trail[Math.min(trail.length - 1, Math.floor(i / 2))];
    ctx.fillStyle = color;
    ctx.fillRect(x + i * 2, y - i, 2, 1);
    if (i < 8) ctx.fillRect(x + i * 2 + 1, y - i - 1, 1, 1);
  }
  ctx.fillStyle = "#ffffff"; ctx.fillRect(x - 1, y, 3, 2); ctx.fillRect(x, y - 1, 1, 4);
}

export function buildLogoCanvas() {
  const canvas = document.createElement("canvas");
  const titleWidth = (8 * 5 + 7) * 2;
  const subWidth = 8 * 5 + 7 * 3;
  const margin = 4;
  canvas.width = Math.max(titleWidth, subWidth) + margin * 2 + 4;
  canvas.height = margin + 2 + 14 + 5 + 7 + margin + 2;
  const ctx = canvas.getContext("2d");
  drawText(ctx, "STARFALL", margin, margin + 2, { gap: 1, bands: TITLE_BANDS, outline: "#070a1c", shadow: "#2a1d5c" });
  // "PROTOCOL" na metade do tamanho (1 pixel por pixel da letra), bem espaçado.
  drawText(ctx, "PROTOCOL", margin + 2, margin + 2 + 14 + 5, { gap: 3, bands: SUB_BANDS, outline: "#070a1c", shadow: "#123a52", cell: 1 });
  // O meteoro cai no espaço livre à direita de "PROTOCOL", sem encostar nas letras.
  drawMeteor(ctx, margin + 2 + subWidth + 15, margin + 2 + 14 + 5 + 5);
  return canvas;
}

// Coloca o logotipo dentro de um elemento (o texto continua para leitores de tela).
// A escala é sempre um número inteiro, para os pixels ficarem nítidos, e também
// respeita a altura da janela (telas baixas, como notebooks, ganham logo menor).
export function mountPixelLogo(element, { maxWidth = 560, minScale = 2, heightShare = 0.22 } = {}) {
  if (!element || element.querySelector("canvas.pixel-logo")) return;
  const canvas = buildLogoCanvas();
  canvas.className = "pixel-logo";
  canvas.setAttribute("aria-hidden", "true");
  element.prepend(canvas);
  const fit = () => {
    const available = Math.min(maxWidth, element.parentElement?.clientWidth || window.innerWidth);
    const byWidth = Math.floor(available / canvas.width);
    const byHeight = Math.floor((window.innerHeight * heightShare) / canvas.height);
    const scale = Math.max(minScale, Math.min(byWidth, byHeight));
    canvas.style.width = `${canvas.width * scale}px`;
    canvas.style.height = `${canvas.height * scale}px`;
  };
  fit();
  new ResizeObserver(fit).observe(element.parentElement ?? element);
  window.addEventListener("resize", fit);
}
