import { settings } from "../core/Settings.js";

const TILE = 64;
const CHUNK = 512;
const MAX_CHUNKS = 36;

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Falha ao carregar ${url}`));
    image.src = url;
  });
}

// Cenário de um mapa em pixel art: piso, decalques, estruturas, sombras e luzes.
// Cada mapa fornece o próprio atlas, a planta e o estilo de sombra e atmosfera.
export class MapScenery {
  #atlasUrl;
  #getLayout;
  #shadow;
  #vignette;
  #dust;
  #atlas = null;
  #frames = null;
  #scale = 2;
  #loading = null;
  #layouts = new Map();
  #chunks = new Map();
  #silhouettes = new Map();
  #glows = new Map();

  constructor({ atlasUrl, getLayout, shadow = {}, vignette = "2, 6, 12", dust = false }) {
    this.#atlasUrl = atlasUrl;
    this.#getLayout = getLayout;
    this.#shadow = { alpha: 0.32, skew: -0.55, squash: -0.3, ...shadow };
    this.#vignette = vignette;
    this.#dust = dust;
  }

  get ready() { return this.#atlas !== null; }

  load() {
    this.#loading ??= (async () => {
      const response = await fetch(this.#atlasUrl);
      if (!response.ok) throw new Error(`Atlas indisponível: ${this.#atlasUrl}`);
      const data = await response.json();
      const image = await loadImage(new URL(data.image, this.#atlasUrl).href);
      this.#frames = data.frames;
      this.#scale = data.scale ?? 2;
      this.#atlas = image;
    })().catch((error) => {
      console.error(error);
      this.#loading = null;
    });
    return this.#loading;
  }

  // Camada do chão e das estruturas: desenhada antes dos operadores e inimigos.
  renderGround(ctx, world, camera, viewport) {
    const layout = this.#layoutFor(world);
    const left = Math.floor(camera.x / CHUNK);
    const top = Math.floor(camera.y / CHUNK);
    const right = Math.floor((camera.x + viewport.width) / CHUNK);
    const bottom = Math.floor((camera.y + viewport.height) / CHUNK);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    for (let row = top; row <= bottom; row += 1) {
      for (let col = left; col <= right; col += 1) {
        const chunk = this.#chunk(world, layout, col, row);
        if (chunk) ctx.drawImage(chunk, col * CHUNK, row * CHUNK);
      }
    }
    // Gera antecipadamente um bloco vizinho por quadro, antes de a câmera chegar.
    this.#prewarm(world, layout, left - 1, top - 1, right + 1, bottom + 1);
    if (settings.get("quality") !== "low") {
      ctx.globalAlpha = this.#shadow.alpha;
      for (const prop of this.visibleProps(world, camera, viewport)) this.#drawShadow(ctx, prop);
    }
    ctx.restore();
  }

  // Estruturas visíveis, para o Renderer intercalar com operadores e inimigos
  // pela posição no chão (quem está atrás de uma torre fica escondido por ela).
  visibleProps(world, camera, viewport) {
    const layout = this.#layoutFor(world);
    const view = { x0: camera.x - 220, y0: camera.y - 120, x1: camera.x + viewport.width + 220, y1: camera.y + viewport.height + 260 };
    return layout.props.filter((prop) => prop.x > view.x0 && prop.x < view.x1 && prop.y > view.y0 && prop.y < view.y1);
  }

  // Retângulo do sprite no mundo (para saber se ele cobre um operador).
  propBounds(prop) {
    const frame = this.#frames?.[prop.name];
    if (!frame) return null;
    const s = this.#scale;
    return { x0: prop.x - frame.ax * s, y0: prop.y - frame.ay * s, x1: prop.x - frame.ax * s + frame.w * s, y1: prop.y - frame.ay * s + frame.h * s };
  }

  drawProp(ctx, prop) {
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    this.#drawSprite(ctx, prop.name, prop.x, prop.y);
    ctx.restore();
  }

  // Luzes aditivas e holofotes: desenhados por cima de tudo, dentro do mundo.
  renderLights(ctx, world, camera, viewport, time) {
    if (settings.get("quality") === "low") return;
    const layout = this.#layoutFor(world);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const light of layout.lights) {
      if (light.x + light.radius < camera.x || light.x - light.radius > camera.x + viewport.width) continue;
      if (light.y + light.radius < camera.y || light.y - light.radius > camera.y + viewport.height) continue;
      const strength = light.intensity * this.#modulation(light.mode, time, light.phase);
      if (strength <= 0.01) continue;
      ctx.globalAlpha = Math.min(1, strength);
      const glow = this.#glow(light.color, light.radius);
      ctx.drawImage(glow, light.x - light.radius, light.y - light.radius);
    }
    for (const beam of layout.searchlights) this.#drawSearchlight(ctx, beam, time, camera, viewport);
    ctx.restore();
  }

  // Vinheta em espaço de tela: escurece as bordas e concentra o olhar no centro.
  // Mapas com "dust" ganham poeira flutuando devagar (baixa gravidade).
  renderVignette(ctx, width, height, camera = null, time = 0) {
    if (settings.get("quality") === "low") return;
    ctx.save();
    if (this.#dust && camera && !settings.get("reducedMotion")) {
      for (let i = 0; i < 46; i += 1) {
        const seed = (i * 9301 + 49297) % 233280;
        const speed = 6 + (seed % 9);
        const x = ((seed * 7.3 + time * speed - camera.x * 0.35) % (width + 40) + width + 40) % (width + 40) - 20;
        const y = ((seed * 3.1 + Math.sin(time * 0.4 + i) * 14 - camera.y * 0.35) % (height + 40) + height + 40) % (height + 40) - 20;
        const alpha = 0.12 + (seed % 5) * 0.05;
        ctx.fillStyle = `rgba(214, 224, 245, ${alpha})`;
        ctx.fillRect(Math.round(x), Math.round(y), 2, 2);
      }
    }
    const gradient = ctx.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.35, width / 2, height / 2, Math.max(width, height) * 0.75);
    gradient.addColorStop(0, `rgba(${this.#vignette}, 0)`);
    gradient.addColorStop(1, `rgba(${this.#vignette}, 0.55)`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  #layoutFor(world) {
    const key = `${world.width}x${world.height}`;
    if (!this.#layouts.has(key)) {
      this.#layouts.set(key, this.#getLayout(world));
      this.#chunks.clear();
    }
    return this.#layouts.get(key);
  }

  #prewarm(world, layout, left, top, right, bottom) {
    for (let row = top; row <= bottom; row += 1) {
      for (let col = left; col <= right; col += 1) {
        if (col < 0 || row < 0 || col * CHUNK >= world.width || row * CHUNK >= world.height) continue;
        if (this.#chunks.has(`${world.width}x${world.height}:${col}:${row}`)) continue;
        this.#chunk(world, layout, col, row);
        return;
      }
    }
  }

  #chunk(world, layout, col, row) {
    if (col < 0 || row < 0 || col * CHUNK >= world.width || row * CHUNK >= world.height) return null;
    const key = `${world.width}x${world.height}:${col}:${row}`;
    if (this.#chunks.has(key)) {
      const cached = this.#chunks.get(key);
      this.#chunks.delete(key);
      this.#chunks.set(key, cached);
      return cached;
    }
    const canvas = document.createElement("canvas");
    canvas.width = Math.min(CHUNK, world.width - col * CHUNK);
    canvas.height = Math.min(CHUNK, world.height - row * CHUNK);
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    ctx.translate(-col * CHUNK, -row * CHUNK);
    const perChunk = CHUNK / TILE;
    for (let r = row * perChunk; r < (row + 1) * perChunk && r < layout.rows; r += 1) {
      for (let c = col * perChunk; c < (col + 1) * perChunk && c < layout.cols; c += 1) {
        const name = layout.tiles[r * layout.cols + c];
        const frame = this.#frames[name];
        if (frame) ctx.drawImage(this.#atlas, frame.x, frame.y, frame.w, frame.h, c * TILE, r * TILE, TILE, TILE);
      }
    }
    if (layout.overlays) this.#drawOverlays(ctx, layout, col, row, canvas.width, canvas.height);
    const x0 = col * CHUNK - 160; const y0 = row * CHUNK - 160;
    const x1 = (col + 1) * CHUNK + 160; const y1 = (row + 1) * CHUNK + 160;
    for (const decal of layout.decals) {
      if (decal.x < x0 || decal.x > x1 || decal.y < y0 || decal.y > y1) continue;
      const frame = this.#frames[decal.name];
      if (!frame) continue;
      const w = frame.w * this.#scale; const h = frame.h * this.#scale;
      ctx.save();
      ctx.translate(decal.x, decal.y);
      ctx.rotate((decal.rotation * Math.PI) / 180);
      ctx.drawImage(this.#atlas, frame.x, frame.y, frame.w, frame.h, -Math.round(w / 2), -Math.round(h / 2), w, h);
      ctx.restore();
    }
    this.#chunks.set(key, canvas);
    if (this.#chunks.size > MAX_CHUNKS) this.#chunks.delete(this.#chunks.keys().next().value);
    return canvas;
  }

  // Camadas de terreno com borda orgânica: cada pixel da arte (2×2 no mundo)
  // recebe a camada se o "nível" for positivo; perto de zero, um pontilhado
  // ordenado (Bayer 4×4) faz a transição.
  #drawOverlays(ctx, layout, col, row, width, height) {
    const s = this.#scale;
    const w = Math.ceil(width / s); const h = Math.ceil(height / s);
    const originX = col * CHUNK; const originY = row * CHUNK;
    const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    for (const overlay of layout.overlays) {
      // Camadas com área conhecida pulam blocos onde não aparecem.
      const area = overlay.bounds;
      if (area && (area.x1 < originX || area.x0 > originX + width || area.y1 < originY || area.y0 > originY + height)) continue;
      if (overlay.skip?.(originX, originY, width, height)) continue;
      // "step" > 1 avalia a camada em células maiores (formas grandes e suaves).
      const step = overlay.step ?? 1;
      const mask = new ImageData(w, h);
      let any = false;
      for (let py = 0; py < h; py += step) {
        for (let px = 0; px < w; px += step) {
          const level = overlay.level(originX + px * s + step, originY + py * s + step);
          const threshold = (bayer[((py / step) % 4) * 4 + ((px / step) % 4)] / 16 - 0.5) * 0.06;
          if (level <= threshold) continue;
          any = true;
          for (let j = 0; j < step && py + j < h; j += 1) {
            for (let i = 0; i < step && px + i < w; i += 1) mask.data[((py + j) * w + px + i) * 4 + 3] = 255;
          }
        }
      }
      if (!any) continue;
      const layer = document.createElement("canvas");
      layer.width = width; layer.height = height;
      const lctx = layer.getContext("2d");
      lctx.imageSmoothingEnabled = false;
      const tileSize = TILE;
      for (let ty = Math.floor(originY / tileSize); ty * tileSize < originY + height; ty += 1) {
        for (let tx = Math.floor(originX / tileSize); tx * tileSize < originX + width; tx += 1) {
          const name = overlay.tiles[(tx * 7 + ty * 13) % overlay.tiles.length];
          const frame = this.#frames[name];
          if (frame) lctx.drawImage(this.#atlas, frame.x, frame.y, frame.w, frame.h, tx * tileSize - originX, ty * tileSize - originY, tileSize, tileSize);
        }
      }
      const maskCanvas = document.createElement("canvas");
      maskCanvas.width = w; maskCanvas.height = h;
      maskCanvas.getContext("2d").putImageData(mask, 0, 0);
      lctx.globalCompositeOperation = "destination-in";
      lctx.drawImage(maskCanvas, 0, 0, w * s, h * s);
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(layer, 0, 0);
      ctx.restore();
    }
  }

  #drawSprite(ctx, name, x, y) {
    const frame = this.#frames[name];
    if (!frame) return;
    const s = this.#scale;
    ctx.drawImage(this.#atlas, frame.x, frame.y, frame.w, frame.h,
      Math.round(x - frame.ax * s), Math.round(y - frame.ay * s), frame.w * s, frame.h * s);
  }

  // Sombra: silhueta do sprite "deitada" no chão a partir da base. Com a escala
  // vertical negativa, o topo do objeto cai para baixo e para a direita.
  #drawShadow(ctx, prop) {
    const frame = this.#frames[prop.name];
    if (!frame) return;
    const silhouette = this.#silhouette(prop.name, frame);
    const s = this.#scale;
    ctx.save();
    ctx.translate(prop.x, prop.y);
    ctx.transform(1, 0, this.#shadow.skew, this.#shadow.squash, 0, 0);
    ctx.drawImage(silhouette, -frame.ax * s, -frame.ay * s, frame.w * s, frame.h * s);
    ctx.restore();
  }

  #silhouette(name, frame) {
    if (this.#silhouettes.has(name)) return this.#silhouettes.get(name);
    const canvas = document.createElement("canvas");
    canvas.width = frame.w;
    canvas.height = frame.h;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(this.#atlas, frame.x, frame.y, frame.w, frame.h, 0, 0, frame.w, frame.h);
    ctx.globalCompositeOperation = "source-in";
    ctx.fillStyle = "#020509";
    ctx.fillRect(0, 0, frame.w, frame.h);
    this.#silhouettes.set(name, canvas);
    return canvas;
  }

  #glow(color, radius) {
    const key = `${color}:${radius}`;
    if (this.#glows.has(key)) return this.#glows.get(key);
    const canvas = document.createElement("canvas");
    canvas.width = radius * 2;
    canvas.height = radius * 2;
    const ctx = canvas.getContext("2d");
    const gradient = ctx.createRadialGradient(radius, radius, 0, radius, radius, radius);
    gradient.addColorStop(0, `rgba(${color}, 0.9)`);
    gradient.addColorStop(0.25, `rgba(${color}, 0.45)`);
    gradient.addColorStop(0.6, `rgba(${color}, 0.12)`);
    gradient.addColorStop(1, `rgba(${color}, 0)`);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, radius * 2, radius * 2);
    this.#glows.set(key, canvas);
    return canvas;
  }

  #modulation(mode, time, phase = 0) {
    if (mode === "pulse") return 0.72 + Math.sin((time + phase * 4) * 2.2) * 0.28;
    if (mode === "blink") return ((time * 0.9 + phase) % 1) < 0.45 ? 1 : 0.08;
    if (mode === "flicker") {
      const t = time * 7 + phase * 31;
      const dip = Math.sin(t * 1.7) * Math.sin(t * 0.37) > 0.82;
      return dip ? 0.35 : 0.92 + Math.sin(t * 3.1) * 0.08;
    }
    return 1;
  }

  // Holofote das torres: um cone de luz que varre o pátio.
  #drawSearchlight(ctx, beam, time, camera, viewport) {
    const length = 320;
    if (beam.x + length < camera.x || beam.x - length > camera.x + viewport.width) return;
    if (beam.y + length < camera.y || beam.y - length > camera.y + viewport.height) return;
    const angle = Math.PI / 2 + Math.sin(time * 0.45 + beam.phase) * 1.1;
    const spread = 0.2;
    const tipX = beam.x + Math.cos(angle) * length;
    const tipY = beam.y + 120 + Math.sin(angle) * length * 0.6;
    const gradient = ctx.createLinearGradient(beam.x, beam.y, tipX, tipY);
    gradient.addColorStop(0, "rgba(255, 240, 205, 0.32)");
    gradient.addColorStop(1, "rgba(255, 240, 205, 0)");
    ctx.globalAlpha = 1;
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(beam.x, beam.y);
    ctx.lineTo(beam.x + Math.cos(angle - spread) * length, beam.y + 120 + Math.sin(angle - spread) * length * 0.6);
    ctx.lineTo(beam.x + Math.cos(angle + spread) * length, beam.y + 120 + Math.sin(angle + spread) * length * 0.6);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 0.5;
    const pool = this.#glow("255,240,205", 70);
    ctx.drawImage(pool, tipX - 70 - Math.cos(angle) * 40, tipY - 70 - Math.sin(angle) * 24);
  }
}

