// Biblioteca mínima para desenhar pixel art por código.
// Cada sprite é uma grade de cores; no fim vira um canvas sem suavização.

export function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export class Pixels {
  constructor(width, height) {
    this.w = width;
    this.h = height;
    this.data = new Array(width * height).fill(null);
  }

  inside(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  get(x, y) { return this.inside(x, y) ? this.data[y * this.w + x] : null; }

  set(x, y, color) {
    x = Math.floor(x); y = Math.floor(y);
    if (color && this.inside(x, y)) this.data[y * this.w + x] = color;
    return this;
  }

  // Pinta só onde já existe cor (útil para sombrear dentro de uma forma).
  tint(x, y, color) {
    if (this.get(Math.floor(x), Math.floor(y))) this.set(x, y, color);
    return this;
  }

  rect(x, y, w, h, color) {
    for (let j = 0; j < h; j += 1) for (let i = 0; i < w; i += 1) this.set(x + i, y + j, color);
    return this;
  }

  frame(x, y, w, h, color) {
    this.hline(x, y, w, color).hline(x, y + h - 1, w, color);
    this.vline(x, y, h, color).vline(x + w - 1, y, h, color);
    return this;
  }

  hline(x, y, length, color) { for (let i = 0; i < length; i += 1) this.set(x + i, y, color); return this; }
  vline(x, y, length, color) { for (let i = 0; i < length; i += 1) this.set(x, y + i, color); return this; }

  line(x0, y0, x1, y1, color) {
    let dx = Math.abs(x1 - x0); let dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1; const sy = y0 < y1 ? 1 : -1;
    let error = dx + dy;
    for (let guard = 0; guard < 4096; guard += 1) {
      this.set(x0, y0, color);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * error;
      if (e2 >= dy) { error += dy; x0 += sx; }
      if (e2 <= dx) { error += dx; y0 += sy; }
    }
    return this;
  }

  ellipse(cx, cy, rx, ry, color) {
    for (let y = -ry; y <= ry; y += 1) {
      for (let x = -rx; x <= rx; x += 1) {
        if ((x * x) / (rx * rx + 0.3) + (y * y) / (ry * ry + 0.3) <= 1) this.set(cx + x, cy + y, color);
      }
    }
    return this;
  }

  ring(cx, cy, rx, ry, color) {
    for (let a = 0; a < Math.PI * 2; a += 0.02) this.set(Math.round(cx + Math.cos(a) * rx), Math.round(cy + Math.sin(a) * ry), color);
    return this;
  }

  // Xadrez de duas cores: transição suave sem gradiente.
  dither(x, y, w, h, color, parity = 0) {
    for (let j = 0; j < h; j += 1) for (let i = 0; i < w; i += 1) if ((i + j + parity) % 2 === 0) this.set(x + i, y + j, color);
    return this;
  }

  speckle(x, y, w, h, colors, density, random) {
    for (let j = 0; j < h; j += 1) {
      for (let i = 0; i < w; i += 1) {
        if (random() < density) this.set(x + i, y + j, colors[Math.floor(random() * colors.length)]);
      }
    }
    return this;
  }

  // Listras diagonais (faixa de perigo).
  stripes(x, y, w, h, colorA, colorB, size = 4) {
    for (let j = 0; j < h; j += 1) for (let i = 0; i < w; i += 1) {
      this.set(x + i, y + j, Math.floor((i + j) / size) % 2 === 0 ? colorA : colorB);
    }
    return this;
  }

  // Contorno de 1 pixel ao redor de tudo que foi pintado.
  outline(color) {
    const filled = this.data.map((value) => value !== null);
    for (let y = 0; y < this.h; y += 1) {
      for (let x = 0; x < this.w; x += 1) {
        if (filled[y * this.w + x]) continue;
        const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
          const nx = x + dx; const ny = y + dy;
          return this.inside(nx, ny) && filled[ny * this.w + nx];
        });
        if (near) this.data[y * this.w + x] = color;
      }
    }
    return this;
  }

  // Copia outro sprite por cima (camadas).
  stamp(other, ox, oy) {
    for (let y = 0; y < other.h; y += 1) for (let x = 0; x < other.w; x += 1) this.set(ox + x, oy + y, other.get(x, y));
    return this;
  }

  rotate90() {
    const result = new Pixels(this.h, this.w);
    for (let y = 0; y < this.h; y += 1) for (let x = 0; x < this.w; x += 1) result.set(this.h - 1 - y, x, this.get(x, y));
    return result;
  }

  flipX() {
    const result = new Pixels(this.w, this.h);
    for (let y = 0; y < this.h; y += 1) for (let x = 0; x < this.w; x += 1) result.set(this.w - 1 - x, y, this.get(x, y));
    return result;
  }

  toCanvas() {
    const canvas = document.createElement("canvas");
    canvas.width = this.w;
    canvas.height = this.h;
    const ctx = canvas.getContext("2d");
    const image = ctx.createImageData(this.w, this.h);
    this.data.forEach((color, index) => {
      if (!color) return;
      const value = parseInt(color.slice(1, 7), 16);
      const alpha = color.length === 9 ? parseInt(color.slice(7, 9), 16) : 255;
      image.data.set([(value >> 16) & 255, (value >> 8) & 255, value & 255, alpha], index * 4);
    });
    ctx.putImageData(image, 0, 0);
    return canvas;
  }
}

// Empacota sprites em prateleiras e devolve o atlas e as coordenadas.
export function packAtlas(entries, maxWidth = 1024, padding = 2) {
  const sorted = [...entries].sort((a, b) => b.pixels.h - a.pixels.h);
  let x = padding; let y = padding; let shelf = 0;
  const frames = {};
  for (const entry of sorted) {
    const { w, h } = entry.pixels;
    if (x + w + padding > maxWidth) { x = padding; y += shelf + padding; shelf = 0; }
    frames[entry.name] = { x, y, w, h, ...entry.meta };
    x += w + padding;
    shelf = Math.max(shelf, h);
  }
  const canvas = document.createElement("canvas");
  canvas.width = maxWidth;
  canvas.height = y + shelf + padding;
  const ctx = canvas.getContext("2d");
  for (const entry of sorted) {
    const frame = frames[entry.name];
    ctx.drawImage(entry.pixels.toCanvas(), frame.x, frame.y);
  }
  return { canvas, frames };
}
