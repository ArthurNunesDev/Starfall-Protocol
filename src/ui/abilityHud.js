// HUD de habilidades: barra no centro inferior com um bloco por tecla
// (Q Z X C e a ultimate V maior), ícone por tipo de habilidade, varredura de
// recarga, cargas, efeito em andamento e avisos (pronta, usada, indisponível).
// Ao lado, vida, escudo e a arma. Também normaliza o estado dos dois sistemas
// de habilidade (Operador 01 e especialistas) para um formato único.
import { OPERATORS } from "../data/operators.js";
import { ABILITY_ICONS, VARIANT_ICONS } from "./abilityIcons.js";
import { abilityFor } from "../data/loadouts.js";
import { weaponById, weaponHitDamage, weaponSummary } from "../data/weapons.js";
import { slotKeyLabel } from "../core/keybinds.js";
import { BRADLEY_INFO } from "../core/Vehicle.js";
import { sfx } from "../audio/sfx.js";

const TAU = Math.PI * 2;
const COLORS = Object.freeze({
  ofensiva: "#ffad72",
  defensiva: "#e8c078",
  mobilidade: "#75dfc1",
  controle: "#bca5ff",
  passiva: "#bca5ff",
  ultimate: "#ff6b74",
});
// Ícones 9 × 9 em pixel, um por tipo de habilidade.
const ICON_GRIDS = {
  mobilidade: [".........", "#...#....", ".#...#...", "..#...#..", "...#...#.", "..#...#..", ".#...#...", "#...#....", "........."],
  ofensiva: ["....#....", ".#..#..#.", "..#.#.#..", "...###...", "#########", "...###...", "..#.#.#..", ".#..#..#.", "....#...."],
  defensiva: ["#########", "#.......#", "#.......#", "#...#...#", "#..###..#", ".#..#..#.", ".#.....#.", "..#...#..", "...###..."],
  controle: ["...###...", "..#...#..", ".#.....#.", "#...#...#", "#..###..#", "#...#...#", ".#.....#.", "..#...#..", "...###..."],
  ultimate: ["....#....", "....#....", "...###...", "..#####..", "#########", "..#####..", "...###...", "....#....", "....#...."],
};
const ICONS = Object.freeze({ ...ICON_GRIDS, passiva: ICON_GRIDS.controle });

const BUFFER_WINDOW = 0.35;

function titleCase(label) {
  if (!label) return "";
  if (label.length <= 3) return label;
  return label.charAt(0) + label.slice(1).toLocaleLowerCase("pt-BR");
}

// Ficha de quem está no HUD: um operador ou o Bradley (quando dirigindo).
function operatorFor(operatorId) {
  if (operatorId === BRADLEY_INFO.id) return BRADLEY_INFO;
  return OPERATORS.find((item) => item.id === operatorId) ?? OPERATORS[0];
}

function categoriesFor(operatorId) {
  const operator = operatorFor(operatorId);
  const map = {};
  ["Q", "Z", "X", "C"].forEach((key, index) => { map[key] = operator.abilities[index]?.category ?? "ofensiva"; });
  map.V = "ultimate";
  return map;
}

// Converte o hudState de qualquer sistema de habilidade em uma lista de blocos.
export function normalizeSlots(state, operatorId = state?.operatorId ?? "operator-01") {
  if (!state) return [];
  const slots = normalizeState(state, operatorId);
  const icons = ABILITY_ICONS[operatorId] ?? {};
  for (const slot of slots) {
    slot.operatorId = operatorId;
    // Variação escolhida na tecla (o Bradley e os especialistas usam a única que têm).
    slot.variant ??= operatorId === BRADLEY_INFO.id ? null : abilityFor(operatorId, slot.key)?.id ?? null;
    slot.icon = VARIANT_ICONS[slot.variant] ?? icons[slot.key] ?? null;
  }
  return slots;
}

function normalizeState(state, operatorId) {
  const categories = categoriesFor(operatorId);
  if (Array.isArray(state.slots)) {
    return state.slots.map((slot) => ({
      key: slot.key,
      variant: slot.variant ?? null,
      label: titleCase(slot.label),
      category: categories[slot.key],
      ready: slot.ready === true,
      cooldown: Math.max(0, Number(slot.cooldown) || 0),
      maxCooldown: slot.maxCooldown ?? 0,
      charges: slot.charges ?? null,
      maxCharges: slot.maxCharges ?? null,
      chargesAreActive: slot.chargesAreActive === true,
      recharge: slot.recharge ?? 0,
      rechargeMax: slot.rechargeMax ?? 0,
      active: slot.active ?? 0,
      activeMax: slot.activeMax ?? 0,
      stored: slot.stored ?? null,
      // Laser Gigante: carga em andamento e bônus vermelho/verde.
      charging: slot.charging === true,
      chargeRatio: slot.chargeRatio ?? 0,
      chargeSeconds: slot.chargeSeconds ?? 0,
      chargePhase: slot.chargePhase ?? "normal",
      buffTier: slot.buffTier ?? null,
      status: slot.key === "V" && state.ultimateActive ? "ARMAZ. " + Math.ceil(state.ultimateStoredDamage) : slot.status,
    }));
  }
  return [];
}

// Texto curto de estado (usado pelos botões de toque).
export function slotStatus(slot) {
  if (slot.status) return slot.status;
  return slot.cooldown > 0 ? slot.cooldown.toFixed(1) + "s" : "PRONTO";
}

// Buffer de habilidade: apertar a tecla pouco antes do fim da recarga guarda o
// comando e a habilidade sai sozinha quando ficar pronta. Apertos sem chance
// de sair avisam o HUD ("indisponível"). A ultimate não usa buffer (é segurada).
export function bufferAbilityPresses(input, slots, buffers, deltaTime, onDeny = null) {
  if (!input?.peekPressed || !input.pushPressed) return;
  for (const slot of slots) {
    const code = "Key" + slot.key;
    const waiting = buffers[code] ?? 0;
    if (waiting > 0) {
      if (slot.ready) { input.pushPressed(code); buffers[code] = 0; }
      else buffers[code] = Math.max(0, waiting - deltaTime);
      if (input.peekPressed(code) && !slot.ready) input.consumePressed(code);
      continue;
    }
    if (!input.peekPressed(code) || slot.ready) continue;
    if (slot.key === "V") {
      if (!slot.charging) onDeny?.(slot.key);
      continue;
    }
    if (slot.cooldown > 0 && slot.cooldown <= BUFFER_WINDOW) {
      input.consumePressed(code);
      buffers[code] = BUFFER_WINDOW + 0.05;
    } else {
      onDeny?.(slot.key);
    }
  }
}

const KIND_LABELS = Object.freeze({
  ofensiva: "OFENSIVA", defensiva: "DEFENSIVA", mobilidade: "MOBILIDADE", controle: "CONTROLE", passiva: "PASSIVA", ultimate: "ULTIMATE",
});

function formatNumber(value) {
  return (Math.round(value * 10) / 10).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
}

function wrapText(ctx, text, maxWidth) {
  const words = String(text ?? "").split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width > maxWidth && line) { lines.push(line); line = word; }
    else line = candidate;
  }
  if (line) lines.push(line);
  return lines;
}

// Linhas de números da ficha. Dano no estilo LoL ("base + X% do Dano") vira o
// valor atual com o Dano e o Poder de habilidade do personagem. No Bradley, os
// danos crescem com a wave e com os bônus (damageMultiplier).
function statRows(stats, { damageMultiplier = 1, attributes = null } = {}) {
  const attackDamage = attributes?.damage ?? 10;
  const power = attributes?.power ?? 1;
  return (stats ?? []).map((stat) => {
    if (stat.scaling) {
      const { base, ratio, suffix } = stat.scaling;
      const total = (base + ratio * attackDamage) * power;
      return { label: `${stat.label} · ${formatNumber(base)} + ${Math.round(ratio * 100)}%`, value: `${formatNumber(total)}${suffix}`, damage: true };
    }
    const damage = /dano/i.test(stat.label);
    let value = String(stat.value);
    const match = value.match(/^(\d+(?:[.,]\d+)?)(.*)$/);
    if (damage && match && Math.abs(damageMultiplier - 1) > 0.01) {
      const baseValue = Number(match[1].replace(",", "."));
      value = `${formatNumber(baseValue * damageMultiplier)}${match[2]} (base ${match[1]})`;
    }
    return { label: stat.label, value, damage };
  });
}

// Dados do tooltip de uma habilidade (da ficha em src/data/operators.js).
export function abilityTooltip(slot, { damageMultiplier = 1, attributes = null } = {}) {
  const operator = operatorFor(slot.operatorId);
  const vehicle = operator === BRADLEY_INFO;
  const data = vehicle
    ? (slot.key === "V" ? operator.ultimate : operator.abilities.find((entry) => entry.key === slot.key))
    : abilityFor(operator.id, slot.key, slot.variant);
  if (!data) return null;
  const category = slot.key === "V" ? "ultimate" : data.category ?? slot.category;
  let status = "PRONTA";
  let statusColor = "#7df0b0";
  if (slot.active) { status = "EM USO"; statusColor = "#9af3ff"; }
  else if (!slot.ready) {
    status = slot.cooldown > 0 ? `RECARGA ${formatNumber(slot.cooldown)} s` : "INDISPONÍVEL";
    statusColor = "#f2b45c";
  }
  if (slot.maxCharges > 1) status += `  ·  CARGAS ${slot.charges ?? 0}/${slot.maxCharges}`;
  const rows = statRows(data.stats, { damageMultiplier, attributes: vehicle ? null : attributes });
  const scaled = rows.some((row) => row.damage);
  let note = "";
  if (vehicle) note = scaled && damageMultiplier > 1.01 ? `Dano atual (wave e bônus): ×${formatNumber(damageMultiplier)}` : "";
  else if (scaled && attributes) note = `Seu Dano: ${formatNumber(attributes.damage)} · Poder de habilidade: ${Math.round((attributes.power ?? 1) * 100)}%`;
  return {
    key: slot.key, name: data.name, kind: KIND_LABELS[category] ?? String(category).toUpperCase(),
    color: COLORS[category] ?? COLORS.ofensiva, description: data.description,
    rows, note, status, statusColor,
  };
}

export function weaponTooltip(operatorId, weaponName, { damageMultiplier = 1, attributes = null, weaponId = null } = {}) {
  const operator = operatorFor(operatorId);
  const vehicle = operator === BRADLEY_INFO;
  const evolution = String(weaponName ?? "").match(/\+(\d+)/)?.[1];
  // Arma escolhida (pode ter sido trocada depois de um chefe).
  const chosen = !vehicle && weaponId ? weaponById(weaponId) : null;
  if (chosen) {
    const dano = (attributes?.damage ?? 10) / 10 * (attributes?.weaponBonus ?? 1);
    const rows = chosen.mode === "repair"
      ? [{ label: "Cura", value: `${Math.round(chosen.heal * 100)}% da vida` }, { label: "Intervalo", value: `${formatNumber(chosen.fireInterval)} s` }]
      : [
        { label: chosen.mode === "beam" ? `Dano por segundo · ${formatNumber(chosen.damage / chosen.fireInterval * 10)}% do Dano` : `Dano por acerto · ${formatNumber(weaponHitDamage(chosen) * 10)}% do Dano`,
          value: formatNumber((chosen.mode === "beam" ? chosen.damage / chosen.fireInterval : weaponHitDamage(chosen)) * dano), damage: true },
        { label: "Intervalo", value: `${formatNumber(chosen.fireInterval)} s` },
      ];
    rows.push(chosen.area ? { label: "Raio", value: formatNumber(chosen.area) } : { label: "Alcance", value: formatNumber(chosen.targetRange) });
    return {
      key: "", name: weaponName || chosen.name, kind: "ARMA", color: "#8ceeff", description: chosen.description,
      rows, note: evolution ? `Evolução da arma: nível ${evolution} · ${weaponSummary(chosen)}` : weaponSummary(chosen),
      status: "", statusColor: "",
    };
  }
  const weapon = operator.weapon;
  if (!weapon) return null;
  // A arma atira uma fração do Dano do personagem (o canhão do Bradley cresce com a wave).
  const shot = vehicle ? weapon.damage * damageMultiplier
    : weapon.damage * ((attributes?.damage ?? 10) / 10) * (attributes?.weaponBonus ?? 1);
  return {
    key: "", name: weaponName || weapon.name, kind: "ARMA", color: "#8ceeff", description: weapon.description,
    rows: [
      { label: vehicle ? "Dano por disparo" : `Dano por disparo · ${Math.round(weapon.damage * 10)}% do Dano`, value: formatNumber(shot), damage: true },
      { label: "Intervalo", value: `${formatNumber(weapon.interval)} s` },
      { label: "Alcance de mira", value: formatNumber(weapon.targetRange) },
    ],
    note: evolution ? `Evolução da arma: nível ${evolution}` : "",
    status: "", statusColor: "",
  };
}


// Painel de atributos: medidas e uma linha por atributo (ícone 7 × 7 em pixel).
const ATTRIBUTE_PANEL = Object.freeze({ width: 190, cell: 85, row: 21, header: 18, pad: 10 });
const percent = (value) => `${Math.round(value * 100)}%`;
const bonus = (value) => { const amount = Math.round((value - 1) * 100); return amount === 0 ? "—" : `${amount > 0 ? "+" : ""}${amount}%`; };
const ATTRIBUTE_ROWS = Object.freeze([
  { name: "Dano", color: "#ffad72", value: (a) => formatNumber(a.damage),
    description: "Dano do personagem. Cresce 15% da base a cada nível e com os bônus de \"todo dano\". A arma atira uma fração dele e as habilidades somam base + % do Dano.",
    rows: (a) => [{ label: "Nível", value: String(Math.round(a.level || 1)) }, { label: "Bônus da arma (aprimoramentos)", value: bonus(a.weaponBonus ?? 1) }],
    icon: [".....##", "....###", "...###.", "#.###..", ".###...", ".##....", "#.#...."] },
  { name: "Poder de habilidade", color: "#bca5ff", value: (a) => percent(a.power ?? 1),
    description: "Multiplica o dano final das habilidades (Q Z X C V). Sobe com os aprimoramentos de dano de habilidade.",
    icon: ["...#...", "..###..", "#######", ".#####.", "..###..", ".##.##.", "#.....#"] },
  { name: "Cadência", color: "#ffd36a", value: (a) => bonus(a.fireRate ?? 1),
    description: "Quanto mais rápido a arma atira em relação à base.",
    icon: [".#..#..", "###.###", "###.###", "###.###", "###.###", "###.###", "###.###"] },
  { name: "Crítico", color: "#ff6b74", value: (a) => percent(a.crit ?? 0),
    description: "Chance de cada tiro da arma ser crítico.",
    rows: (a) => [{ label: "Dano do crítico", value: `×${formatNumber(a.critMultiplier ?? 2)}` }],
    icon: ["..###..", ".#...#.", "#..#..#", "#.###.#", "#..#..#", ".#...#.", "..###.."] },
  { name: "Recarga", color: "#75dfc1", value: (a) => bonus(a.cooldown ?? 1),
    description: "Quanto mais rápido as habilidades recarregam.",
    icon: ["#######", ".#...#.", "..#.#..", "...#...", "..#.#..", ".#####.", "#######"] },
  { name: "Velocidade", color: "#8ceeff", value: (a, p) => String(Math.round((p?.baseSpeed ?? 250) * (p?.speedMultiplier ?? 1))),
    description: "Velocidade de movimento, em unidades por segundo.",
    icon: ["#..#...", ".#..#..", "..#..#.", "...#..#", "..#..#.", ".#..#..", "#..#..."] },
  { name: "Redução de dano", color: "#e8c078", value: (a) => percent(Math.max(0, a.armor ?? 0)),
    description: "Parte do dano recebido que é ignorada (armadura dos aprimoramentos e efeitos).",
    icon: ["#######", "#.....#", "#..#..#", "#.###.#", ".#.#.#.", "..#.#..", "...#..."] },
  { name: "Roubo de vida", color: "#ff5a7a", value: (a) => percent(a.lifesteal ?? 0),
    description: "Parte de todo dano causado que volta como vida.",
    icon: ["...#...", "..###..", ".#####.", "###.###", "##...##", ".##.##.", "..###.."] },
]);

function pixelBorder(ctx, x, y, w, h, color, thickness = 2) {
  ctx.fillStyle = color;
  ctx.fillRect(x + thickness, y - thickness, w - thickness * 2, thickness);
  ctx.fillRect(x + thickness, y + h, w - thickness * 2, thickness);
  ctx.fillRect(x - thickness, y + thickness, thickness, h - thickness * 2);
  ctx.fillRect(x + w, y + thickness, thickness, h - thickness * 2);
  // Cantos em degrau.
  ctx.fillRect(x, y, thickness, thickness);
  ctx.fillRect(x + w - thickness, y, thickness, thickness);
  ctx.fillRect(x, y + h - thickness, thickness, thickness);
  ctx.fillRect(x + w - thickness, y + h - thickness, thickness, thickness);
}

function hexToRgb(hex) {
  const value = parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

// Três tons a partir da cor do tipo: principal, brilho e sombra.
function iconTones(color, ready) {
  if (!ready) return { "#": "#56647e", o: "#7d8aa3", x: "#323c52" };
  const [r, g, b] = hexToRgb(color);
  const light = `rgb(${Math.round(r + (255 - r) * 0.6)}, ${Math.round(g + (255 - g) * 0.6)}, ${Math.round(b + (255 - b) * 0.6)})`;
  const dark = `rgb(${Math.round(r * 0.5)}, ${Math.round(g * 0.5)}, ${Math.round(b * 0.5)})`;
  return { "#": color, o: light, x: dark };
}

// Desenha o ícone próprio da habilidade (12 × 12) ou, sem ele, o do tipo (9 × 9).
function drawIcon(ctx, grid, cx, cy, pixel, tones) {
  const size = grid.length * pixel;
  const ox = Math.round(cx - size / 2); const oy = Math.round(cy - size / 2);
  grid.forEach((row, gy) => {
    for (let gx = 0; gx < row.length; gx += 1) {
      const tone = tones[row[gx]];
      if (!tone) continue;
      ctx.fillStyle = tone;
      ctx.fillRect(ox + gx * pixel, oy + gy * pixel, pixel, pixel);
    }
  });
}

function iconGrid(slot) {
  return slot.icon ?? ICONS[slot.category] ?? ICONS.ofensiva;
}

// Ícone em imagem (data URL) para os botões de toque; gerado uma vez por habilidade.
const iconUrls = new Map();
export function abilityIconUrl(slot) {
  if (typeof document === "undefined") return "";
  const key = slot.variant ?? `${slot.operatorId}:${slot.key}`;
  if (iconUrls.has(key)) return iconUrls.get(key);
  const grid = iconGrid(slot);
  const canvas = document.createElement("canvas");
  canvas.width = grid.length * 2; canvas.height = grid.length * 2;
  drawIcon(canvas.getContext("2d"), grid, canvas.width / 2, canvas.height / 2, 2, iconTones(COLORS[slot.category] ?? COLORS.ofensiva, true));
  const url = canvas.toDataURL();
  iconUrls.set(key, url);
  return url;
}

function formatSeconds(value) {
  return value >= 1 ? String(Math.ceil(value)) : value.toFixed(1).replace(".", ",");
}

export class AbilityHud {
  #fx = new Map();
  #last = 0;
  #observed = new Map();

  #observedAt = 0;
  #operatorId = null;

  // Tecla apertada sem a habilidade disponível: o bloco treme e fica vermelho.
  deny(key) {
    this.#state(key).denied = 0.32;
    sfx.play("deny");
  }

  #state(key) {
    if (!this.#fx.has(key)) this.#fx.set(key, { ready: true, cast: 0, readyFlash: 0, denied: 0, maxSeen: 0, lastCooldown: 0 });
    return this.#fx.get(key);
  }

  // Compara com o quadro anterior: ficou pronta (brilho), foi usada (clarão).
  observe(slots, deltaTime) {
    const casts = [];
    // Partida nova, troca de operador ou volta de pausa longa: só registra o estado.
    const now = performance.now();
    const baseline = now - this.#observedAt > 1000 || slots[0]?.operatorId !== this.#operatorId;
    this.#observedAt = now;
    this.#operatorId = slots[0]?.operatorId ?? null;
    if (baseline) this.#fx.clear();
    for (const slot of slots) {
      const fx = this.#state(slot.key);
      fx.cast = Math.max(0, fx.cast - deltaTime);
      fx.readyFlash = Math.max(0, fx.readyFlash - deltaTime);
      fx.denied = Math.max(0, fx.denied - deltaTime);
      // Recarga máxima observada (reserva caso o sistema não informe).
      if (slot.cooldown > fx.lastCooldown + 0.05) fx.maxSeen = slot.cooldown;
      fx.lastCooldown = slot.cooldown;
      const usedCharge = slot.charges !== null && !slot.chargesAreActive && this.#observed.get(slot.key) > slot.charges;
      const placedActive = slot.chargesAreActive && slot.charges > (this.#observed.get(slot.key) ?? slot.charges);
      if (baseline) { fx.ready = slot.ready; fx.lastActive = slot.active; if (slot.charges !== null) this.#observed.set(slot.key, slot.charges); continue; }
      if ((fx.ready && !slot.ready) || usedCharge || placedActive || (slot.active > 0 && fx.lastActive <= 0)) {
        fx.cast = 0.22; casts.push(slot.key);
        sfx.play(slot.key === "V" ? "cast-ultimate" : `cast-${slot.category}`);
      }
      if (!fx.ready && slot.ready) { fx.readyFlash = 0.35; sfx.play("ready"); }
      fx.ready = slot.ready;
      fx.lastActive = slot.active;
      if (slot.charges !== null) this.#observed.set(slot.key, slot.charges);
    }
    return casts;
  }

  // Desenha a barra. Retorna a altura ocupada (para outros elementos do HUD).
  // mouse: posição do cursor no canvas (ou null) · attributes: Dano e Poder do
  // personagem · damageMultiplier: bônus do Bradley (para os tooltips).
  render(ctx, { width, height, slots, player, weaponName, weaponId = null, mouse = null, damageMultiplier = 1, attributes = null, time = performance.now() / 1000 }) {
    const now = time;
    const deltaTime = this.#last ? Math.min(0.1, now - this.#last) : 0;
    this.#last = now;
    this.observe(slots, deltaTime);
    if (!slots.length) return;

    const compact = width < 640;
    const size = compact ? 44 : 52; const ultSize = compact ? 50 : 60; const gap = compact ? 6 : 8; const ultGap = compact ? 10 : 14;
    const barWidth = 4 * size + 3 * gap + ultGap + ultSize;
    const vitalsWidth = compact ? 0 : 176; const vitalsGap = compact ? 0 : 22;
    const total = vitalsWidth + vitalsGap + barWidth;
    const left = Math.round(Math.max(12, (width - total) / 2));
    const bottom = height - (compact ? 22 : 26);

    ctx.save();
    ctx.shadowBlur = 0;
    if (!compact && player) this.#renderVitals(ctx, left, bottom, vitalsWidth, player, weaponName);
    let x = left + vitalsWidth + vitalsGap;
    let hovered = null;
    for (const slot of slots) {
      const isUlt = slot.key === "V";
      if (isUlt) x += ultGap - gap;
      const s = isUlt ? ultSize : size;
      this.#renderSlot(ctx, slot, x, bottom - s, s, now, compact);
      if (mouse && mouse.x >= x && mouse.x <= x + s && mouse.y >= bottom - s - 4 && mouse.y <= bottom + 16) hovered = { slot, x, y: bottom - s, size: s };
      x += s + gap;
    }
    // Cursor sobre o nome da arma: tooltip da arma.
    const weaponHover = !hovered && !compact && mouse && weaponName
      && mouse.x >= left && mouse.x <= left + vitalsWidth && mouse.y >= bottom - 30 - 36 && mouse.y <= bottom - 30 - 16;
    const scaling = { damageMultiplier, attributes, weaponId };
    // Atributos do personagem no canto inferior esquerdo (quando cabe).
    let attributeTip = null;
    if (!compact && attributes && left >= ATTRIBUTE_PANEL.width + 40) {
      attributeTip = this.#renderAttributes(ctx, 16, bottom, attributes, player, hovered || weaponHover ? null : mouse);
    }
    if (hovered) this.#renderTooltip(ctx, abilityTooltip(hovered.slot, scaling), hovered.x + hovered.size / 2, hovered.y - 10, width);
    else if (weaponHover) this.#renderTooltip(ctx, weaponTooltip(slots[0]?.operatorId, weaponName, scaling), left + 60, bottom - 30 - 34, width);
    else if (attributeTip) this.#renderTooltip(ctx, attributeTip.tip, attributeTip.x, attributeTip.y, width);
    ctx.restore();
  }

  // Caixa de descrição: nome, tecla, tipo, texto, números e estado atual.
  #renderTooltip(ctx, tip, anchorX, anchorY, screenWidth) {
    if (!tip) return;
    const width = 316; const pad = 12;
    ctx.save();
    ctx.textBaseline = "alphabetic";
    ctx.font = "500 12px Rajdhani, sans-serif";
    const lines = wrapText(ctx, tip.description, width - pad * 2);
    const rowHeight = 16;
    const height = pad + 18 + 6 + lines.length * 15 + 8 + tip.rows.length * rowHeight + (tip.note ? 18 : 0) + (tip.status ? 22 : 0) + pad - 4;
    const x = Math.round(Math.max(8, Math.min(screenWidth - width - 8, anchorX - width / 2)));
    const y = Math.round(Math.max(8, anchorY - height));
    const color = tip.color;
    // Fundo, borda em pixel e a setinha apontando para o bloco.
    ctx.fillStyle = "rgba(4, 10, 20, .96)";
    ctx.fillRect(x, y, width, height);
    pixelBorder(ctx, x, y, width, height, color);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, width, 2);
    const arrowX = Math.max(x + 12, Math.min(x + width - 12, anchorX));
    ctx.fillStyle = "rgba(4, 10, 20, .96)";
    ctx.beginPath(); ctx.moveTo(arrowX - 7, y + height); ctx.lineTo(arrowX + 7, y + height); ctx.lineTo(arrowX, y + height + 7); ctx.closePath(); ctx.fill();
    let cursor = y + pad + 13;
    // Título: tecla, nome e tipo.
    let titleX = x + pad;
    if (tip.key) {
      const keyText = slotKeyLabel(tip.key);
      ctx.font = "700 11px Rajdhani, sans-serif";
      const keyWidth = Math.max(16, Math.ceil(ctx.measureText(keyText).width) + 6);
      ctx.fillStyle = color;
      ctx.fillRect(titleX, cursor - 12, keyWidth, 16);
      ctx.fillStyle = "#06101c";
      ctx.textAlign = "center";
      ctx.fillText(keyText, titleX + keyWidth / 2, cursor);
      titleX += keyWidth + 6;
    }
    ctx.textAlign = "left";
    ctx.fillStyle = "#f2f9ff";
    ctx.font = "700 15px Rajdhani, sans-serif";
    ctx.fillText(tip.name, titleX, cursor + 1);
    ctx.textAlign = "right";
    ctx.fillStyle = color;
    ctx.font = "700 10px Rajdhani, sans-serif";
    ctx.fillText(tip.kind, x + width - pad, cursor);
    cursor += 20;
    // Descrição.
    ctx.textAlign = "left";
    ctx.fillStyle = "#c4d3e0";
    ctx.font = "500 12px Rajdhani, sans-serif";
    for (const line of lines) { ctx.fillText(line, x + pad, cursor); cursor += 15; }
    cursor += 4;
    ctx.fillStyle = "rgba(160, 190, 215, .18)";
    ctx.fillRect(x + pad, cursor - 8, width - pad * 2, 1);
    // Números (o dano fica na cor da habilidade).
    for (const row of tip.rows) {
      cursor += 2;
      ctx.textAlign = "left";
      ctx.font = "600 11px Rajdhani, sans-serif";
      ctx.fillStyle = row.damage ? color : "#8ea3b6";
      ctx.fillText(row.label, x + pad, cursor + 4);
      ctx.textAlign = "right";
      ctx.font = row.damage ? "700 12px Rajdhani, sans-serif" : "600 11px Rajdhani, sans-serif";
      ctx.fillStyle = row.damage ? "#ffffff" : "#e6f0f8";
      ctx.fillText(row.value, x + width - pad, cursor + 4);
      cursor += rowHeight - 2;
    }
    if (tip.note) {
      cursor += 6;
      ctx.textAlign = "left";
      ctx.font = "600 11px Rajdhani, sans-serif";
      ctx.fillStyle = "#7df0b0";
      ctx.fillText(tip.note, x + pad, cursor + 4);
      cursor += 12;
    }
    if (tip.status) {
      cursor += 10;
      ctx.textAlign = "left";
      ctx.font = "700 11px Rajdhani, sans-serif";
      ctx.fillStyle = tip.statusColor ?? "#9af3ff";
      ctx.fillText(tip.status, x + pad, cursor + 4);
    }
    ctx.restore();
  }

  // Painel de atributos (estilo LoL): Dano, Poder, cadência, crítico, recarga,
  // velocidade, redução de dano e roubo de vida. Cursor em cima explica cada um.
  #renderAttributes(ctx, x, bottom, attributes, player, mouse) {
    const { width, cell, row, header, pad } = ATTRIBUTE_PANEL;
    const height = header + row * 4 + pad * 2 - 2;
    const y = bottom - height;
    ctx.save();
    ctx.fillStyle = "rgba(4, 10, 20, .78)";
    ctx.fillRect(x, y, width, height);
    pixelBorder(ctx, x, y, width, height, "rgba(232, 247, 255, .2)");
    ctx.textBaseline = "alphabetic";
    ctx.font = "700 11px Rajdhani, sans-serif";
    ctx.textAlign = "left";
    ctx.fillStyle = "#c9d5e8";
    ctx.fillText("Atributos", x + pad, y + pad + 9);
    ctx.textAlign = "right";
    ctx.fillStyle = "#8ceeff";
    ctx.fillText(`Nível ${Math.max(1, Math.round(attributes.level || 1))}`, x + width - pad, y + pad + 9);
    let hover = null;
    ATTRIBUTE_ROWS.forEach((entry, index) => {
      const cx = x + pad + (index % 2) * cell;
      const cy = y + pad + header + Math.floor(index / 2) * row;
      drawIcon(ctx, entry.icon, cx + 6, cy + 7, 2, { "#": entry.color });
      ctx.textAlign = "left";
      ctx.font = "700 13px Rajdhani, sans-serif";
      ctx.fillStyle = "#f2f9ff";
      ctx.fillText(entry.value(attributes, player), cx + 17, cy + 12);
      if (mouse && mouse.x >= cx && mouse.x < cx + cell && mouse.y >= cy - 2 && mouse.y < cy + row - 2) {
        hover = { tip: { key: "", name: entry.name, kind: "ATRIBUTO", color: entry.color, description: entry.description,
          rows: entry.rows?.(attributes, player) ?? [], note: "", status: "", statusColor: "" }, x: cx + cell / 2, y: y - 8 };
        ctx.fillStyle = "rgba(232, 247, 255, .08)";
        ctx.fillRect(cx - 3, cy - 3, cell - 2, row - 1);
      }
    });
    ctx.restore();
    return hover;
  }

  #renderVitals(ctx, x, bottom, width, player, weaponName) {
    const health = Math.max(0, player.health); const maxHealth = Math.max(1, player.maxHealth);
    const ratio = Math.min(1, health / maxHealth);
    const shield = player.totalShield ?? 0;
    const barY = bottom - 30;
    ctx.textBaseline = "alphabetic";
    // Arma
    ctx.textAlign = "left";
    ctx.font = "600 12px Rajdhani, sans-serif";
    ctx.fillStyle = "#8ceeff";
    ctx.shadowColor = "rgba(3, 8, 16, .95)"; ctx.shadowBlur = 4;
    ctx.fillText(weaponName ?? "", x, barY - 22);
    // Vida
    ctx.font = "700 12px Rajdhani, sans-serif";
    ctx.fillStyle = "#e8f7ff";
    ctx.fillText(player.vitalsLabel ?? "Vida", x, barY - 6);
    ctx.textAlign = "right";
    ctx.fillText(`${Math.ceil(health)}/${Math.round(maxHealth)}`, x + width, barY - 6);
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(6, 10, 22, .92)"; ctx.fillRect(x, barY, width, 12);
    const color = ratio > 0.35 ? (player.vitalsColor ?? "#5fe0b6") : ratio > 0.2 ? "#f2b45c" : "#f2626e";
    ctx.fillStyle = color; ctx.fillRect(x + 2, barY + 2, Math.round((width - 4) * ratio), 8);
    ctx.fillStyle = "rgba(255, 255, 255, .35)"; ctx.fillRect(x + 2, barY + 2, Math.round((width - 4) * ratio), 2);
    // Marcas na barra: uma por ponto de vida até 20; depois, uma a cada 10.
    const step = maxHealth <= 20 ? 1 : maxHealth <= 400 ? 10 : maxHealth <= 2000 ? 50 : 250;
    ctx.fillStyle = "rgba(6, 10, 22, .9)";
    for (let i = step; i < maxHealth; i += step) ctx.fillRect(Math.round(x + 2 + ((width - 4) * i) / maxHealth), barY + 2, 1, 8);
    pixelBorder(ctx, x, barY, width, 12, "rgba(232, 247, 255, .28)");
    // Escudo
    if (shield > 0) {
      ctx.textAlign = "left";
      ctx.font = "700 12px Rajdhani, sans-serif";
      ctx.fillStyle = player.emergencyShield > 0 ? "#ffd170" : "#75eaff";
      ctx.shadowColor = "rgba(3, 8, 16, .95)"; ctx.shadowBlur = 4;
      ctx.fillText(`Escudo ${Math.ceil(shield)}`, x, barY + 28);
      ctx.shadowBlur = 0;
    }
  }

  #renderSlot(ctx, slot, x0, y0, size, time, compact) {
    const fx = this.#state(slot.key);
    const color = slot.key === "V" && slot.buffTier === "green" ? "#39ff88" : COLORS[slot.category] ?? COLORS.ofensiva;
    const shake = fx.denied > 0 ? Math.sin(time * 70) * 3 * (fx.denied / 0.32) : 0;
    const pop = fx.readyFlash > 0 ? 1 + 0.1 * (fx.readyFlash / 0.35) : 1;
    const cx = x0 + size / 2 + shake; const cy = y0 + size / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(pop, pop);
    const x = -size / 2; const y = -size / 2;
    const ready = slot.ready;
    const coolingFraction = slot.cooldown > 0 ? Math.min(1, slot.cooldown / Math.max(slot.maxCooldown || fx.maxSeen || slot.cooldown, 0.01)) : 0;

    // Fundo e brilho de "pronta".
    ctx.fillStyle = "rgba(8, 14, 28, .9)";
    ctx.fillRect(x, y, size, size);
    if (ready) {
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, size * 0.7);
      glow.addColorStop(0, color + "40"); glow.addColorStop(1, color + "00");
      ctx.fillStyle = glow; ctx.fillRect(x, y, size, size);
    }
    // Ícone
    const grid = iconGrid(slot);
    const pixel = grid.length >= 12 ? (size >= 58 ? 4 : 3) : (size >= 58 ? 4 : 3);
    drawIcon(ctx, grid, 0, slot.charges !== null ? -3 : 0, pixel, iconTones(color, ready));

    // Recarga: escuro varrendo no sentido horário + segundos no centro.
    if (coolingFraction > 0) {
      ctx.save();
      ctx.beginPath(); ctx.rect(x, y, size, size); ctx.clip();
      ctx.fillStyle = "rgba(3, 6, 14, .66)";
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.arc(0, 0, size, -Math.PI / 2, -Math.PI / 2 + coolingFraction * TAU);
      ctx.closePath(); ctx.fill();
      ctx.restore();
      if (!ready) {
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.font = `700 ${size >= 58 ? 20 : 17}px Rajdhani, sans-serif`;
        ctx.fillStyle = "#ffffff"; ctx.shadowColor = "rgba(0, 0, 0, .9)"; ctx.shadowBlur = 4;
        ctx.fillText(formatSeconds(slot.cooldown), 0, 1);
        ctx.shadowBlur = 0;
      }
    }

    // Ultimate do Operador 01 carregando: enche de baixo para cima nas cores das fases.
    if (slot.charging) {
      const phaseColor = slot.chargePhase === "green" ? "#39ff88" : slot.chargePhase === "red" ? "#ff3158" : "#69e5f5";
      const fill = Math.round(size * slot.chargeRatio);
      ctx.fillStyle = phaseColor + "55"; ctx.fillRect(x, y + size - fill, size, fill);
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.font = "700 15px Rajdhani, sans-serif"; ctx.fillStyle = "#ffffff";
      ctx.shadowColor = "rgba(0, 0, 0, .9)"; ctx.shadowBlur = 4;
      ctx.fillText(slot.chargeSeconds.toFixed(1).replace(".", ",") + "s", 0, size * 0.28);
      ctx.shadowBlur = 0;
    }
    // Dano guardado no Reservatório.
    if (slot.stored !== null && slot.stored !== undefined) {
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.font = "700 14px Rajdhani, sans-serif"; ctx.fillStyle = "#ffe0a8";
      ctx.shadowColor = "rgba(0, 0, 0, .9)"; ctx.shadowBlur = 4;
      ctx.fillText(String(Math.ceil(slot.stored)), 0, size * 0.28);
      ctx.shadowBlur = 0;
    }

    // Cargas (ou unidades ativas, como drones e torretas): quadradinhos embaixo.
    if (slot.charges !== null && slot.maxCharges) {
      const pip = 6; const pipGap = 3;
      const totalWidth = slot.maxCharges * pip + (slot.maxCharges - 1) * pipGap;
      for (let i = 0; i < slot.maxCharges; i += 1) {
        const px = Math.round(-totalWidth / 2 + i * (pip + pipGap)); const py = Math.round(size / 2 - 10);
        ctx.fillStyle = i < slot.charges ? (slot.chargesAreActive ? "#e8f7ff" : color) : "rgba(120, 136, 166, .35)";
        ctx.fillRect(px, py, pip, 4);
      }
    }
    // Próxima carga se recarregando enquanto ainda há cargas.
    if (slot.charges !== null && slot.charges > 0 && slot.recharge > 0 && slot.rechargeMax > 0) {
      ctx.fillStyle = "rgba(232, 247, 255, .7)";
      ctx.fillRect(x + 2, y + size - 3, Math.round((size - 4) * (1 - slot.recharge / slot.rechargeMax)), 2);
    }
    // Efeito em andamento: barra que esvazia + borda pulsando.
    const activeRatio = slot.active > 0 && slot.activeMax > 0 ? Math.min(1, slot.active / slot.activeMax) : 0;
    if (activeRatio > 0) {
      ctx.fillStyle = color;
      ctx.fillRect(x + 2, y + size - 5, Math.round((size - 4) * activeRatio), 3);
    }

    // Borda: cor do tipo quando pronta; branca no brilho de "pronta"; vermelha quando indisponível.
    let border = ready ? color : "rgba(110, 126, 156, .55)";
    if (activeRatio > 0) border = Math.floor(time * 6) % 2 ? color : "#ffffff";
    if (fx.readyFlash > 0) border = "#ffffff";
    if (fx.denied > 0) border = "#ff5a64";
    pixelBorder(ctx, x, y, size, size, border);
    // Clarão ao usar.
    if (fx.cast > 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${0.5 * (fx.cast / 0.22)})`;
      ctx.fillRect(x, y, size, size);
    }
    if (fx.denied > 0) {
      ctx.fillStyle = `rgba(255, 70, 85, ${0.25 * (fx.denied / 0.32)})`;
      ctx.fillRect(x, y, size, size);
    }

    // Tecla (a escolhida em Configurações → Teclas), num "botão" no canto.
    const keySize = compact ? 14 : 16;
    const keyText = slotKeyLabel(slot.key);
    ctx.font = `700 ${compact ? 10 : 11}px Rajdhani, sans-serif`;
    const keyWidth = Math.max(keySize, Math.ceil(ctx.measureText(keyText).width) + 6);
    ctx.fillStyle = "#0d1626"; ctx.fillRect(x - 5, y - 5, keyWidth, keySize);
    pixelBorder(ctx, x - 5, y - 5, keyWidth, keySize, ready ? "#e8f7ff" : "#6d7c98", 1);
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillStyle = ready ? "#ffffff" : "#9aa8c0";
    ctx.fillText(keyText, x - 5 + keyWidth / 2, y - 5 + keySize / 2 + 1);
    ctx.restore();

    // Nome embaixo.
    if (!compact) {
      ctx.save();
      ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
      ctx.font = "600 11px Rajdhani, sans-serif";
      ctx.fillStyle = ready ? "#c9d5e8" : "#7f8fab";
      ctx.shadowColor = "rgba(3, 8, 16, .95)"; ctx.shadowBlur = 4;
      ctx.fillText(slot.label, x0 + size / 2, y0 + size + 16);
      ctx.restore();
    }
  }
}
