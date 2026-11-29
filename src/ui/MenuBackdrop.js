import { getScenery, loadSceneries } from "../maps/scenery.js";
import { MAPS, MAP_SIZES } from "../data/maps.js";
import { settings } from "../core/Settings.js";

// Fundo dos menus em "modo demonstração", como nos fliperamas: a câmera passeia
// devagar por um dos mapas reais do jogo enquanto estrelas caem do céu e
// explodem no chão (o "starfall" do nome). Cada visita ao menu mostra um mapa.
// Para durante a partida, quando a aba está escondida e com "reduzir movimento".

const WORLD = MAP_SIZES.find((size) => size.id === "medium") ?? MAP_SIZES[0];
const STORAGE_KEY = "starfall-protocol:backdrop-map";
const PAN_SPEED = 0.035;

export class MenuBackdrop {
  #canvas;
  #ctx;
  #caption;
  #map = null;
  #scenery = null;
  #world = { width: WORLD.width, height: WORLD.height };
  #time = 0;
  #last = 0;
  #frame = 0;
  #meteors = [];
  #impacts = [];
  #spawnTimer = 1.2;
  #pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  #width = 0;
  #height = 0;
  #seed = Math.random() * 100;

  constructor(canvas, caption = null) {
    this.#canvas = canvas;
    this.#caption = caption;
    this.#ctx = canvas.getContext("2d");
    this.#pickMap();
    this.#resize();
    window.addEventListener("resize", () => this.#resize());
    window.addEventListener("pointermove", (event) => {
      if (event.pointerType === "touch") return;
      this.#pointer.tx = (event.clientX / window.innerWidth - 0.5) * 40;
      this.#pointer.ty = (event.clientY / window.innerHeight - 0.5) * 30;
    }, { passive: true });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) this.#kick(); });
    loadSceneries().then(() => { this.#scenery = getScenery(this.#map.id); this.#kick(); });
    // Qualquer troca de tela pode liberar o fundo de novo (ex.: fim da partida).
    // Ao voltar para o menu principal vindo de uma partida, troca o mapa do fundo.
    const menu = document.querySelector("#main-menu");
    const game = document.querySelector("#game-screen");
    let playedSinceMenu = false;
    new MutationObserver(() => {
      if (game && !game.hidden) playedSinceMenu = true;
      if (menu && !menu.hidden && playedSinceMenu) { playedSinceMenu = false; this.#swapMap(); }
      this.#kick();
    }).observe(document.querySelector("#app") ?? document.body, { attributes: true, attributeFilter: ["hidden"], subtree: true });
    settings.subscribe(() => this.#kick());
    this.#kick();
  }

  #pickMap() {
    const withScenery = MAPS.filter((map) => getScenery(map.id));
    let index = 0;
    try { index = (Number(sessionStorage.getItem(STORAGE_KEY)) + 1) % withScenery.length; } catch (error) { index = Math.floor(Math.random() * withScenery.length); }
    try { sessionStorage.setItem(STORAGE_KEY, String(index)); } catch (error) { /* sem armazenamento */ }
    this.#map = withScenery[index] ?? MAPS[0];
    this.#scenery = getScenery(this.#map.id);
    this.#seed = Math.random() * 100;
    if (this.#caption) this.#caption.textContent = `Ao fundo: ${this.#map.name}`;
  }

  #swapMap() {
    this.#pickMap();
    this.#meteors = [];
    this.#impacts = [];
  }

  #resize() {
    this.#width = window.innerWidth;
    this.#height = window.innerHeight;
    this.#canvas.width = this.#width;
    this.#canvas.height = this.#height;
    this.#kick();
  }

  // A partida (que tem o próprio canvas) ou a aba escondida pausam o fundo.
  get #paused() {
    return document.hidden || !document.querySelector("#game-screen")?.hidden;
  }

  get #still() {
    return settings.get("reducedMotion") || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  #kick() {
    if (this.#frame) return;
    this.#last = performance.now();
    this.#frame = requestAnimationFrame((now) => this.#tick(now));
  }

  #tick(now) {
    this.#frame = 0;
    if (this.#paused) return;
    const deltaTime = Math.min(0.05, (now - this.#last) / 1000);
    this.#last = now;
    const still = this.#still;
    if (!still) this.#time += deltaTime;
    this.#pointer.x += (this.#pointer.tx - this.#pointer.x) * 0.04;
    this.#pointer.y += (this.#pointer.ty - this.#pointer.y) * 0.04;
    if (!still) this.#updateMeteors(deltaTime);
    this.#draw(now / 1000);
    // Com "reduzir movimento" desenha um quadro só (até mudar algo).
    if (!still) this.#frame = requestAnimationFrame((time) => this.#tick(time));
  }

  // Trajeto da câmera: uma curva lenta que cruza o mapa inteiro.
  #camera() {
    const t = this.#time * PAN_SPEED + this.#seed;
    const marginX = this.#width / 2 + 120; const marginY = this.#height / 2 + 120;
    const rangeX = Math.max(0, this.#world.width / 2 - marginX);
    const rangeY = Math.max(0, this.#world.height / 2 - marginY);
    const cx = this.#world.width / 2 + Math.sin(t) * rangeX + this.#pointer.x;
    const cy = this.#world.height / 2 + Math.sin(t * 1.37 + 1.1) * rangeY + this.#pointer.y;
    return { x: Math.round(cx - this.#width / 2), y: Math.round(cy - this.#height / 2) };
  }

  #updateMeteors(deltaTime) {
    this.#spawnTimer -= deltaTime;
    if (this.#spawnTimer <= 0) {
      this.#spawnTimer = 0.5 + Math.random() * 1.4;
      // O ponto de impacto fica do lado direito da tela, longe do menu.
      const camera = this.#camera();
      const big = Math.random() < 0.22;
      const tx = camera.x + this.#width * (0.45 + Math.random() * 0.55);
      const ty = camera.y + this.#height * (0.15 + Math.random() * 0.8);
      const duration = big ? 1.5 : 0.9 + Math.random() * 0.5;
      this.#meteors.push({ tx, ty, sx: tx + 320 + Math.random() * 200, sy: ty - 520 - Math.random() * 160, age: 0, duration, big });
    }
    for (const meteor of this.#meteors) {
      meteor.age += deltaTime;
      if (meteor.age >= meteor.duration && !meteor.done) {
        meteor.done = true;
        this.#impacts.push({ x: meteor.tx, y: meteor.ty, age: 0, big: meteor.big });
      }
    }
    this.#meteors = this.#meteors.filter((meteor) => !meteor.done);
    for (const impact of this.#impacts) impact.age += deltaTime;
    this.#impacts = this.#impacts.filter((impact) => impact.age < (impact.big ? 3.2 : 1.6));
  }

  #draw(time) {
    const ctx = this.#ctx;
    const w = this.#width; const h = this.#height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#060914";
    ctx.fillRect(0, 0, w, h);
    const scenery = this.#scenery?.ready ? this.#scenery : null;
    const camera = this.#camera();
    const viewport = { width: w, height: h };
    ctx.save();
    ctx.translate(-camera.x, -camera.y);
    if (scenery) scenery.renderGround(ctx, this.#world, camera, viewport);
    this.#drawImpacts(ctx, time, "ground");
    if (scenery) for (const prop of scenery.visibleProps(this.#world, camera, viewport).sort((a, b) => a.y - b.y)) scenery.drawProp(ctx, prop);
    if (scenery && settings.get("quality") !== "low") scenery.renderLights(ctx, this.#world, camera, viewport, time);
    this.#drawMeteors(ctx);
    this.#drawImpacts(ctx, time, "air");
    ctx.restore();
  }

  #drawMeteors(ctx) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    for (const meteor of this.#meteors) {
      const p = meteor.age / meteor.duration;
      const ease = p * p;
      const x = meteor.sx + (meteor.tx - meteor.sx) * ease;
      const y = meteor.sy + (meteor.ty - meteor.sy) * ease;
      const dx = meteor.tx - meteor.sx; const dy = meteor.ty - meteor.sy;
      const length = Math.hypot(dx, dy);
      const tail = (meteor.big ? 150 : 90) * (0.4 + p);
      const ux = dx / length; const uy = dy / length;
      const gradient = ctx.createLinearGradient(x, y, x - ux * tail, y - uy * tail);
      gradient.addColorStop(0, meteor.big ? "rgba(255, 214, 150, .95)" : "rgba(220, 245, 255, .9)");
      gradient.addColorStop(0.3, meteor.big ? "rgba(255, 140, 60, .55)" : "rgba(120, 220, 255, .45)");
      gradient.addColorStop(1, "rgba(80, 60, 160, 0)");
      ctx.strokeStyle = gradient;
      ctx.lineWidth = meteor.big ? 6 : 3;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - ux * tail, y - uy * tail); ctx.stroke();
      // Cabeça em pixel (quadradinho) com brilho.
      const size = meteor.big ? 4 : 2;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(Math.round(x - size / 2), Math.round(y - size / 2), size, size);
      this.#glow(ctx, x, y, meteor.big ? 34 : 18, meteor.big ? "255,170,90" : "150,225,255", 0.8);
      // Mira no chão: a sombra do impacto cresce enquanto ele desce.
      ctx.globalCompositeOperation = "source-over";
      ctx.strokeStyle = `rgba(255, 190, 120, ${0.15 + 0.35 * p})`;
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(meteor.tx, meteor.ty, (meteor.big ? 34 : 18) * (0.4 + p), (meteor.big ? 18 : 10) * (0.4 + p), 0, 0, Math.PI * 2); ctx.stroke();
      ctx.globalCompositeOperation = "lighter";
    }
    ctx.restore();
  }

  #drawImpacts(ctx, time, layer) {
    ctx.save();
    for (const impact of this.#impacts) {
      const life = impact.big ? 3.2 : 1.6;
      const t = impact.age / life;
      const radius = impact.big ? 70 : 38;
      if (layer === "ground") {
        // Marca queimada que esfria aos poucos.
        ctx.globalCompositeOperation = "source-over";
        ctx.fillStyle = `rgba(10, 6, 8, ${0.45 * (1 - t)})`;
        ctx.beginPath(); ctx.ellipse(impact.x, impact.y, radius * 0.6, radius * 0.32, 0, 0, Math.PI * 2); ctx.fill();
        ctx.globalCompositeOperation = "lighter";
        this.#glow(ctx, impact.x, impact.y, radius * 0.5, "255,110,40", 0.5 * (1 - t));
      } else {
        const flash = Math.max(0, 1 - impact.age / 0.35);
        ctx.globalCompositeOperation = "lighter";
        if (flash > 0) this.#glow(ctx, impact.x, impact.y, radius * 2.2, impact.big ? "255,190,120" : "190,235,255", flash);
        const ring = Math.min(1, impact.age / 0.6);
        if (ring < 1) {
          ctx.strokeStyle = `rgba(255, 200, 140, ${0.8 * (1 - ring)})`;
          ctx.lineWidth = impact.big ? 4 : 2;
          ctx.beginPath(); ctx.ellipse(impact.x, impact.y, radius * (0.3 + ring), radius * 0.55 * (0.3 + ring), 0, 0, Math.PI * 2); ctx.stroke();
        }
        // Faíscas em pixel.
        const sparks = impact.big ? 14 : 7;
        for (let i = 0; i < sparks; i += 1) {
          const a = (i / sparks) * Math.PI * 2 + impact.x;
          const d = radius * 1.4 * Math.min(1, impact.age / 0.7);
          const alpha = Math.max(0, 1 - impact.age / 0.9);
          if (alpha <= 0) break;
          ctx.fillStyle = `rgba(255, ${170 + (i % 3) * 30}, 90, ${alpha})`;
          ctx.fillRect(Math.round(impact.x + Math.cos(a) * d), Math.round(impact.y + Math.sin(a) * d * 0.6 - impact.age * 20), 2, 2);
        }
      }
    }
    void time;
    ctx.restore();
  }

  #glowCache = new Map();
  #glow(ctx, x, y, radius, rgb, alpha) {
    if (alpha <= 0 || radius <= 0) return;
    const key = `${rgb}:${Math.round(radius)}`;
    let sprite = this.#glowCache.get(key);
    if (!sprite) {
      const r = Math.max(2, Math.round(radius));
      sprite = document.createElement("canvas");
      sprite.width = r * 2; sprite.height = r * 2;
      const g = sprite.getContext("2d");
      const gradient = g.createRadialGradient(r, r, 0, r, r, r);
      gradient.addColorStop(0, `rgba(${rgb}, 1)`);
      gradient.addColorStop(0.3, `rgba(${rgb}, .45)`);
      gradient.addColorStop(1, `rgba(${rgb}, 0)`);
      g.fillStyle = gradient; g.fillRect(0, 0, r * 2, r * 2);
      this.#glowCache.set(key, sprite);
    }
    const previous = ctx.globalAlpha;
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.drawImage(sprite, x - sprite.width / 2, y - sprite.height / 2);
    ctx.globalAlpha = previous;
  }

  // Chamado pelo ScreenManager/MainMenu quando a partida acaba, para voltar a animar.
  resume() { this.#kick(); }
}
