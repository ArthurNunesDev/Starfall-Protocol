import { touchHud } from "../ui/touchHud.js";
import { Input } from "./Input.js";
import { AbilityHud, abilityIconUrl, normalizeSlots, slotStatus } from "../ui/abilityHud.js";
import { observeGameFrame } from "../audio/gameSounds.js";
import { AUGMENT_ICONS } from "./augmentIcons.js";
import { RARITIES } from "./Augments.js";
import { bossForWave } from "./bosses.js";
import { POTION_DURATION, potionById, potionIconPath } from "./potions.js";
import { settings } from "./Settings.js";
import { WORLD } from "./World.js";
import { createMapStructures, renderMapStructures } from "./MapStructures.js";
import { getScenery, loadSceneries } from "../maps/scenery.js";
import { vehicleDamageScale } from "./Vehicle.js";
import { SELF_COLOR } from "../data/squad.js";

export class Renderer {
  #canvas;
  #context;
  #observer;
  #width = 0;
  #height = 0;
  #pixelRatio = 1;
  #stars;
  #structureCache = new Map();
  #abilityHud = new AbilityHud();

  constructor(canvas) {
    if (!(canvas instanceof HTMLCanvasElement)) throw new TypeError("Renderer exige um Canvas válido.");
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Não foi possível inicializar o contexto 2D do Canvas.");
    this.#canvas = canvas;
    this.#context = context;
    this.#stars = Array.from({ length: 150 }, (_, i) => ({
      x: (i * 197 + 83) % WORLD.width,
      y: (i * 311 + 47) % WORLD.height,
      radius: i % 9 === 0 ? 1.7 : 0.8,
      alpha: 0.2 + ((i * 13) % 60) / 100,
    }));
    loadSceneries();
    this.#observer = new ResizeObserver(() => this.resize());
    this.#observer.observe(canvas);
  }

  get width() { return this.#width; }
  get height() { return this.#height; }

  resize() {
    const rect = this.#canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.#width = rect.width;
    this.#height = rect.height;
    this.#pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(this.#width * this.#pixelRatio);
    const height = Math.round(this.#height * this.#pixelRatio);
    if (this.#canvas.width !== width || this.#canvas.height !== height) {
      this.#canvas.width = width;
      this.#canvas.height = height;
    }
    this.#context.setTransform(this.#pixelRatio, 0, 0, this.#pixelRatio, 0, 0);
  }

  // Avisos do HUD de habilidades (ex.: tecla apertada sem a habilidade pronta).
  get abilityHud() { return this.#abilityHud; }

  #lastCamera = null;
  #lastWorld = null;
  #lastMap = null;
  #lastEnemies = null;
  #lastAllies = [];
  #lastAbilities = null;
  #lastVehicle = null;
  #lastCanDrive = false;
  #lastCanRepair = false;
  #leftColumnBottom = 64;

  render({ world, map, player, enemies, weapons, abilities, camera, experience = null, elapsedTime = 0, enemyCount = 0, kills = 0, wave = 1, waveInfo = null, waveAnnouncementRemaining = 0, allies = [], squad = false, augments = null, vehicle = null, canDrive = false }) {
    this.#lastCamera = camera;
    this.#lastWorld = world;
    this.#lastMap = map;
    this.#lastEnemies = enemies;
    this.#lastAllies = allies;
    this.#lastAbilities = abilities;
    this.#lastVehicle = vehicle;
    this.#lastCanDrive = canDrive;
    this.#lastCanRepair = augments?.canRepairMachines === true;
    // Sons da partida (anfitrião e convidado desenham pelo mesmo caminho).
    observeGameFrame({ map, player, enemies, weapons, allies, waveInfo, experience, kills, augments, vehicle });
    const ctx = this.#context;
    ctx.setTransform(this.#pixelRatio, 0, 0, this.#pixelRatio, 0, 0);
    ctx.clearRect(0, 0, this.#width, this.#height);
    ctx.fillStyle = "#050b16";
    ctx.fillRect(0, 0, this.#width, this.#height);
    // Mapas com cenário próprio em pixel art; os demais seguem o desenho original.
    const candidate = getScenery(map?.id);
    const scenery = candidate?.ready ? candidate : null;
    const viewport = { width: this.#width, height: this.#height };
    // Área visível do mundo: inimigos, cristais e avisos fora dela não são desenhados.
    const view = { x0: camera.x, y0: camera.y, x1: camera.x + this.#width, y1: camera.y + this.#height };
    ctx.save();
    // Pixel art exige deslocamento inteiro para não "tremer"; os outros mapas ficam como estavam.
    ctx.translate(scenery ? -Math.round(camera.x) : -camera.x, scenery ? -Math.round(camera.y) : -camera.y);
    if (scenery) this.#renderSceneryWorld(ctx, { world, camera, viewport, view, scenery, player, enemies, weapons, abilities, allies, squad, augments, vehicle });
    else {
      this.#renderWorld(world, camera, map);
      vehicle?.render(ctx);
      enemies?.render(ctx, view);
      for (const ally of allies) {
        ally.abilities?.render(ctx, ally.player);
        ally.weapons?.render(ctx, ally.player);
      }
      abilities?.render(ctx, player);
      weapons?.render(ctx, player);
      for (const ally of allies) ally.augments?.render(ctx, ally.player);
      augments?.render(ctx, player);
      for (const ally of allies) {
        if (ally.player.health <= 0 || ally.player.inVehicle) continue;
        ally.player.render(ctx, { ...(ally.abilities?.weaponVisualState ?? {}), ...(ally.weapons?.visual ?? {}) });
        this.#renderAllyTag(ctx, ally);
      }
      // No co-op, um operador abatido some do mapa até reviver.
      if ((!squad || player.health > 0) && !player.inVehicle) {
        player.render(ctx, { ...(abilities?.weaponVisualState ?? {}), ...(weapons?.visual ?? {}) });
        if (squad) this.#renderSelfTag(ctx, player);
      }
      this.#renderVehicleTop(ctx, vehicle, player, allies, squad, canDrive);
    }
    scenery?.renderLights(ctx, world, camera, viewport, performance.now() / 1000);
    ctx.restore();
    scenery?.renderVignette(ctx, this.#width, this.#height, camera, performance.now() / 1000);
    const driving = player?.inVehicle && vehicle ? vehicle : null;
    this.#renderHud({ augments, elapsedTime, enemyCount, kills, wave, waveInfo, waveAnnouncementRemaining, player, experience, map,
      weaponName: driving ? "Canhão 25 mm" : weapons?.weapon?.name,
      weaponId: driving ? null : weapons?.weaponId ?? null,
      abilities: driving ? driving.hudFor(augments?.canRepairMachines === true) : abilities?.hudState ?? null,
      operatorId: driving ? "bradley" : player?.operatorId,
      vitals: driving ? { health: driving.hp, maxHealth: driving.maxHp, totalShield: 0, vitalsLabel: "Blindagem", vitalsColor: "#d4bb86" } : player,
      // Bradley: dano cresce com a wave e os bônus. Operador: Dano e Poder dos atributos.
      abilityDamage: driving ? vehicleDamageScale(wave) * (augments?.vehicleDamageMultiplier ?? 1) : 1,
      attributes: driving ? null : player?.attributes ?? null });
    // Botão de toque do Bradley: perto dele com o aprimoramento, ou dirigindo.
    touchHud.vehicle = !vehicle || player?.health <= 0 ? null : player.inVehicle ? "exit"
      : canDrive && !vehicle.driver && !vehicle.destroyed && vehicle.near(player) ? "enter" : null;
    // Tem o aprimoramento e o tanque está livre fora da tela: seta até ele.
    if (vehicle && canDrive && !player?.inVehicle && !vehicle.driver && !vehicle.destroyed) {
      this.#context.save();
      this.#renderOffscreenArrow(vehicle, camera, "#d4bb86", { label: "BRADLEY", size: 0.85 });
      this.#context.restore();
    }
    if (squad) this.#renderSquadHud(player, allies, camera);
    this.#renderFps();
  }

  // Contador de quadros por segundo (opcional nas configurações).
  #fpsFrames = 0;
  #fpsSince = 0;
  #fpsValue = 0;
  #renderFps() {
    const now = performance.now();
    if (!this.#fpsSince) this.#fpsSince = now;
    this.#fpsFrames += 1;
    if (now - this.#fpsSince >= 500) {
      this.#fpsValue = Math.round((this.#fpsFrames * 1000) / (now - this.#fpsSince));
      this.#fpsFrames = 0;
      this.#fpsSince = now;
    }
    if (!settings.get("showFps")) return;
    const ctx = this.#context;
    ctx.save();
    ctx.font = "700 12px Rajdhani, sans-serif";
    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(4, 13, 25, .72)";
    ctx.fillRect(this.#width - 70, this.#height - 30, 56, 18);
    ctx.fillStyle = this.#fpsValue >= 50 ? "#7df0b0" : this.#fpsValue >= 30 ? "#ffcf7a" : "#f16e79";
    ctx.fillText(`${this.#fpsValue} FPS`, this.#width - 20, this.#height - 17);
    ctx.restore();
  }

  // Mapas com cenário: estruturas, inimigos e operadores ordenados pela posição
  // no chão, para que quem está atrás de uma estrutura alta fique escondido por ela.
  #renderSceneryWorld(ctx, { world, camera, viewport, view, scenery, player, enemies, weapons, abilities, allies, squad, augments, vehicle }) {
    scenery.renderGround(ctx, world, camera, viewport);
    enemies?.renderGroundLayer(ctx, view);
    const props = scenery.visibleProps(world, camera, viewport);
    const drawables = props.map((prop) => ({ y: prop.y, draw: () => scenery.drawProp(ctx, prop) }));
    for (const enemy of enemies?.renderablesIn(view) ?? []) drawables.push({ y: enemy.y + enemy.radius * 0.6, draw: () => enemy.render(ctx) });
    // Bradley: ordenado pela traseira do casco, como as estruturas.
    if (vehicle) drawables.push({ y: vehicle.y + 18, draw: () => vehicle.render(ctx) });
    for (const ally of allies) {
      if (ally.player.health <= 0 || ally.player.inVehicle) continue;
      drawables.push({ y: ally.player.y + 14, draw: () => {
        ally.player.render(ctx, { ...(ally.abilities?.weaponVisualState ?? {}), ...(ally.weapons?.visual ?? {}) });
        this.#renderAllyTag(ctx, ally);
      } });
    }
    if ((!squad || player.health > 0) && !player.inVehicle) {
      drawables.push({ y: player.y + 14, draw: () => {
        player.render(ctx, { ...(abilities?.weaponVisualState ?? {}), ...(weapons?.visual ?? {}) });
        if (squad) this.#renderSelfTag(ctx, player);
      } });
    }
    drawables.sort((a, b) => a.y - b.y);
    for (const item of drawables) item.draw();
    // Operador atrás de uma estrutura: aparece por cima como silhueta translúcida.
    const hidden = (body) => props.some((prop) => {
      if (prop.y <= body.y + 14) return false;
      const box = scenery.propBounds(prop);
      return box && body.x + 12 > box.x0 && body.x - 12 < box.x1 && body.y + 10 > box.y0 && body.y - 30 < box.y1;
    });
    const ghosts = [...allies.map((ally) => ({ body: ally.player, visual: ally.abilities?.weaponVisualState })),
      ...(!squad || player.health > 0 ? [{ body: player, visual: abilities?.weaponVisualState }] : [])];
    for (const { body, visual } of ghosts) {
      if (body.health <= 0 || body.inVehicle || !hidden(body)) continue;
      ctx.save();
      ctx.globalAlpha = 0.45;
      body.render(ctx, visual ?? null);
      ctx.restore();
    }
    for (const ally of allies) {
      ally.abilities?.render(ctx, ally.player);
      ally.weapons?.render(ctx, ally.player);
    }
    abilities?.render(ctx, player);
    weapons?.render(ctx, player);
    for (const ally of allies) ally.augments?.render(ctx, ally.player);
    augments?.render(ctx, player);
    enemies?.renderAirLayer(ctx, view);
    this.#renderVehicleTop(ctx, vehicle, player, allies, squad, this.#lastCanDrive);
  }

  // Tiros, mísseis e explosões do Bradley, a barra de blindagem e o aviso de entrar.
  #renderVehicleTop(ctx, vehicle, player, allies, squad, canDrive) {
    if (!vehicle) return;
    vehicle.renderEffects(ctx);
    vehicle.renderOverlay(ctx, { viewer: player, canDrive, canRepair: this.#lastCanRepair });
    // Quem está dirigindo ganha o nome em cima do tanque.
    if (!squad) return;
    const driving = allies.find((ally) => ally.player.inVehicle);
    const driver = player.inVehicle ? { label: "VOCÊ", color: SELF_COLOR }
      : driving ? { label: driving.label ?? "ALIADO", color: driving.color ?? "#ffcf7a" } : null;
    if (!driver || !settings.get("nameTags")) return;
    ctx.save();
    ctx.font = "700 10px Rajdhani, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = driver.color;
    ctx.shadowColor = "#050b16";
    ctx.shadowBlur = 4;
    ctx.fillText(driver.label, vehicle.x, vehicle.y - 70);
    ctx.restore();
  }

  // Etiqueta de um aliado: vaga e nível na cor dele (ou "ESCOLHENDO" com a bolha).
  #renderAllyTag(ctx, ally) {
    const color = ally.color ?? "#ffcf7a";
    if (ally.player.choosing) this.#renderChoosing(ctx, ally.player, color);
    const label = ally.player.choosing ? `${ally.label ?? "ALIADO"} · ESCOLHENDO`
      : ally.level ? `${ally.label ?? "ALIADO"} · NV ${ally.level}` : ally.label ?? "ALIADO";
    this.#renderNameTag(ctx, ally.player, label, color);
  }

  #renderSelfTag(ctx, player) {
    if (player.choosing) this.#renderChoosing(ctx, player, SELF_COLOR);
    this.#renderNameTag(ctx, player, player.choosing ? "VOCÊ · ESCOLHENDO" : "VOCÊ", SELF_COLOR);
  }

  // Escolhendo aprimoramento no co-op: bolha de proteção pulsando em volta.
  #renderChoosing(ctx, player, color) {
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 180);
    ctx.save();
    ctx.globalAlpha = 0.12 + 0.06 * pulse;
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(player.x, player.y - 10, 30, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 0.55 + 0.3 * pulse;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.lineDashOffset = -performance.now() / 60;
    ctx.beginPath(); ctx.arc(player.x, player.y - 10, 30 + pulse * 2, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  #renderNameTag(ctx, player, label, color) {
    if (!settings.get("nameTags")) return;
    ctx.save();
    ctx.font = "700 10px Rajdhani, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = color;
    ctx.shadowColor = "#050b16";
    ctx.shadowBlur = 4;
    ctx.fillText(label, player.x, player.y - 44);
    ctx.restore();
  }

  // Lista dos aliados no canto esquerdo (abaixo dos aprimoramentos e poções):
  // vaga, nível e vida de cada um, na cor dele.
  #renderSquadHud(player, allies, camera) {
    const ctx = this.#context;
    ctx.save();
    ctx.shadowColor = "rgba(3, 8, 16, .95)";
    ctx.shadowBlur = 4;
    const top = Math.max(104, this.#leftColumnBottom + 20);
    allies.forEach((ally, index) => {
      const y = top + index * 26;
      const color = ally.color ?? "#ffcf7a";
      const ratio = Math.max(0, Math.min(1, ally.player.health / ally.player.maxHealth));
      ctx.textAlign = "left";
      ctx.font = "700 11px Rajdhani, sans-serif";
      ctx.fillStyle = ally.player.health > 0 ? color : "#f16e79";
      const level = ally.level ? `NV ${ally.level}  ·  ` : "";
      const status = ally.player.health <= 0 ? "ABATIDO · VOLTA NA PRÓXIMA WAVE"
        : ally.player.choosing ? `${level}ESCOLHENDO APRIMORAMENTO`
          : `${level}${Math.ceil(ally.player.health)} / ${Math.round(ally.player.maxHealth)}`;
      ctx.fillText(`${ally.label ?? "ALIADO"}  ·  ${status}`, 20, y);
      ctx.fillStyle = "rgba(4, 13, 25, .9)";
      ctx.fillRect(20, y + 6, 170, 5);
      ctx.fillStyle = ratio > 0.35 ? color : "#f16e79";
      ctx.fillRect(20, y + 6, 170 * ratio, 5);
      if (ally.player.health > 0 && settings.get("allyArrow")) this.#renderOffscreenArrow(ally.player, camera, color, { label: ally.label ?? "" });
    });
    if (player.health <= 0) {
      ctx.textAlign = "center";
      ctx.font = "700 18px Rajdhani, sans-serif";
      ctx.fillStyle = "#f16e79";
      ctx.shadowColor = "#050b16";
      ctx.shadowBlur = 8;
      ctx.fillText("VOCÊ FOI ABATIDO", this.#width / 2, this.#height * 0.38);
      ctx.font = "600 12px Rajdhani, sans-serif";
      ctx.fillStyle = "#c3d7e5";
      ctx.fillText("ACOMPANHANDO O ALIADO · VOCÊ VOLTA NA PRÓXIMA WAVE", this.#width / 2, this.#height * 0.38 + 22);
    }
    ctx.restore();
  }

  // Seta na borda da tela apontando para algo fora da visão (aliado, horda, chefe).
  // A seta fica abaixo da faixa do HUD no alto, para não cobrir o painel da wave.
  #renderOffscreenArrow(target, camera, color = "#ffcf7a", { label = "", size = 1 } = {}) {
    const ctx = this.#context;
    const screenX = target.x - camera.x;
    const screenY = target.y - camera.y;
    if (screenX >= 0 && screenX <= this.#width && screenY >= 0 && screenY <= this.#height) return;
    const left = 28; const right = this.#width - 28;
    const top = Math.min(this.#height / 2 - 20, touchHud.active ? 96 : 70); const bottom = this.#height - 28;
    const centerX = this.#width / 2;
    const centerY = (top + bottom) / 2;
    const dx = screenX - centerX; const dy = screenY - centerY;
    const angle = Math.atan2(dy, dx);
    // Interseção do raio (centro → alvo) com o retângulo das bordas.
    const tx = dx > 0 ? (right - centerX) / dx : dx < 0 ? (left - centerX) / dx : Infinity;
    const ty = dy > 0 ? (bottom - centerY) / dy : dy < 0 ? (top - centerY) / dy : Infinity;
    const t = Math.min(tx, ty);
    const x = centerX + dx * t;
    const y = centerY + dy * t;
    ctx.save();
    ctx.translate(x, y);
    ctx.save();
    ctx.rotate(angle);
    ctx.scale(size, size);
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(-8, -8);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-8, 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    if (label) {
      // Rótulo do lado de dentro da tela, com a distância em metros de jogo.
      const distance = Math.round(Math.hypot(screenX - this.#width / 2, screenY - this.#height / 2) / 10) * 10;
      ctx.font = "700 10px Rajdhani, sans-serif";
      ctx.textAlign = "center";
      ctx.shadowColor = "rgba(3, 8, 16, .95)";
      ctx.shadowBlur = 4;
      ctx.fillStyle = color;
      const lx = -Math.cos(angle) * 30 * size; const ly = -Math.sin(angle) * 30 * size + 3;
      ctx.fillText(label, lx, ly);
      ctx.font = "600 9px Rajdhani, sans-serif";
      ctx.fillStyle = "#e6eef7";
      ctx.fillText(`${distance} m`, lx, ly + 11);
    }
    ctx.restore();
  }

  // Minimapa no canto: arena inteira, estruturas, inimigos, chefe, hordas e o esquadrão.
  #minimapBase = { key: "", canvas: null };
  #renderMinimap({ world, map, enemies, player, allies, camera }) {
    if (!settings.get("minimap") || !world) return;
    const ctx = this.#context;
    const width = Math.round(Math.max(120, Math.min(190, this.#width * 0.14)));
    const height = Math.round(width * world.height / world.width);
    const x = this.#width - width - 14;
    const y = touchHud.active ? 62 : 110;
    if (y + height > this.#height * 0.6) return;
    const scaleX = width / world.width; const scaleY = height / world.height;
    const accent = map?.colors?.accent ?? "#69e5f5";
    const boxes = enemies?.obstacles?.boxes ?? [];
    // Fundo e estruturas mudam só com o mapa: desenhados uma vez numa imagem.
    const key = `${map?.id}:${world.width}x${world.height}:${width}:${boxes.length}`;
    if (this.#minimapBase.key !== key) {
      const base = this.#minimapBase.canvas ?? document.createElement("canvas");
      base.width = width; base.height = height;
      const g = base.getContext("2d");
      g.clearRect(0, 0, width, height);
      g.fillStyle = "rgba(3, 9, 18, .82)";
      g.fillRect(0, 0, width, height);
      g.fillStyle = "rgba(160, 185, 210, .22)";
      for (const box of boxes) {
        g.fillRect(Math.floor(box.x0 * scaleX), Math.floor(box.y0 * scaleY), Math.max(1, Math.ceil((box.x1 - box.x0) * scaleX)), Math.max(1, Math.ceil((box.y1 - box.y0) * scaleY)));
      }
      this.#minimapBase = { key, canvas: base };
    }
    const time = performance.now() / 1000;
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.drawImage(this.#minimapBase.canvas, x, y);
    // Área que a câmera mostra agora.
    ctx.strokeStyle = "rgba(232, 246, 255, .45)";
    ctx.lineWidth = 1;
    ctx.strokeRect(Math.round(x + camera.x * scaleX) + 0.5, Math.round(y + camera.y * scaleY) + 0.5,
      Math.max(2, Math.round(this.#width * scaleX)), Math.max(2, Math.round(this.#height * scaleY)));
    // Quedas a caminho piscam; hordas ganham um anel âmbar pulsando.
    const blink = Math.floor(time * 4) % 2 === 0;
    if (blink) {
      ctx.fillStyle = "rgba(255, 110, 90, .55)";
      for (const drop of enemies?.drops ?? []) ctx.fillRect(Math.floor(x + drop.x * scaleX), Math.floor(y + drop.y * scaleY), 1, 1);
    }
    // Poções: losango rosa piscando.
    for (const potion of enemies?.potions ?? []) {
      const px = x + potion.x * scaleX; const py = y + potion.y * scaleY;
      ctx.fillStyle = Math.floor(time * 3) % 2 ? "#ff8ee0" : "#ffffff";
      ctx.beginPath(); ctx.moveTo(px, py - 4); ctx.lineTo(px + 4, py); ctx.lineTo(px, py + 4); ctx.lineTo(px - 4, py); ctx.closePath(); ctx.fill();
    }
    for (const marker of enemies?.hordeMarkers ?? []) {
      ctx.strokeStyle = `rgba(255, 176, 64, ${0.5 + 0.4 * Math.sin(time * 10)})`;
      ctx.beginPath(); ctx.arc(x + marker.x * scaleX, y + marker.y * scaleY, 5 + 2 * Math.sin(time * 10), 0, Math.PI * 2); ctx.stroke();
    }
    let boss = null;
    for (const enemy of enemies?.renderables ?? []) {
      if (enemy.dead) continue;
      if (enemy.type === "boss") { boss = enemy; continue; }
      const px = Math.floor(x + enemy.x * scaleX); const py = Math.floor(y + enemy.y * scaleY);
      const big = enemy.type === "bloater" || enemy.type === "crawler" || enemy.elite;
      ctx.fillStyle = enemy.isAlly ? "#7df0b0" : enemy.elite ? "#ffd36b" : enemy.type === "spitter" ? "#ffad5c" : "#ff5f6a";
      ctx.fillRect(px - (big ? 1 : 0), py - (big ? 1 : 0), big ? 3 : 2, big ? 3 : 2);
    }
    // Bradley: retângulo cor de areia (azul quando alguém dirige, cinza destruído).
    const vehicle = this.#lastVehicle;
    if (vehicle) {
      const vx = Math.floor(x + vehicle.x * scaleX); const vy = Math.floor(y + vehicle.y * scaleY);
      ctx.fillStyle = "#050b16"; ctx.fillRect(vx - 4, vy - 3, 9, 7);
      ctx.fillStyle = vehicle.destroyed ? "#6b6b6b" : vehicle.driver ? "#9af3ff" : "#d4bb86";
      ctx.fillRect(vx - 3, vy - 2, 7, 5);
    }
    for (const ally of allies) {
      if (ally.player.health <= 0) continue;
      ctx.fillStyle = ally.color ?? "#ffcf7a";
      ctx.fillRect(Math.floor(x + ally.player.x * scaleX) - 2, Math.floor(y + ally.player.y * scaleY) - 2, 4, 4);
    }
    if (player && player.health > 0) {
      const px = Math.floor(x + player.x * scaleX); const py = Math.floor(y + player.y * scaleY);
      ctx.fillStyle = "#ffffff"; ctx.fillRect(px - 3, py - 3, 6, 6);
      ctx.fillStyle = "#4fe6ff"; ctx.fillRect(px - 2, py - 2, 4, 4);
    }
    if (boss) {
      // Chefe: losango vermelho pulsando, com anel.
      const bx = x + boss.x * scaleX; const by = y + boss.y * scaleY;
      const pulse = 0.5 + 0.5 * Math.sin(time * 6);
      ctx.strokeStyle = `rgba(255, 93, 108, ${0.4 + 0.4 * pulse})`;
      ctx.beginPath(); ctx.arc(bx, by, 7 + 3 * pulse, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = "#ff5d6c";
      ctx.beginPath(); ctx.moveTo(bx, by - 5); ctx.lineTo(bx + 5, by); ctx.lineTo(bx, by + 5); ctx.lineTo(bx - 5, by); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#fff1f2"; ctx.fillRect(Math.round(bx) - 1, Math.round(by) - 1, 2, 2);
    }
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.55;
    ctx.strokeRect(x - 0.5, y - 0.5, width + 1, height + 1);
    ctx.globalAlpha = 1;
    // Cantoneiras, como as da área do jogo.
    ctx.fillStyle = accent;
    for (const [cx, cy, w, h] of [[x - 2, y - 2, 8, 2], [x - 2, y - 2, 2, 8], [x + width - 6, y + height, 8, 2], [x + width, y + height - 6, 2, 8]]) ctx.fillRect(cx, cy, w, h);
    ctx.restore();
  }

  #renderMapFeatures(ctx, world, camera, theme, accent) {
    const features = 42;
    for (let i = 0; i < features; i += 1) {
      const x = 120 + ((i * 617 + 173) % Math.max(1, world.width - 240));
      const y = 120 + ((i * 431 + 97) % Math.max(1, world.height - 240));
      if (x < camera.x - 100 || x > camera.x + this.#width + 100 || y < camera.y - 100 || y > camera.y + this.#height + 100) continue;
      const size = 14 + (i % 5) * 7;
      ctx.save();
      ctx.globalAlpha = 0.16 + (i % 3) * 0.04;
      ctx.strokeStyle = accent;
      ctx.fillStyle = accent;
      ctx.lineWidth = 2;
      if (theme === "lunar") {
        ctx.beginPath(); ctx.ellipse(x, y, size * 1.4, size, 0, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(x - 3, y - 2, size * .8, size * .55, 0, 0, Math.PI * 2); ctx.stroke();
      } else if (theme === "forest") {
        ctx.beginPath(); ctx.arc(x, y, size, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(x, y, size * .45, 0, Math.PI * 2); ctx.fill();
      } else if (theme === "magma") {
        ctx.beginPath(); ctx.moveTo(x - size, y - size); ctx.lineTo(x - 3, y - 2); ctx.lineTo(x + size * .3, y + size * .4); ctx.lineTo(x + size, y + size); ctx.stroke();
      } else if (theme === "cryo") {
        ctx.beginPath(); ctx.moveTo(x, y - size); ctx.lineTo(x + size * .45, y); ctx.lineTo(x, y + size); ctx.lineTo(x - size * .45, y); ctx.closePath(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x - size * .7, y); ctx.lineTo(x + size * .7, y); ctx.moveTo(x, y - size * .7); ctx.lineTo(x, y + size * .7); ctx.stroke();
      } else if (theme === "wreck") {
        ctx.translate(x, y); ctx.rotate((i % 4) * .35);
        ctx.strokeRect(-size, -size * .45, size * 2, size * .9);
        ctx.beginPath(); ctx.moveTo(-size * .5, -size * .45); ctx.lineTo(size * .25, size * .45); ctx.stroke();
      } else {
        ctx.strokeRect(x - size, y - size * .6, size * 2, size * 1.2);
        ctx.beginPath(); ctx.moveTo(x - size * .5, y); ctx.lineTo(x + size * .5, y); ctx.stroke();
      }
      ctx.restore();
    }
  }

  #renderHud({ augments, elapsedTime, enemyCount, kills, wave, waveInfo, waveAnnouncementRemaining, player, experience, weaponName, weaponId = null, abilities, operatorId, vitals = player, abilityDamage = 1, attributes = null }) {
    const ctx = this.#context;
    const info = waveInfo ?? { wave, phase: "combat", timeLeft: 0, remaining: enemyCount, quota: Math.max(1, enemyCount), bossWave: false, boss: null, maxWaves: 100 };
    ctx.save();
    // Contorno escuro nos textos do HUD: continuam legíveis sobre neve e chão claro.
    ctx.shadowColor = "rgba(3, 8, 16, .95)";
    ctx.shadowBlur = 4;
    ctx.textAlign = "left";
    if (experience) this.#renderExperience(experience, player);
    const iconRows = augments?.picks.size ? this.#renderAugmentIcons(augments.summary) : 0;
    const buffsTop = 64 + iconRows * 23 + (iconRows ? 6 : 0);
    // Fim da coluna da esquerda (ícones e poções): a lista do esquadrão vem depois.
    this.#leftColumnBottom = buffsTop + (augments?.buffs?.length ?? 0) * 30;
    if (augments) this.#renderBuffs(augments, buffsTop);
    this.#renderPotionNotices(info, augments);
    const total = Math.max(0, Math.floor(elapsedTime));
    ctx.textAlign = "right";
    ctx.font = "700 11px Rajdhani, sans-serif";
    ctx.fillStyle = "#a9bdcf";
    // Abaixo do botão de tela cheia, que ocupa o canto superior direito.
    const statsY = touchHud.active ? 30 : 76;
    ctx.fillText(`TEMPO  ${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`, this.#width - 20, statsY);
    ctx.fillText(`ELIMINAÇÕES  ${kills}`, this.#width - 20, statsY + 18);
    ctx.shadowBlur = 0;
    this.#renderWavePanel(info);
    if (info.boss) this.#renderBossBar(info);
    this.#renderMinimap({ world: this.#lastWorld, map: this.#lastMap, enemies: this.#lastEnemies, player, allies: this.#lastAllies, camera: this.#lastCamera ?? { x: 0, y: 0 } });
    // Chefe fora da tela: seta vermelha maior, com o nome e a distância.
    if (info.boss && this.#lastCamera) {
      const boss = this.#lastEnemies?.renderables?.find((enemy) => enemy.type === "boss" && !enemy.dead);
      if (boss) this.#renderOffscreenArrow(boss, this.#lastCamera, "#ff5d6c", { label: "CHEFE", size: 1.5 });
    }
    if (info.phase === "combat" && info.hordeMarkers?.length) this.#renderHordeAlert(info);
    if (waveAnnouncementRemaining > 0) this.#renderWaveAnnouncement(info, waveAnnouncementRemaining);
    this.#renderAbilityHud(abilities, operatorId, vitals, weaponName, abilityDamage, attributes, weaponId);
    ctx.restore();
  }

  // Experiência: trilho em toda a largura no topo da tela (segmentado, com o
  // ganho recente em branco "puxando" a barra) e um selo com o nível.
  #xpView = { shown: 0, ghost: 0, level: 0, gain: 0, levelFlash: 0, last: 0 };
  #renderExperience(experience, player) {
    const ctx = this.#context;
    const view = this.#xpView;
    const now = performance.now() / 1000;
    const deltaTime = view.last ? Math.min(0.1, now - view.last) : 0;
    view.last = now;
    const required = Math.max(1, experience.required);
    const ratio = Math.max(0, Math.min(1, experience.current / required));
    if (experience.level !== view.level) {
      if (view.level && experience.level > view.level) view.levelFlash = 0.9;
      view.level = experience.level; view.shown = ratio; view.ghost = ratio;
    }
    if (ratio > view.ghost + 0.0005) { view.ghost = ratio; view.gain = 0.3; }
    if (ratio < view.ghost) { view.ghost = ratio; view.shown = Math.min(view.shown, ratio); }
    view.shown += (view.ghost - view.shown) * (1 - Math.exp(-7 * deltaTime));
    view.gain = Math.max(0, view.gain - deltaTime);
    view.levelFlash = Math.max(0, view.levelFlash - deltaTime);

    const width = this.#width; const barHeight = 9;
    ctx.save();
    ctx.shadowBlur = 0;
    // Trilho
    ctx.fillStyle = "rgba(3, 8, 18, .9)";
    ctx.fillRect(0, 0, width, barHeight + 1);
    ctx.fillStyle = "rgba(105, 229, 245, .35)";
    ctx.fillRect(0, barHeight + 1, width, 1);
    // Preenchimento em dois tons + brilho no topo
    const filled = Math.round(width * view.shown);
    const nearLevel = ratio >= 0.9;
    const pulse = nearLevel ? 0.5 + 0.5 * Math.sin(now * 9) : 0;
    ctx.fillStyle = nearLevel ? `rgb(${Math.round(79 + 120 * pulse)}, ${Math.round(216 + 30 * pulse)}, 255)` : "#4fd8ff";
    ctx.fillRect(0, 0, filled, 6);
    ctx.fillStyle = "#1a9dc8";
    ctx.fillRect(0, 6, filled, barHeight - 6);
    ctx.fillStyle = "rgba(220, 250, 255, .85)";
    ctx.fillRect(0, 0, filled, 1);
    // Ganho recente (branco) até o valor real
    const ghost = Math.round(width * view.ghost);
    if (ghost > filled) {
      ctx.fillStyle = `rgba(255, 255, 255, ${0.55 + 0.4 * Math.min(1, view.gain / 0.3)})`;
      ctx.fillRect(filled, 0, ghost - filled, barHeight);
    }
    // Ponta acesa
    if (ghost > 0 && ghost < width) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(ghost - 2, 0, 2, barHeight);
      if (view.gain > 0) {
        ctx.fillStyle = `rgba(160, 245, 255, ${view.gain * 1.6})`;
        ctx.fillRect(ghost - 6, 0, 4, barHeight);
      }
    }
    // Divisões a cada 10% (escuras na parte cheia, claras na vazia)
    for (let i = 1; i < 10; i += 1) {
      const notch = Math.round((width * i) / 10);
      ctx.fillStyle = notch < ghost ? "rgba(3, 8, 18, .75)" : "rgba(79, 216, 255, .22)";
      ctx.fillRect(notch, 0, 1, barHeight);
    }
    // Subiu de nível: o trilho pisca branco
    if (view.levelFlash > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.85, view.levelFlash)})`;
      ctx.fillRect(0, 0, width, barHeight);
    }

    // Placa escura atrás do selo e do texto (legível em chão claro).
    const size = 36;
    ctx.font = "700 13px Rajdhani, sans-serif";
    const missingText = `Faltam ${Math.max(0, Math.ceil(experience.required - experience.current))} para o nível ${experience.level + 1}`;
    const amountText = `${Math.floor(experience.current)} / ${experience.required} XP`;
    const amountWidth = ctx.measureText(amountText).width;
    ctx.font = "600 11px Rajdhani, sans-serif";
    const plateWidth = 14 + size + 12 + Math.max(amountWidth, ctx.measureText(missingText).width) + 14 - 6;
    ctx.fillStyle = "rgba(3, 10, 21, .78)";
    ctx.fillRect(6, 12, plateWidth, size + 8);
    ctx.fillStyle = "rgba(79, 216, 255, .28)";
    ctx.fillRect(6, 12, plateWidth, 1);

    // Selo do nível
    const pop = view.levelFlash > 0.5 ? 1 + (view.levelFlash - 0.5) * 0.6 : 1;
    const bx = 14 + size / 2; const by = 16 + size / 2;
    ctx.save();
    ctx.translate(bx, by); ctx.scale(pop, pop);
    const half = size / 2;
    ctx.fillStyle = "rgba(4, 10, 22, .94)";
    ctx.fillRect(-half, -half, size, size);
    const frame = view.levelFlash > 0 ? "#ffffff" : nearLevel ? "#9af3ff" : "#4fd8ff";
    ctx.fillStyle = frame;
    ctx.fillRect(-half + 2, -half - 2, size - 4, 2); ctx.fillRect(-half + 2, half, size - 4, 2);
    ctx.fillRect(-half - 2, -half + 2, 2, size - 4); ctx.fillRect(half, -half + 2, 2, size - 4);
    ctx.fillRect(-half, -half, 2, 2); ctx.fillRect(half - 2, -half, 2, 2); ctx.fillRect(-half, half - 2, 2, 2); ctx.fillRect(half - 2, half - 2, 2, 2);
    // Anel do selo com o progresso (volta completa = próximo nível)
    ctx.fillStyle = "rgba(79, 216, 255, .22)";
    ctx.fillRect(-half + 3, half - 6, size - 6, 3);
    ctx.fillStyle = "#4fd8ff";
    ctx.fillRect(-half + 3, half - 6, Math.round((size - 6) * view.shown), 3);
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = "#7fa8c4"; ctx.font = "700 8px Rajdhani, sans-serif";
    ctx.fillText("NV", 0, -half + 8);
    ctx.fillStyle = "#ffffff"; ctx.font = `700 ${experience.level >= 100 ? 14 : 18}px Rajdhani, sans-serif`;
    ctx.shadowColor = "rgba(79, 216, 255, .8)"; ctx.shadowBlur = view.levelFlash > 0 ? 12 : 4;
    ctx.fillText(String(experience.level), 0, 3);
    ctx.restore();

    // Texto ao lado do selo
    const textX = 14 + size + 12;
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.shadowColor = "rgba(3, 8, 16, .95)"; ctx.shadowBlur = 4;
    ctx.font = "700 13px Rajdhani, sans-serif"; ctx.fillStyle = "#e8f7ff";
    ctx.fillText(amountText, textX, 31);
    ctx.font = "600 11px Rajdhani, sans-serif"; ctx.fillStyle = "#8fb3cc";
    if (touchHud.active && player?.totalShield > 0) {
      ctx.fillStyle = player.emergencyShield > 0 ? "#ffd170" : "#75eaff";
      ctx.fillText(`Escudo ${Math.ceil(player.totalShield)}`, textX, 46);
    } else ctx.fillText(missingText, textX, 46);
    ctx.restore();

    // Explosão de luz em volta do operador ao subir de nível
    if (view.levelFlash > 0 && player && this.#lastCamera) this.#renderLevelBurst(player, view.levelFlash);
  }

  #renderLevelBurst(player, remaining) {
    const ctx = this.#context;
    const t = 1 - remaining / 0.9;
    const x = player.x - this.#lastCamera.x; const y = player.y - this.#lastCamera.y;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = `rgba(120, 236, 255, ${0.9 * (1 - t)})`;
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(x, y, 18 + t * 90, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = `rgba(255, 255, 255, ${0.7 * (1 - t)})`;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, 10 + t * 55, 0, Math.PI * 2); ctx.stroke();
    // Faíscas em pixel subindo
    for (let i = 0; i < 14; i += 1) {
      const angle = (i / 14) * Math.PI * 2;
      const distance = 20 + t * 70 + (i % 3) * 8;
      ctx.fillStyle = `rgba(${i % 2 ? "255, 240, 180" : "160, 245, 255"}, ${1 - t})`;
      ctx.fillRect(Math.round(x + Math.cos(angle) * distance), Math.round(y + Math.sin(angle) * distance * 0.7 - t * 30), 3, 3);
    }
    ctx.restore();
  }

  // Aprimoramentos escolhidos: um ícone por carta, com a borda da raridade e o nível.
  #iconPaths = new Map();
  #renderAugmentIcons(summary) {
    const ctx = this.#context;
    const size = 20; const gap = 3; const x0 = 8; const y = 64;
    const perRow = Math.max(4, Math.floor((Math.min(this.#width * 0.4, 360)) / (size + gap)));
    ctx.save();
    ctx.shadowBlur = 0;
    summary.slice(0, perRow * 2).forEach((item, index) => {
      const x = x0 + (index % perRow) * (size + gap);
      const row = y + Math.floor(index / perRow) * (size + gap);
      const rgb = RARITIES[item.rarity]?.rgb ?? "201,211,222";
      ctx.fillStyle = "rgba(4, 10, 20, .85)";
      ctx.fillRect(x, row, size, size);
      ctx.strokeStyle = `rgba(${rgb}, .85)`;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, row + 0.5, size - 1, size - 1);
      if (!this.#iconPaths.has(item.icon)) this.#iconPaths.set(item.icon, new Path2D(AUGMENT_ICONS[item.icon] ?? AUGMENT_ICONS.star));
      ctx.save();
      ctx.translate(x + 3, row + 3);
      ctx.scale(14 / 24, 14 / 24);
      ctx.strokeStyle = `rgb(${rgb})`;
      ctx.lineWidth = 2.2;
      ctx.lineJoin = "round"; ctx.lineCap = "round";
      ctx.stroke(this.#iconPaths.get(item.icon));
      ctx.restore();
      if (item.rank > 1) {
        ctx.font = "700 8px Rajdhani, sans-serif";
        ctx.textAlign = "right";
        ctx.fillStyle = "#ffffff";
        ctx.fillText(String(item.rank), x + size - 2, row + size - 2);
      }
    });
    ctx.restore();
    return Math.ceil(Math.min(summary.length, perRow * 2) / perRow);
  }

  // Poções ativas: ícone, nome, efeito, segundos e uma barra que vai esvaziando.
  #renderBuffs(augments, y0) {
    const buffs = augments.buffs ?? [];
    if (!buffs.length) return;
    const ctx = this.#context;
    const width = 168; const height = 26; const x = 8;
    ctx.save();
    ctx.shadowBlur = 0;
    buffs.forEach((buff, index) => {
      const potion = potionById(buff.id);
      if (!potion) return;
      const y = y0 + index * (height + 4);
      const ending = buff.remaining < 5 && Math.floor(performance.now() / 160) % 2 === 0;
      ctx.fillStyle = "rgba(4, 10, 20, .86)";
      ctx.fillRect(x, y, width, height);
      ctx.strokeStyle = `rgba(${potion.rgb}, ${ending ? 0.4 : 0.9})`;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
      ctx.fillStyle = `rgba(${potion.rgb}, .85)`;
      ctx.fillRect(x + 1, y + height - 3, Math.round((width - 2) * Math.min(1, buff.remaining / POTION_DURATION)), 2);
      const path = potionIconPath(potion.id);
      if (path) {
        ctx.save();
        ctx.translate(x + 5, y + 4);
        ctx.scale(17 / 24, 17 / 24);
        ctx.strokeStyle = `rgb(${potion.rgb})`;
        ctx.lineWidth = 2.2; ctx.lineJoin = "round"; ctx.lineCap = "round";
        ctx.stroke(path);
        ctx.restore();
      }
      ctx.textAlign = "left";
      ctx.font = "700 10px Rajdhani, sans-serif";
      ctx.fillStyle = `rgb(${potion.rgb})`;
      ctx.fillText(potion.name, x + 27, y + 11);
      ctx.font = "600 9px Rajdhani, sans-serif";
      ctx.fillStyle = "#c9d6e2";
      ctx.fillText(potion.text.length > 28 ? `${potion.text.slice(0, 27)}…` : potion.text, x + 27, y + 21);
      ctx.textAlign = "right";
      ctx.font = "700 11px Rajdhani, sans-serif";
      ctx.fillStyle = "#f2f9ff";
      ctx.fillText(`${Math.ceil(buff.remaining)}s`, x + width - 6, y + 15);
    });
    ctx.restore();
  }

  // Avisos das poções: uma nova apareceu no mapa, ou você acabou de beber uma.
  #potionSpawnCount = 0;
  #potionSpawnTimer = 0;
  #buffCount = 0;
  #buffBanner = null;
  #renderPotionNotices(info, augments) {
    const ctx = this.#context;
    const now = performance.now() / 1000;
    const spawned = info.potionsSpawned ?? 0;
    if (spawned > this.#potionSpawnCount) this.#potionSpawnTimer = now + 3.2;
    this.#potionSpawnCount = spawned;
    const collected = augments?.buffsCollected ?? 0;
    if (collected < this.#buffCount) this.#buffCount = collected;
    if (collected > this.#buffCount && augments?.lastBuff) this.#buffBanner = { id: augments.lastBuff, until: now + 2.6 };
    this.#buffCount = collected;
    ctx.save();
    ctx.textAlign = "center";
    if (this.#potionSpawnTimer > now) {
      ctx.font = "700 12px Rajdhani, sans-serif";
      ctx.shadowColor = "rgba(3, 8, 16, .95)"; ctx.shadowBlur = 5;
      ctx.fillStyle = Math.floor(now * 5) % 2 ? "#ff9ee6" : "#ffd6f4";
      ctx.fillText("✦ UMA POÇÃO ESTELAR APARECEU NO MAPA ✦", this.#width / 2, (touchHud.active ? 44 : 10) + 44 + 34);
    }
    const banner = this.#buffBanner;
    if (banner && banner.until > now) {
      const potion = potionById(banner.id);
      const left = banner.until - now;
      const alpha = Math.min(1, left * 2, (2.6 - left) * 6);
      const y = this.#height * 0.3;
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.shadowColor = `rgb(${potion.rgb})`;
      ctx.shadowBlur = 18;
      ctx.fillStyle = `rgb(${potion.rgb})`;
      ctx.font = "700 34px Rajdhani, sans-serif";
      ctx.fillText(potion.name, this.#width / 2, y);
      ctx.shadowColor = "rgba(3, 8, 16, .95)";
      ctx.shadowBlur = 6;
      ctx.fillStyle = "#f2f9ff";
      ctx.font = "700 14px Rajdhani, sans-serif";
      ctx.fillText(`${potion.text.toLocaleUpperCase("pt-BR")} POR ${POTION_DURATION} s`, this.#width / 2, y + 24);
    }
    ctx.restore();
    // Poção fora da tela: seta rosa na borda.
    const camera = this.#lastCamera;
    if (camera) for (const potion of this.#lastEnemies?.potions ?? []) this.#renderOffscreenArrow(potion, camera, "#ff8ee0", { size: 0.85 });
  }

  // Painel fixo no alto, ao centro: número da wave e quanto falta para terminá-la.
  #renderWavePanel(info) {
    const ctx = this.#context;
    const width = Math.min(250, this.#width - 40);
    const height = 44;
    const x = (this.#width - width) / 2;
    const y = touchHud.active ? 44 : 10;
    const accent = info.bossWave ? "243, 107, 117" : "105, 229, 245";
    ctx.save();
    ctx.fillStyle = "rgba(3, 10, 21, .82)";
    ctx.fillRect(x, y, width, height);
    ctx.strokeStyle = `rgba(${accent}, .55)`;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
    ctx.textAlign = "left";
    ctx.font = "700 17px Rajdhani, sans-serif";
    ctx.fillStyle = info.bossWave ? "#ff9aa2" : "#9af3ff";
    const label = `WAVE ${String(info.wave).padStart(2, "0")}`;
    ctx.fillText(label, x + 12, y + 20);
    const labelWidth = ctx.measureText(label).width;
    ctx.font = "600 10px Rajdhani, sans-serif";
    ctx.fillStyle = "#7f93a6";
    ctx.fillText(`/ ${info.maxWaves ?? 100}`, x + 18 + labelWidth, y + 20);
    ctx.textAlign = "right";
    ctx.font = "700 10px Rajdhani, sans-serif";
    let status;
    let ratio;
    if (info.phase === "intro") {
      status = info.bossWave ? "CHEFE A CAMINHO" : "PREPARE-SE";
      ratio = 0;
    } else if (info.phase === "break") {
      status = info.timeLeft > 0 ? `CONCLUÍDA · PRÓXIMA EM ${Math.ceil(info.timeLeft)}s` : "TODAS AS WAVES CONCLUÍDAS";
      ratio = 1;
    } else {
      status = info.boss ? "DERROTE O CHEFE" : `RESTAM ${info.remaining}`;
      ratio = 1 - info.remaining / Math.max(1, info.quota);
    }
    ctx.fillStyle = info.phase === "break" ? "#79e8c5" : info.bossWave ? "#ffb3b9" : "#d8e8f4";
    ctx.fillText(status, x + width - 12, y + 19);
    ctx.fillStyle = "rgba(255, 255, 255, .08)";
    ctx.fillRect(x + 12, y + 29, width - 24, 5);
    ctx.fillStyle = info.phase === "break" ? "#79e8c5" : `rgb(${accent})`;
    ctx.fillRect(x + 12, y + 29, (width - 24) * Math.max(0, Math.min(1, ratio)), 5);
    if (info.phase === "combat" && !info.boss && info.timeLeft < 15) {
      ctx.textAlign = "center";
      ctx.font = "600 9px Rajdhani, sans-serif";
      ctx.fillStyle = "#ffcf7a";
      ctx.fillText(`AVANÇA SOZINHA EM ${Math.ceil(info.timeLeft)}s`, this.#width / 2, y + height + 11);
    }
    ctx.restore();
  }

  // Horda a caminho: aviso piscando abaixo do painel e setas na borda da tela
  // apontando para onde ela vai cair (quando está fora da visão).
  #renderHordeAlert(info) {
    const ctx = this.#context;
    const camera = this.#lastCamera;
    const blink = Math.floor(performance.now() / 180) % 2 === 0;
    const y = (touchHud.active ? 44 : 10) + 44 + (info.timeLeft < 15 ? 30 : 18);
    ctx.save();
    ctx.textAlign = "center";
    ctx.font = "700 12px Rajdhani, sans-serif";
    ctx.shadowColor = "rgba(3, 8, 16, .95)";
    ctx.shadowBlur = 5;
    ctx.fillStyle = blink ? "#ffb040" : "#ffe0a8";
    ctx.fillText("▼ HORDA CAINDO ▼", this.#width / 2, y);
    ctx.restore();
    if (!camera) return;
    for (const marker of info.hordeMarkers) this.#renderOffscreenArrow(marker, camera, "#ffb040");
  }

  #renderBossBar(info) {
    const ctx = this.#context;
    const width = Math.min(460, this.#width - 60);
    const x = (this.#width - width) / 2;
    const y = (touchHud.active ? 44 : 10) + 66;
    const ratio = Math.max(0, Math.min(1, info.boss.health / Math.max(1, info.boss.maxHealth)));
    const rgb = info.boss.rgb ?? "243,107,117";
    const [name] = String(info.bossTitle ?? "").split(", ");
    ctx.save();
    ctx.fillStyle = "rgba(3, 8, 16, .72)";
    ctx.fillRect(x - 10, y - 13, width + 20, 46);
    ctx.textAlign = "center";
    ctx.font = "700 12px Rajdhani, sans-serif";
    ctx.fillStyle = `rgb(${rgb})`;
    ctx.shadowColor = "#050b16";
    ctx.shadowBlur = 6;
    ctx.fillText(`${name}${info.boss.phaseTwo ? "  ·  ENFURECIDO" : ""}`, this.#width / 2, y);
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(3, 8, 16, .9)";
    ctx.fillRect(x, y + 6, width, 9);
    ctx.fillStyle = `rgba(${rgb}, ${info.boss.phaseTwo ? 1 : 0.85})`;
    ctx.fillRect(x, y + 6, width * ratio, 9);
    ctx.fillStyle = "rgba(255, 255, 255, .25)";
    ctx.fillRect(x, y + 6, width * ratio, 2);
    ctx.fillStyle = "rgba(5, 11, 22, .7)";
    for (let i = 1; i < 10; i += 1) ctx.fillRect(x + (width * i) / 10, y + 6, 1, 9);
    ctx.strokeStyle = `rgba(${rgb}, .6)`;
    ctx.strokeRect(x + 0.5, y + 6.5, width - 1, 8);
    ctx.font = "600 9px Rajdhani, sans-serif";
    ctx.fillStyle = "#f3f7ff";
    ctx.fillText(`${Math.ceil(info.boss.health)} / ${Math.ceil(info.boss.maxHealth)}`, this.#width / 2, y + 27);
    // Nome do golpe que o chefe está soltando (o aviso no chão mostra onde).
    if (info.boss.cast) {
      const blink = Math.floor(performance.now() / 150) % 2 === 0;
      ctx.font = "700 14px Rajdhani, sans-serif";
      ctx.shadowColor = "rgba(3, 8, 16, .95)";
      ctx.shadowBlur = 6;
      ctx.fillStyle = blink ? `rgb(${rgb})` : "#fff4ec";
      ctx.fillText(`» ${info.boss.cast} «`, this.#width / 2, y + 50);
    }
    ctx.restore();
  }

  #renderWaveAnnouncement(info, remaining) {
    const ctx = this.#context;
    const alpha = Math.min(1, remaining * 2, (3 - remaining) * 3);
    if (info.bossWave) { this.#renderBossAnnouncement(info, alpha); return; }
    const panelWidth = 280;
    const panelHeight = 66;
    const x = (this.#width - panelWidth) / 2;
    const y = Math.max(118, this.#height * 0.24);
    const boss = info.bossWave;

    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.fillStyle = boss ? "rgba(30, 6, 12, 0.9)" : "rgba(3, 12, 25, 0.88)";
    ctx.fillRect(x, y, panelWidth, panelHeight);
    ctx.strokeStyle = boss ? "rgba(243, 107, 117, .9)" : "rgba(105, 229, 245, 0.8)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, panelWidth, panelHeight);
    ctx.textAlign = "center";
    ctx.shadowColor = boss ? "#f36b75" : "#48dff5";
    ctx.shadowBlur = 16;
    ctx.fillStyle = boss ? "#ffb3b9" : "#9af3ff";
    ctx.font = "700 25px Rajdhani, sans-serif";
    ctx.fillText(`WAVE ${String(info.wave).padStart(2, "0")}`, this.#width / 2, y + 30);
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#c3d7e5";
    ctx.font = "600 10px Rajdhani, sans-serif";
    ctx.fillText(boss ? `CHEFE: ${info.bossTitle}` : `${info.quota} AMEAÇAS DETECTADAS`, this.#width / 2, y + 49);
    ctx.restore();
  }

  // Chegada do chefe: nome grande na cor dele e o título embaixo.
  #renderBossAnnouncement(info, alpha) {
    const ctx = this.#context;
    const [name, rest = ""] = String(info.bossTitle ?? "").split(", ");
    const rgb = bossForWave(info.wave)?.rgb ?? "243,107,117";
    const panelWidth = Math.min(520, this.#width - 40);
    const panelHeight = 92;
    const x = (this.#width - panelWidth) / 2;
    const y = Math.max(118, this.#height * 0.22);
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.fillStyle = "rgba(14, 4, 10, 0.92)";
    ctx.fillRect(x, y, panelWidth, panelHeight);
    ctx.strokeStyle = `rgba(${rgb}, .9)`;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, panelWidth, panelHeight);
    ctx.fillStyle = `rgb(${rgb})`;
    ctx.fillRect(x, y, panelWidth, 3);
    ctx.textAlign = "center";
    ctx.font = "700 10px Rajdhani, sans-serif";
    ctx.fillStyle = "#c3d7e5";
    ctx.fillText(`WAVE ${String(info.wave).padStart(2, "0")}  ·  CHEFE`, this.#width / 2, y + 20);
    ctx.shadowColor = `rgb(${rgb})`;
    ctx.shadowBlur = 18;
    ctx.fillStyle = `rgb(${rgb})`;
    ctx.font = "700 34px Rajdhani, sans-serif";
    ctx.fillText(name, this.#width / 2, y + 55);
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#e9f1f8";
    ctx.font = "600 12px Rajdhani, sans-serif";
    ctx.fillText(rest, this.#width / 2, y + 77);
    ctx.restore();
  }

  #renderAbilityHud(state, operatorId, player, weaponName, damageMultiplier = 1, attributes = null, weaponId = null) {
    if (!state) return;
    const slots = normalizeSlots(state, state.operatorId ?? operatorId);
    if (!touchHud.active) {
      // Faixa escura sutil embaixo: o HUD continua legível em chão claro (neve, concreto).
      const ctx = this.#context;
      const band = ctx.createLinearGradient(0, this.#height - 120, 0, this.#height);
      band.addColorStop(0, "rgba(4, 8, 18, 0)");
      band.addColorStop(1, "rgba(4, 8, 18, .6)");
      ctx.save(); ctx.shadowBlur = 0; ctx.fillStyle = band; ctx.fillRect(0, this.#height - 120, this.#width, 120); ctx.restore();
    }
    if (touchHud.active) {
      // No toque os botões da tela mostram o estado; o HUD só repassa os dados.
      this.#abilityHud.observe(slots, 0);
      touchHud.slots = slots.map((slot) => ({
        key: slot.key, label: slot.label.toLocaleUpperCase("pt-BR"), ready: slot.ready, status: slotStatus(slot),
        // Fração da recarga que falta (0 a 1) para a varredura dos botões de toque.
        cooldown: slot.cooldown > 0 && slot.maxCooldown > 0 ? Math.min(1, slot.cooldown / slot.maxCooldown) : 0,
        icon: abilityIconUrl(slot),
      }));
      return;
    }
    const ctx = this.#context;
    // Cursor sobre um bloco de habilidade (ou o nome da arma): mostra a descrição.
    this.#abilityHud.render(ctx, {
      width: this.#width, height: this.#height, slots, player, weaponName,
      mouse: Input.active?.mousePosition ?? null, damageMultiplier, attributes, weaponId,
    });
    if (state.focusRemaining > 0) {
      ctx.save();
      ctx.textAlign = "center"; ctx.font = "700 12px Rajdhani, sans-serif";
      ctx.fillStyle = "#bba8ff"; ctx.shadowColor = "rgba(3, 8, 16, .95)"; ctx.shadowBlur = 4;
      ctx.fillText("Foco absoluto " + state.focusRemaining.toFixed(1).replace(".", ",") + "s", this.#width / 2, this.#height - 104);
      ctx.restore();
    }
  }

  #renderWorld(world, camera, map) {
    const ctx = this.#context;
    const colors = map?.colors ?? { floor: "#071321", grid: "rgba(75, 151, 183, 0.10)", edge: "rgba(105, 229, 245, 0.5)", accent: "#69e5f5" };
    ctx.fillStyle = colors.floor;
    ctx.fillRect(0, 0, world.width, world.height);
    const left = Math.max(0, Math.floor(camera.x / 80) * 80);
    const right = Math.min(world.width, camera.x + this.#width + 80);
    const top = Math.max(0, Math.floor(camera.y / 80) * 80);
    const bottom = Math.min(world.height, camera.y + this.#height + 80);
    ctx.beginPath();
    ctx.strokeStyle = colors.grid;
    ctx.lineWidth = 1;
    for (let x = left; x <= right; x += 80) {
      ctx.moveTo(x, top);
      ctx.lineTo(x, bottom);
    }
    for (let y = top; y <= bottom; y += 80) {
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
    }
    ctx.stroke();

    this.#renderMapFeatures(ctx, world, camera, map?.theme ?? "station", colors.accent);
    const theme = map?.theme ?? "station";
    const structureKey = `${theme}:${world.width}x${world.height}`;
    if (!this.#structureCache.has(structureKey)) {
      this.#structureCache.set(structureKey, createMapStructures(world, theme));
    }
    renderMapStructures(ctx, this.#structureCache.get(structureKey), camera,
      { width: this.#width, height: this.#height }, colors.accent, theme);
    for (const star of this.#stars) {
      if (star.x < camera.x - 8 || star.x > camera.x + this.#width + 8
        || star.y < camera.y - 8 || star.y > camera.y + this.#height + 8) continue;
      ctx.beginPath();
      ctx.fillStyle = `rgba(166, 222, 244, ${star.alpha})`;
      ctx.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = colors.edge;
    ctx.lineWidth = 3;
    ctx.strokeRect(0, 0, world.width, world.height);
    ctx.strokeStyle = colors.edge.replace(/[\d.]+\)$/, "0.08)");
    ctx.lineWidth = 12;
    ctx.strokeRect(6, 6, world.width - 12, world.height - 12);
  }
}
