// Desenho em pixel art das armas novas na mão do operador (e nas cartas da
// escolha de arma). Coordenadas locais: a arma aponta para +x, com o centro do
// operador na origem. As armas originais usam o desenho padrão do Player.

const TAU = Math.PI * 2;

function rect(ctx, color, x, y, w, h) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

// Partes que brilham (plasma, gelo, energia) ganham um halo.
function glowRect(ctx, color, x, y, w, h, blur = 8) {
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = blur;
  rect(ctx, color, x, y, w, h);
  ctx.restore();
}

const DESIGNS = {
  // Escopeta de Plasma: cano duplo, bobinas de plasma e bomba embaixo.
  "plasma-shotgun"(ctx) {
    rect(ctx, "#2a1f30", -3, -3, 7, 6);
    rect(ctx, "#4a3552", 4, -6, 13, 12);
    rect(ctx, "#7b6a88", 17, -6, 15, 5);
    rect(ctx, "#7b6a88", 17, 1, 15, 5);
    rect(ctx, "#2a1f30", 17, -1, 15, 2);
    rect(ctx, "#3a2a44", 19, 6, 9, 3);
    for (const x of [6, 9, 12]) glowRect(ctx, "#ff5ad1", x, -5, 2, 10);
    rect(ctx, "#ffe3f6", 32, -6, 2, 5);
    rect(ctx, "#ffe3f6", 32, 1, 2, 5);
  },
  // Metralhadora Rotativa: corpo pesado, caixa de munição e 6 canos que giram.
  "rotary-minigun"(ctx, { spin = 0, time = 0 }) {
    rect(ctx, "#3d3a30", -1, -7, 16, 14);
    rect(ctx, "#5a5544", 3, -10, 9, 3);
    rect(ctx, "#4d5a2a", 1, 7, 11, 6);
    for (let i = 0; i < 4; i += 1) rect(ctx, "#c9a24a", 12 + i * 3, 8, 2, 2);
    rect(ctx, "#2c2a24", 15, -6, 4, 12);
    const phase = time * (2 + spin * 34);
    const barrels = [];
    for (let k = 0; k < 6; k += 1) {
      const a = phase + k * (TAU / 6);
      barrels.push({ y: Math.sin(a) * 4, depth: Math.cos(a) });
    }
    barrels.sort((a, b) => a.depth - b.depth);
    for (const barrel of barrels) {
      const light = Math.round(110 + 70 * (barrel.depth + 1) / 2);
      rect(ctx, `rgb(${light}, ${light - 6}, ${light - 24})`, 19, barrel.y - 1, 18, 2);
    }
    // Canos quentes quando estão girando no máximo.
    if (spin > 0.4) {
      ctx.save();
      ctx.globalAlpha = (spin - 0.4) * 1.2;
      glowRect(ctx, "#ff9a3d", 28, -5, 9, 10, 10);
      ctx.restore();
    }
    rect(ctx, "#2c2a24", 35, -6, 2, 12);
  },
  // Lança-Foguetes: tubo longo, mira em cima e a ponta do foguete na boca.
  "rocket-launcher"(ctx) {
    rect(ctx, "#3b4a28", -10, -7, 5, 14);
    rect(ctx, "#556b3a", -6, -6, 41, 12);
    rect(ctx, "#3b4a28", 2, -6, 3, 12);
    rect(ctx, "#3b4a28", 24, -6, 3, 12);
    rect(ctx, "#ffd23d", 29, -6, 2, 12);
    rect(ctx, "#2a3320", 35, -7, 3, 14);
    rect(ctx, "#ff5a3d", 32, -3, 4, 6);
    rect(ctx, "#2a3320", 10, -10, 7, 4);
    glowRect(ctx, "#ffd23d", 15, -9, 2, 2, 6);
    rect(ctx, "#2a3320", 8, 6, 4, 5);
    rect(ctx, "#2a3320", 17, 6, 4, 5);
  },
  // Rifle de Precisão: cano longo com freio de boca, luneta e bipé dobrado.
  "sniper-rifle"(ctx) {
    rect(ctx, "#2b3442", -10, -3, 12, 6);
    rect(ctx, "#2b3442", -8, -5, 7, 2);
    rect(ctx, "#3a4556", 2, -4, 15, 8);
    rect(ctx, "#55657a", 17, -1.5, 26, 3);
    rect(ctx, "#2b3442", 41, -3, 5, 6);
    rect(ctx, "#1d2530", 4, -10, 15, 5);
    glowRect(ctx, "#ff4d5e", 3, -10, 2, 5, 6);
    rect(ctx, "#8fa2b8", 18, -10, 2, 5);
    rect(ctx, "#2b3442", 27, 2, 11, 1);
    rect(ctx, "#2b3442", 9, 4, 4, 6);
  },
  // Lança-Chamas: tanque de combustível, mangueira e chama-piloto na ponta.
  "flamethrower"(ctx, { time = 0 }) {
    rect(ctx, "#2e241c", 9, 3, 2, 4);
    rect(ctx, "#b33a1f", -5, 5, 15, 8);
    rect(ctx, "#ff7a4d", -3, 6, 11, 2);
    rect(ctx, "#5a1a10", -6, 6, 1, 6);
    rect(ctx, "#5a1a10", 10, 6, 1, 6);
    rect(ctx, "#4a3a30", 0, -5, 19, 9);
    glowRect(ctx, "#ff8a2a", 4, -5, 2, 9, 5);
    glowRect(ctx, "#ff8a2a", 8, -5, 2, 9, 5);
    rect(ctx, "#6b5a4a", 19, -3, 12, 6);
    rect(ctx, "#2e241c", 31, -2, 4, 4);
    const flicker = 3 + Math.abs(Math.sin(time * 23)) * 3;
    ctx.save();
    ctx.shadowColor = "#ffb84d";
    ctx.shadowBlur = 10;
    ctx.fillStyle = "#ffb84d";
    ctx.beginPath(); ctx.moveTo(35, -2); ctx.lineTo(35 + flicker, 0); ctx.lineTo(35, 2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#fff0a0";
    ctx.fillRect(35, -1, 2, 2);
    ctx.restore();
  },
  // Lançador de Discos: trilhos na frente e uma serra carregada girando em cima.
  "disc-launcher"(ctx, { time = 0, recoil = 0 }) {
    rect(ctx, "#1e3332", 6, 5, 4, 6);
    rect(ctx, "#2d4a48", 0, -6, 25, 12);
    glowRect(ctx, "#5ef2d0", 2, -1, 21, 2, 6);
    rect(ctx, "#6b8a88", 25, -7, 9, 2);
    rect(ctx, "#6b8a88", 25, 5, 9, 2);
    if (recoil < 0.5) {
      ctx.save();
      ctx.translate(16, -1);
      ctx.rotate(time * 8);
      ctx.fillStyle = "#c9d6de";
      ctx.beginPath();
      for (let i = 0; i < 12; i += 1) {
        const a = i * (TAU / 12);
        const r = i % 2 ? 6 : 8;
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#2a3640"; ctx.beginPath(); ctx.arc(0, 0, 3, 0, TAU); ctx.fill();
      ctx.restore();
    }
  },
  // Pistolas Gêmeas: uma em cada mão, douradas com detalhe ciano.
  "twin-pistols"(ctx, { recoil = 0, side = 0 }) {
    for (const hand of [-1, 1]) {
      const y = hand * 9;
      // A pistola que acabou de atirar recua.
      const kick = (hand === (side === 0 ? 1 : -1) ? recoil : 0) * 3;
      ctx.save();
      ctx.translate(-kick, 0);
      rect(ctx, "#3a3226", 3, y - 2, 6, 5);
      rect(ctx, "#3a3226", 4, y + 3, 4, 4);
      rect(ctx, "#c9a24a", 6, y - 3, 14, 5);
      glowRect(ctx, "#8ff2ff", 8, y - 1, 10, 1, 4);
      rect(ctx, "#fff6d8", 20, y - 2, 3, 3);
      ctx.restore();
    }
  },
  // Canhão Criogênico: bobinas de gelo, boca larga e a esfera se formando.
  "cryo-cannon"(ctx, { recoil = 0, time = 0 }) {
    rect(ctx, "#1b3044", 4, 6, 5, 5);
    rect(ctx, "#2a4a66", -2, -7, 24, 14);
    for (const x of [5, 10, 15]) glowRect(ctx, "#8fe6ff", x, -8, 2, 16, 7);
    rect(ctx, "#3d6b8f", 22, -8, 9, 16);
    rect(ctx, "#0f2233", 28, -5, 3, 10);
    rect(ctx, "#ffffff", 1, -6, 1, 1);
    rect(ctx, "#ffffff", 3, 5, 1, 1);
    const charge = Math.max(0, 1 - recoil) * (0.8 + 0.2 * Math.sin(time * 6));
    ctx.save();
    ctx.shadowColor = "#8fe6ff";
    ctx.shadowBlur = 12;
    ctx.fillStyle = "#e0f8ff";
    ctx.beginPath(); ctx.arc(29, 0, 2 + charge * 3, 0, TAU); ctx.fill();
    ctx.restore();
  },
  // Besta de Pulso: coronha, braços do arco com pontas de energia e o virote armado.
  "pulse-crossbow"(ctx, { recoil = 0 }) {
    rect(ctx, "#4a3a2a", -6, -2, 26, 5);
    glowRect(ctx, "#9cf55a", 0, 0, 18, 1, 5);
    rect(ctx, "#2e241c", 4, 3, 4, 6);
    ctx.save();
    ctx.strokeStyle = "#5a6b4a";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(18, 0); ctx.quadraticCurveTo(22, -9, 15, -15); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(18, 0); ctx.quadraticCurveTo(22, 9, 15, 15); ctx.stroke();
    // A corda volta para frente logo depois do disparo.
    const pulled = recoil > 0.3 ? 15 : 7;
    ctx.strokeStyle = "#d8f0c8";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(15, -15); ctx.lineTo(pulled, 0); ctx.lineTo(15, 15); ctx.stroke();
    ctx.restore();
    glowRect(ctx, "#9cf55a", 14, -16, 2, 2, 6);
    glowRect(ctx, "#9cf55a", 14, 14, 2, 2, 6);
    if (recoil <= 0.3) {
      rect(ctx, "#cfd8c0", 7, -1, 16, 2);
      ctx.save();
      ctx.shadowColor = "#9cf55a"; ctx.shadowBlur = 8; ctx.fillStyle = "#9cf55a";
      ctx.beginPath(); ctx.moveTo(27, 0); ctx.lineTo(22, -3); ctx.lineTo(22, 3); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  },
  // Arpão Magnético: carretel, ímã em U na frente e o arpão quando está na arma.
  "mag-harpoon"(ctx, { loaded = true }) {
    rect(ctx, "#23272f", 6, 5, 4, 6);
    rect(ctx, "#3a3f4a", 0, -6, 21, 12);
    ctx.save();
    ctx.fillStyle = "#9aa7b4";
    ctx.beginPath(); ctx.arc(6, 0, 4, 0, TAU); ctx.fill();
    ctx.fillStyle = "#3a3f4a";
    ctx.beginPath(); ctx.arc(6, 0, 1.5, 0, TAU); ctx.fill();
    ctx.restore();
    rect(ctx, "#ff5a7a", 21, -8, 9, 3);
    rect(ctx, "#ff5a7a", 21, 5, 9, 3);
    rect(ctx, "#cfd8e0", 30, -8, 2, 3);
    rect(ctx, "#cfd8e0", 30, 5, 2, 3);
    rect(ctx, "#ff5a7a", 19, -8, 2, 16);
    if (loaded) {
      rect(ctx, "#cfd8e0", 14, -1, 16, 2);
      ctx.save();
      ctx.shadowColor = "#6b9cff"; ctx.shadowBlur = 8; ctx.fillStyle = "#6b9cff";
      ctx.beginPath(); ctx.moveTo(37, 0); ctx.lineTo(30, -4); ctx.lineTo(32, 0); ctx.lineTo(30, 4); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  },
};

export function hasWeaponSprite(weaponId) {
  return Boolean(DESIGNS[weaponId]);
}

// Desenha a arma; quem chama já posicionou e girou o contexto.
// visual: { spin, recoil (0 a 1), side, loaded, time, glow, flip }
export function drawWeaponSprite(ctx, weaponId, visual = {}) {
  const design = DESIGNS[weaponId];
  if (!design) return false;
  const state = { time: performance.now() / 1000, ...visual };
  ctx.save();
  // Virado para a esquerda: espelha para a luneta e o tanque ficarem por cima.
  if (state.flip) ctx.scale(1, -1);
  // Recuo do disparo (as pistolas recuam uma de cada vez).
  if (weaponId !== "twin-pistols") ctx.translate(-(state.recoil ?? 0) * 4, 0);
  if (state.glow) {
    ctx.shadowColor = state.glow;
    ctx.shadowBlur = 18;
  }
  design(ctx, state);
  ctx.restore();
  return true;
}

// Ícone da arma para as cartas: a arma desenhada maior num canvas.
export function weaponIconCanvas(weaponId, { scale = 2.2, width = 120, height = 64 } = {}) {
  if (!DESIGNS[weaponId]) return null;
  const canvas = document.createElement("canvas");
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  ctx.scale(ratio * scale, ratio * scale);
  // Centraliza a arma (as armas ocupam mais ou menos de -10 a 46 em x).
  ctx.translate(width / scale / 2 - 18, height / scale / 2);
  drawWeaponSprite(ctx, weaponId, { time: 0.4, spin: 0, recoil: 0, loaded: true });
  return canvas;
}
