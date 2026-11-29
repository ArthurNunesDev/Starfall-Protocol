import { touchHud } from "../ui/touchHud.js";
import { AUGMENT_ICONS } from "./augmentIcons.js";
import { RARITIES } from "./Augments.js";
import { settings } from "./Settings.js";
import { WORLD } from "./World.js";
import { createMapStructures, renderMapStructures } from "./MapStructures.js";
import { getScenery, loadSceneries } from "../maps/scenery.js";

export class Renderer {
  #canvas;
  #context;
  #observer;
  #width = 0;
  #height = 0;
  #pixelRatio = 1;
  #stars;
  #structureCache = new Map();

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

  render({ world, map, player, enemies, weapons, abilities, camera, experience = null, elapsedTime = 0, enemyCount = 0, kills = 0, wave = 1, waveInfo = null, waveAnnouncementRemaining = 0, allies = [], squad = false, augments = null }) {
    const ctx = this.#context;
    ctx.setTransform(this.#pixelRatio, 0, 0, this.#pixelRatio, 0, 0);
    ctx.clearRect(0, 0, this.#width, this.#height);
    ctx.fillStyle = "#050b16";
    ctx.fillRect(0, 0, this.#width, this.#height);
    // Mapas com cenário próprio em pixel art; os demais seguem o desenho original.
    const candidate = getScenery(map?.id);
    const scenery = candidate?.ready ? candidate : null;
    const viewport = { width: this.#width, height: this.#height };
    ctx.save();
    // Pixel art exige deslocamento inteiro para não "tremer"; os outros mapas ficam como estavam.
    ctx.translate(scenery ? -Math.round(camera.x) : -camera.x, scenery ? -Math.round(camera.y) : -camera.y);
    if (scenery) this.#renderSceneryWorld(ctx, { world, camera, viewport, scenery, player, enemies, weapons, abilities, allies, squad, augments });
    else {
      this.#renderWorld(world, camera, map);
      enemies?.render(ctx);
      for (const ally of allies) {
        ally.abilities?.render(ctx, ally.player);
        ally.weapons?.render(ctx);
      }
      abilities?.render(ctx, player);
      weapons?.render(ctx);
      for (const ally of allies) ally.augments?.render(ctx, ally.player);
      augments?.render(ctx, player);
      for (const ally of allies) {
        if (ally.player.health <= 0) continue;
        ally.player.render(ctx, ally.abilities?.weaponVisualState ?? null);
        this.#renderNameTag(ctx, ally.player, ally.label ?? "ALIADO", "#ffcf7a");
      }
      // No co-op, um operador abatido some do mapa até reviver.
      if (!squad || player.health > 0) {
        player.render(ctx, abilities?.weaponVisualState ?? null);
        if (squad) this.#renderNameTag(ctx, player, "VOCÊ", "#8ceeff");
      }
    }
    scenery?.renderLights(ctx, world, camera, viewport, performance.now() / 1000);
    ctx.restore();
    scenery?.renderVignette(ctx, this.#width, this.#height, camera, performance.now() / 1000);
    this.#renderHud({ augments, elapsedTime, enemyCount, kills, wave, waveInfo, waveAnnouncementRemaining, player, experience, map, operatorId: player?.operatorId, weaponName: weapons?.weapon?.name, abilities: abilities?.hudState ?? null });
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
  #renderSceneryWorld(ctx, { world, camera, viewport, scenery, player, enemies, weapons, abilities, allies, squad, augments }) {
    scenery.renderGround(ctx, world, camera, viewport);
    enemies?.renderGroundLayer(ctx);
    const props = scenery.visibleProps(world, camera, viewport);
    const drawables = props.map((prop) => ({ y: prop.y, draw: () => scenery.drawProp(ctx, prop) }));
    for (const enemy of enemies?.renderables ?? []) drawables.push({ y: enemy.y + enemy.radius * 0.6, draw: () => enemy.render(ctx) });
    for (const ally of allies) {
      if (ally.player.health <= 0) continue;
      drawables.push({ y: ally.player.y + 14, draw: () => {
        ally.player.render(ctx, ally.abilities?.weaponVisualState ?? null);
        this.#renderNameTag(ctx, ally.player, ally.label ?? "ALIADO", "#ffcf7a");
      } });
    }
    if (!squad || player.health > 0) {
      drawables.push({ y: player.y + 14, draw: () => {
        player.render(ctx, abilities?.weaponVisualState ?? null);
        if (squad) this.#renderNameTag(ctx, player, "VOCÊ", "#8ceeff");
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
      if (body.health <= 0 || !hidden(body)) continue;
      ctx.save();
      ctx.globalAlpha = 0.45;
      body.render(ctx, visual ?? null);
      ctx.restore();
    }
    for (const ally of allies) {
      ally.abilities?.render(ctx, ally.player);
      ally.weapons?.render(ctx);
    }
    abilities?.render(ctx, player);
    weapons?.render(ctx);
    for (const ally of allies) ally.augments?.render(ctx, ally.player);
    augments?.render(ctx, player);
    enemies?.renderAirLayer(ctx);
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

  #renderSquadHud(player, allies, camera) {
    const ctx = this.#context;
    ctx.save();
    ctx.shadowColor = "rgba(3, 8, 16, .95)";
    ctx.shadowBlur = 4;
    allies.forEach((ally, index) => {
      const y = 104 + index * 26;
      const ratio = Math.max(0, Math.min(1, ally.player.health / ally.player.maxHealth));
      ctx.textAlign = "left";
      ctx.font = "700 11px Rajdhani, sans-serif";
      ctx.fillStyle = ally.player.health > 0 ? "#ffcf7a" : "#f16e79";
      const status = ally.player.health > 0
        ? `${Math.ceil(ally.player.health)} / ${Math.round(ally.player.maxHealth)}`
        : "ABATIDO · VOLTA NA PRÓXIMA WAVE";
      ctx.fillText(`${ally.label ?? "ALIADO"}  ·  ${status}`, 20, y);
      ctx.fillStyle = "rgba(4, 13, 25, .9)";
      ctx.fillRect(20, y + 6, 170, 5);
      ctx.fillStyle = ratio > 0.35 ? "#ffcf7a" : "#f16e79";
      ctx.fillRect(20, y + 6, 170 * ratio, 5);
      if (ally.player.health > 0 && settings.get("allyArrow")) this.#renderOffscreenArrow(ally.player, camera);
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

  // Indica a direção do aliado quando ele está fora da área visível.
  #renderOffscreenArrow(target, camera) {
    const ctx = this.#context;
    const screenX = target.x - camera.x;
    const screenY = target.y - camera.y;
    const margin = 28;
    if (screenX >= 0 && screenX <= this.#width && screenY >= 0 && screenY <= this.#height) return;
    const centerX = this.#width / 2;
    const centerY = this.#height / 2;
    const angle = Math.atan2(screenY - centerY, screenX - centerX);
    const scale = Math.min(
      Math.abs((centerX - margin) / (Math.cos(angle) || 0.0001)),
      Math.abs((centerY - margin) / (Math.sin(angle) || 0.0001)),
    );
    const x = centerX + Math.cos(angle) * scale;
    const y = centerY + Math.sin(angle) * scale;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = "#ffcf7a";
    ctx.shadowColor = "#ffcf7a";
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(-8, -8);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-8, 8);
    ctx.closePath();
    ctx.fill();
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

  #renderHud({ augments, elapsedTime, enemyCount, kills, wave, waveInfo, waveAnnouncementRemaining, player, experience, weaponName, abilities }) {
    const ctx = this.#context;
    const info = waveInfo ?? { wave, phase: "combat", timeLeft: 0, remaining: enemyCount, quota: Math.max(1, enemyCount), bossWave: false, boss: null, maxWaves: 100 };
    ctx.save();
    // Contorno escuro nos textos do HUD: continuam legíveis sobre neve e chão claro.
    ctx.shadowColor = "rgba(3, 8, 16, .95)";
    ctx.shadowBlur = 4;
    ctx.textAlign = "left";
    ctx.font = "600 11px Rajdhani, sans-serif";
    ctx.fillStyle = "rgba(121, 234, 255, 0.82)";
    ctx.fillText("ARMAMENTO  ·  " + (weaponName ?? "DESCONHECIDO").toLocaleUpperCase("pt-BR"), 20, this.#height - 18);
    if (experience) this.#renderExperience(experience);
    if (augments?.picks.size) this.#renderAugmentIcons(augments.summary);
    if (player?.totalShield > 0) {
      ctx.font = "700 11px Rajdhani, sans-serif";
      ctx.fillStyle = player.emergencyShield > 0 ? "#ffd170" : "#75eaff";
      ctx.fillText("ESCUDO  " + Math.ceil(player.totalShield), 20, 30);
    }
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
    if (waveAnnouncementRemaining > 0) this.#renderWaveAnnouncement(info, waveAnnouncementRemaining);
    if (experience?.levelUpTimer > 0) this.#renderLevelUp(experience);
    this.#renderAbilityHud(abilities);
    ctx.restore();
  }

  #renderExperience(experience) {
    const ctx = this.#context;
    ctx.textAlign = "left";
    ctx.fillStyle = "#8ceeff";
    ctx.font = "700 11px Rajdhani, sans-serif";
    ctx.fillText(`NÍVEL ${experience.level}  ·  XP ${experience.current}/${experience.required}`, 20, 54);
    ctx.fillStyle = "rgba(4, 13, 25, .9)";
    ctx.fillRect(20, 62, 170, 5);
    ctx.fillStyle = "#65e8ff";
    ctx.fillRect(20, 62, 170 * Math.max(0, Math.min(1, experience.current / experience.required)), 5);
  }

  // Aprimoramentos escolhidos: um ícone por carta, com a borda da raridade e o nível.
  #iconPaths = new Map();
  #renderAugmentIcons(summary) {
    const ctx = this.#context;
    const size = 20; const gap = 3; const x0 = 20; const y = 72;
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

  #renderBossBar(info) {
    const ctx = this.#context;
    const width = Math.min(460, this.#width - 60);
    const x = (this.#width - width) / 2;
    const y = (touchHud.active ? 44 : 10) + 66;
    const ratio = Math.max(0, Math.min(1, info.boss.health / Math.max(1, info.boss.maxHealth)));
    ctx.save();
    ctx.fillStyle = "rgba(3, 8, 16, .72)";
    ctx.fillRect(x - 10, y - 13, width + 20, 46);
    ctx.textAlign = "center";
    ctx.font = "700 12px Rajdhani, sans-serif";
    ctx.fillStyle = "#ffb3b9";
    ctx.shadowColor = "#050b16";
    ctx.shadowBlur = 6;
    ctx.fillText(`${info.bossTitle}${info.boss.phaseTwo ? "  ·  ENFURECIDO" : ""}`, this.#width / 2, y);
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(3, 8, 16, .9)";
    ctx.fillRect(x, y + 6, width, 9);
    ctx.fillStyle = info.boss.phaseTwo ? "#ff5d6c" : "#f36b75";
    ctx.fillRect(x, y + 6, width * ratio, 9);
    ctx.fillStyle = "rgba(255, 255, 255, .25)";
    ctx.fillRect(x, y + 6, width * ratio, 2);
    ctx.fillStyle = "rgba(5, 11, 22, .7)";
    for (let i = 1; i < 10; i += 1) ctx.fillRect(x + (width * i) / 10, y + 6, 1, 9);
    ctx.strokeStyle = "rgba(255, 179, 185, .6)";
    ctx.strokeRect(x + 0.5, y + 6.5, width - 1, 8);
    ctx.font = "600 9px Rajdhani, sans-serif";
    ctx.fillStyle = "#f3f7ff";
    ctx.fillText(`${Math.ceil(info.boss.health)} / ${Math.ceil(info.boss.maxHealth)}`, this.#width / 2, y + 27);
    ctx.restore();
  }

  #renderLevelUp(experience) {
    const ctx = this.#context;
    const remaining = experience.levelUpTimer;
    const alpha = Math.min(1, remaining * 2, (2.6 - remaining) * 4);
    const y = this.#height * 0.62;
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.textAlign = "center";
    ctx.shadowColor = "#48dff5";
    ctx.shadowBlur = 14;
    ctx.font = "700 20px Rajdhani, sans-serif";
    ctx.fillStyle = "#9af3ff";
    ctx.fillText(`NÍVEL ${experience.level}`, this.#width / 2, y - (2.6 - remaining) * 6);
    ctx.shadowBlur = 0;
    ctx.font = "700 10px Rajdhani, sans-serif";
    ctx.fillStyle = "#79e8c5";
    ctx.fillText("NOVO APRIMORAMENTO", this.#width / 2, y + 16 - (2.6 - remaining) * 6);
    ctx.restore();
  }

  #renderWaveAnnouncement(info, remaining) {
    const ctx = this.#context;
    const alpha = Math.min(1, remaining * 2, (3 - remaining) * 3);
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

  #renderAbilityHud(state) {
    if (!state) return;
    const ctx = this.#context;
    if (Array.isArray(state.slots)) {
      if (touchHud.active) {
        touchHud.slots = state.slots.map((slot) => ({ key: slot.key, label: slot.label, ready: slot.ready, status: slot.key === "V" && state.ultimateActive
          ? "ARMAZ. " + Math.ceil(state.ultimateStoredDamage)
          : slot.status ?? (slot.cooldown > 0 ? slot.cooldown.toFixed(1) + "s" : "PRONTO") }));
        return;
      }
      const width = 78; const height = 32; const gap = 4;
      const totalWidth = state.slots.length * width + (state.slots.length - 1) * gap;
      const startX = Math.max(6, (this.#width - totalWidth) / 2);
      const y = this.#height - 50;
      state.slots.forEach((slot, index) => {
        const x = startX + index * (width + gap);
        const status = slot.key === "V" && state.ultimateActive
          ? "ARMAZ. " + Math.ceil(state.ultimateStoredDamage) + " · " + state.ultimateCharge.toFixed(1) + "s"
          : slot.status ?? (slot.cooldown > 0 ? slot.cooldown.toFixed(1) + "s" : "PRONTO");
        ctx.fillStyle = "rgba(4, 13, 25, 0.88)"; ctx.fillRect(x, y, width, height);
        ctx.strokeStyle = slot.ready ? "rgba(86,210,235,.6)" : "rgba(122,143,164,.3)";
        ctx.strokeRect(x, y, width, height);
        ctx.textAlign = "left"; ctx.font = "700 9px Rajdhani, sans-serif";
        ctx.fillStyle = slot.ready ? "#8ceeff" : "#91a2b2"; ctx.fillText(slot.key, x + 5, y + 11);
        ctx.font = "600 8px Rajdhani, sans-serif"; ctx.fillStyle = "#d8e8f4";
        ctx.fillText(slot.label, x + 18, y + 11);
        ctx.textAlign = "center"; ctx.font = "600 9px Rajdhani, sans-serif";
        ctx.fillStyle = slot.ready ? "#79e8c5" : "#b0bac5"; ctx.fillText(status, x + width / 2, y + 25);
      });
      if (state.focusRemaining > 0) {
        ctx.textAlign = "center"; ctx.font = "700 10px Rajdhani, sans-serif";
        ctx.fillStyle = "#bba8ff";
        ctx.fillText("FOCO ABSOLUTO  " + state.focusRemaining.toFixed(1) + "s", this.#width / 2, y - 9);
      }
      return;
    }
    const slots = [
      { key: "Q", label: "FENDA", status: state.riftCharges + "/2", ready: state.riftCharges > 0 },
      { key: "Z", label: "PULSO", status: state.pulseCooldown > 0 ? state.pulseCooldown.toFixed(1) + "s" : "PRONTO", ready: state.pulseCooldown <= 0 },
      { key: "X", label: "SOBRECARGA", status: state.overloadRemaining > 0 ? state.overloadRemaining.toFixed(1) + "s" : state.overloadCooldown > 0 ? state.overloadCooldown.toFixed(1) + "s" : "PRONTO", ready: state.overloadCooldown <= 0 },
      { key: "C", label: "DRONES", status: state.droneCount + "/3" + (state.droneCooldown > 0 ? " · " + state.droneCooldown.toFixed(1) + "s" : ""), ready: state.droneCooldown <= 0 && state.droneCount < 3 },
      { key: "V", label: "LASER", status: state.ultimateCharging ? state.ultimateCharge.toFixed(1) + "/10s" : state.ultimateCooldown > 0 ? state.ultimateCooldown.toFixed(1) + "s" : state.ultimateBuffRemaining > 0 ? "BUFF " + state.ultimateBuffRemaining.toFixed(0) + "s" : "PRONTO", ready: state.ultimateCooldown <= 0 },
    ];
    if (touchHud.active) { touchHud.slots = slots; return; }
    const width = 68; const height = 30; const gap = 4;
    const totalWidth = slots.length * width + (slots.length - 1) * gap;
    const startX = Math.max(6, (this.#width - totalWidth) / 2); const y = this.#height - 48;
    slots.forEach((slot, index) => {
      const x = startX + index * (width + gap);
      ctx.fillStyle = "rgba(4, 13, 25, 0.86)"; ctx.fillRect(x, y, width, height);
      ctx.strokeStyle = slot.ready ? "rgba(86, 210, 235, 0.55)" : "rgba(122, 143, 164, 0.3)";
      ctx.strokeRect(x, y, width, height);
      ctx.textAlign = "left"; ctx.font = "700 9px Rajdhani, sans-serif";
      ctx.fillStyle = slot.ready ? "#8ceeff" : "#91a2b2"; ctx.fillText(slot.key, x + 5, y + 11);
      ctx.font = "600 8px Rajdhani, sans-serif"; ctx.fillStyle = "#d8e8f4"; ctx.fillText(slot.label, x + 17, y + 11);
      ctx.textAlign = "center"; ctx.font = "600 9px Rajdhani, sans-serif";
      ctx.fillStyle = slot.ready ? "#79e8c5" : "#b0bac5"; ctx.fillText(slot.status, x + width / 2, y + 24);
    });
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
