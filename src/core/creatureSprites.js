// Folhas de sprite dos inimigos novos, desenhadas em pixel art por código na
// hora em que o jogo carrega. O resultado tem o mesmo formato das folhas em
// assets/sprites/enemies (quadros de 64×64, 8 direções e animações com eventos),
// então o resto do jogo (animação, rede, cores de aliado) funciona igual.

const DIRECTIONS = Object.freeze(["N", "NE", "E", "SE", "S", "SW", "W", "NW"]);
const CELL = 64;
const PIVOT = Object.freeze({ x: 32, y: 38 });
const OUTLINE = "#120c1a";
const DIR_VECTOR = Object.freeze({
  N: [0, -1], NE: [0.7, -0.7], E: [1, 0], SE: [0.7, 0.7], S: [0, 1], SW: [-0.7, 0.7], W: [-1, 0], NW: [-0.7, -0.7],
});

// ---------- Pincéis em pixel ----------

function rect(ctx, color, x, y, w = 1, h = 1) {
  if (w <= 0 || h <= 0) return;
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

// Elipse cheia linha por linha (bordas em degrau, como pixel art).
function ellipse(ctx, cx, cy, rx, ry, colorFor) {
  const top = Math.ceil(-ry);
  for (let dy = top; dy <= Math.floor(ry); dy += 1) {
    const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy / ry) ** 2)));
    if (half <= 0) continue;
    rect(ctx, typeof colorFor === "function" ? colorFor(dy, ry) : colorFor, Math.round(cx) - half, Math.round(cy) + dy, half * 2, 1);
  }
}

// Corpo com contorno escuro, sombra embaixo e luz em cima.
function blob(ctx, cx, cy, rx, ry, { fill, dark, light, outline = OUTLINE }) {
  ellipse(ctx, cx, cy, rx + 1, ry + 1, outline);
  ellipse(ctx, cx, cy, rx, ry, (dy, r) => (dy > r * 0.4 ? dark : dy < -r * 0.45 ? light : fill));
}

function line(ctx, color, x0, y0, x1, y1, size = 1) {
  const steps = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    rect(ctx, color, x0 + (x1 - x0) * t - (size - 1) / 2, y0 + (y1 - y0) * t - (size - 1) / 2, size, size);
  }
}

function shadow(ctx, cx, y, rx, alpha = 0.32) {
  ellipse(ctx, cx, y, rx, Math.max(1.5, rx * 0.28), `rgba(0, 0, 0, ${alpha})`);
}

function glowDot(ctx, color, x, y, r) {
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = r * 3;
  ellipse(ctx, x, y, r, r, color);
  ctx.restore();
}

// ---------- Criaturas ----------
// draw(ctx, pose): pose = { view: "front" | "side" | "back", fx (−1..1, já
// espelhado para a direita), bob, step, attack (0..1 ou null), kind, frame }.

const DESIGNS = {
  // Ácaro: inseto voador pequeno, vem em bando e passa por cima das paredes.
  mite: {
    colors: { fill: "#c2365e", dark: "#7a1f40", light: "#ff7a98" },
    remains: "#7a1f40",
    draw(ctx, pose) {
      const c = this.colors;
      const lunge = pose.attack !== null ? Math.sin(pose.attack * Math.PI) : 0;
      const side = pose.view === "side";
      const cx = 32 + (side ? lunge * 5 : 0);
      const cy = 27 + pose.bob * 2 + (pose.view === "front" ? lunge * 3 : 0);
      shadow(ctx, 32, 46, 7, 0.28);
      const wingUp = pose.frame % 2 === 0;
      const wing = "rgba(200, 238, 255, 0.75)";
      // Asas atrás do corpo.
      if (side) ellipse(ctx, cx - 3, cy - 6, 6, wingUp ? 3 : 1.5, wing);
      else {
        ellipse(ctx, cx - 7, cy - 4 - (wingUp ? 2 : 0), 5, wingUp ? 3 : 1.5, wing);
        ellipse(ctx, cx + 7, cy - 4 - (wingUp ? 2 : 0), 5, wingUp ? 3 : 1.5, wing);
      }
      // Patinhas penduradas.
      for (let i = -1; i <= 1; i += 1) line(ctx, "#3a1424", cx + i * 3, cy + 4, cx + i * 4 + (pose.frame % 2 ? 1 : -1), cy + 8);
      if (side) blob(ctx, cx - 5, cy + 1, 4, 3, { fill: c.dark, dark: "#4d1328", light: c.fill });
      blob(ctx, cx, cy, 6, 5, c);
      if (pose.view === "back") return;
      const eye = "#ffe25a";
      if (side) { rect(ctx, eye, cx + 3, cy - 2, 2, 2); rect(ctx, eye, cx + 5, cy, 1, 1); }
      else { rect(ctx, eye, cx - 3, cy - 2, 2, 2); rect(ctx, eye, cx + 1, cy - 2, 2, 2); }
      // Mandíbulas abrindo no ataque.
      if (lunge > 0.2) {
        if (side) { rect(ctx, "#f2d6dc", cx + 6, cy + 1, 2, 1); rect(ctx, "#f2d6dc", cx + 6, cy + 3, 2, 1); }
        else { rect(ctx, "#f2d6dc", cx - 3, cy + 5, 1, 2); rect(ctx, "#f2d6dc", cx + 2, cy + 5, 1, 2); }
      }
    },
  },

  // Vigia: tripé com um olho-lente que mira de longe e dispara um laser.
  sentinel: {
    colors: { fill: "#3f6475", dark: "#263f4c", light: "#6e9bb0" },
    remains: "#263f4c",
    draw(ctx, pose) {
      const c = this.colors;
      const cx = 32; const cy = 29 + pose.bob;
      shadow(ctx, 32, 47, 11);
      // Três pernas finas.
      const swing = pose.step;
      const leg = "#8aa3ad";
      line(ctx, OUTLINE, cx - 3, cy + 3, cx - 10 - swing, 46, 2);
      line(ctx, OUTLINE, cx + 3, cy + 3, cx + 10 + swing, 46, 2);
      line(ctx, OUTLINE, cx, cy + 4, cx + 2 - swing, 47, 2);
      line(ctx, leg, cx - 3, cy + 3, cx - 10 - swing, 45);
      line(ctx, leg, cx + 3, cy + 3, cx + 10 + swing, 45);
      line(ctx, leg, cx, cy + 4, cx + 2 - swing, 46);
      blob(ctx, cx, cy, 8, 5, c);
      rect(ctx, "#1d2f38", cx - 5, cy + 1, 10, 1);
      // Haste e olho.
      rect(ctx, OUTLINE, cx - 2, cy - 11, 4, 8);
      rect(ctx, "#5d7c88", cx - 1, cy - 10, 2, 7);
      const ex = cx + (pose.view === "side" ? 2 : 0) * Math.sign(pose.fx || 1);
      const ey = cy - 14;
      blob(ctx, ex, ey, 5, 5, c);
      if (pose.view === "back") { rect(ctx, "#1d2f38", ex - 2, ey - 1, 4, 2); return; }
      const charge = pose.attack !== null ? pose.attack : 0;
      const lx = ex + (pose.view === "side" ? 2 : pose.fx * 1.5);
      ellipse(ctx, lx, ey, 3, 3, "#5a0d18");
      if (charge > 0) glowDot(ctx, charge > 0.75 ? "#ffe0e4" : "#ff4d5e", lx, ey, 1.5 + charge * 2);
      else { ellipse(ctx, lx, ey, 2, 2, "#ff4d5e"); rect(ctx, "#ffd0d6", lx - 1, ey - 1, 1, 1); }
    },
  },

  // Morteiro: carapaça pesada com um canhão nas costas que lança bombas.
  mortar: {
    colors: { fill: "#7d6b3a", dark: "#4d4224", light: "#a99559" },
    remains: "#4d4224",
    draw(ctx, pose) {
      const c = this.colors;
      const cx = 32; const cy = 35 + pose.bob;
      const fire = pose.attack !== null ? pose.attack : -1;
      const recoil = fire > 0.45 && fire < 0.75 ? 2 : 0;
      shadow(ctx, 32, 46, 15);
      // Quatro patas curtas.
      for (const [sx, phase] of [[-1, 0], [1, 1]]) {
        for (const back of [0, 1]) {
          const lift = (pose.step !== 0 && (back + phase) % 2 === 0) ? -1 : 0;
          const x0 = cx + sx * (6 + back * 6); const x1 = cx + sx * (10 + back * 6);
          line(ctx, OUTLINE, x0, cy + 4, x1, 45 + lift, 3);
          line(ctx, "#3a3020", x0, cy + 4, x1, 44 + lift, 1);
        }
      }
      blob(ctx, cx, cy, 13, 7, c);
      // Placas da carapaça.
      rect(ctx, c.dark, cx - 8, cy - 3, 1, 6); rect(ctx, c.dark, cx, cy - 6, 1, 8); rect(ctx, c.dark, cx + 7, cy - 3, 1, 6);
      // Canhão nas costas, apontando para onde ele olha.
      const tube = "#5a5e66"; const tubeDark = "#33363c";
      const side = pose.view === "side";
      const baseX = cx - (side ? 3 : 0); const baseY = cy - 5 + recoil;
      const tipX = baseX + (side ? 6 : 0); const tipY = baseY - 11 + recoil;
      line(ctx, OUTLINE, baseX, baseY, tipX, tipY, 6);
      line(ctx, tube, baseX, baseY, tipX, tipY, 4);
      line(ctx, tubeDark, baseX + 1, baseY, tipX + 1, tipY, 1);
      ellipse(ctx, tipX, tipY, 3, 2, OUTLINE);
      ellipse(ctx, tipX, tipY, 2, 1, fire > 0.45 && fire < 0.7 ? "#ffd27a" : "#1b1c20");
      if (fire > 0.45 && fire < 0.7) glowDot(ctx, "#ff9a3d", tipX, tipY - 3, 3);
      if (pose.view === "back") return;
      // Olhos em hastes na frente.
      const eye = "#ffd25a";
      if (side) { line(ctx, OUTLINE, cx + 9, cy - 1, cx + 11, cy - 5, 2); rect(ctx, eye, cx + 11, cy - 6, 2, 2); }
      else { rect(ctx, eye, cx - 5, cy - 2, 2, 2); rect(ctx, eye, cx + 3, cy - 2, 2, 2); }
    },
  },

  // Simbionte: água-viva que flutua atrás dos outros e cura o grupo.
  symbiote: {
    colors: { fill: "#4fd18b", dark: "#2a8a58", light: "#a6ffd0" },
    remains: "#2a8a58",
    draw(ctx, pose) {
      const c = this.colors;
      const pulse = pose.attack !== null ? Math.sin(pose.attack * Math.PI) : 0;
      const cx = 32; const cy = 22 + pose.bob * 2;
      shadow(ctx, 32, 46, 9, 0.22);
      // Tentáculos balançando.
      for (let i = 0; i < 5; i += 1) {
        const x = cx - 8 + i * 4;
        for (let k = 0; k < 10; k += 1) {
          const sway = Math.round(Math.sin(pose.frame * 1.3 + i + k * 0.6) * 1.5);
          rect(ctx, k > 6 ? "#2a8a58" : "#3fb87a", x + sway, cy + 3 + k, 1, 1);
        }
      }
      // Cúpula translúcida (só a metade de cima da elipse).
      const rx = 11 + pulse * 2; const ry = 9 + pulse;
      ctx.save();
      ctx.globalAlpha = 0.9;
      for (let dy = -Math.floor(ry) - 1; dy <= 3; dy += 1) {
        const half = Math.round((rx + 1) * Math.sqrt(Math.max(0, 1 - (dy / (ry + 1)) ** 2)));
        rect(ctx, OUTLINE, cx - half, cy + dy, half * 2, 1);
      }
      for (let dy = -Math.floor(ry); dy <= 2; dy += 1) {
        const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy / ry) ** 2)));
        rect(ctx, dy < -ry * 0.5 ? c.light : dy > 0 ? c.dark : c.fill, cx - half, cy + dy, half * 2, 1);
      }
      ctx.restore();
      // Borda de baixo ondulada.
      for (let x = -rx + 1; x < rx; x += 3) rect(ctx, c.light, cx + x, cy + 3, 2, 1);
      // Núcleo brilhante (pulsa forte quando cura).
      glowDot(ctx, pulse > 0.3 ? "#ffffff" : "#eaffb0", cx, cy - 2, 2 + pulse * 2);
      if (pose.view === "back") return;
      const shift = pose.view === "side" ? 4 : 0;
      rect(ctx, "#0f3a24", cx - 4 + shift, cy - 1, 2, 2);
      rect(ctx, "#0f3a24", cx + 2 + shift, cy - 1, 2, 2);
    },
  },

  // Espreitador: assassino de sombra com lâminas nos braços; some e reaparece.
  stalker: {
    colors: { fill: "#2b2140", dark: "#171126", light: "#4a3a6a" },
    remains: "#171126",
    draw(ctx, pose) {
      const c = this.colors;
      const slash = pose.attack !== null ? pose.attack : null;
      const crouch = pose.kind === "roar" && slash !== null ? Math.sin(slash * Math.PI) * 3 : 0;
      const side = pose.view === "side";
      const lean = side && pose.step !== 0 ? 2 : 0;
      const cx = 32; const cy = 28 + pose.bob + crouch;
      shadow(ctx, 32, 47, 9);
      // Pernas finas (dobradas para trás).
      const stride = pose.step * 3;
      line(ctx, OUTLINE, cx - 2, cy + 6, cx - 4 - stride, cy + 12, 3);
      line(ctx, OUTLINE, cx - 4 - stride, cy + 12, cx - 2 - stride, 46, 3);
      line(ctx, OUTLINE, cx + 2, cy + 6, cx + 3 + stride, cy + 12, 3);
      line(ctx, OUTLINE, cx + 3 + stride, cy + 12, cx + 1 + stride, 46, 3);
      line(ctx, c.light, cx - 2, cy + 6, cx - 4 - stride, cy + 12);
      line(ctx, c.light, cx + 2, cy + 6, cx + 3 + stride, cy + 12);
      // Braço de trás.
      const blade = "#c9d6e8";
      if (side) line(ctx, c.dark, cx - 1, cy - 2, cx - 6, cy + 6, 2);
      blob(ctx, cx + lean, cy, 6, 8, c);
      // Cabeça.
      const hx = cx + lean + (side ? 3 : 0); const hy = cy - 10;
      blob(ctx, hx, hy, 4, 4, c);
      rect(ctx, c.dark, hx - 1, hy - 6, 2, 3);
      if (pose.view !== "back") {
        const eye = "#6ff2ff";
        if (side) rect(ctx, eye, hx + 1, hy - 1, 3, 1);
        else { rect(ctx, eye, hx - 3, hy - 1, 2, 1); rect(ctx, eye, hx + 1, hy - 1, 2, 1); }
      }
      // Braços com lâminas: no ataque a lâmina desce cortando.
      // No ataque as lâminas sobem e descem cortando.
      const swing = slash !== null && pose.kind === "melee" ? Math.sin(slash * Math.PI) : 0;
      const arms = side ? [1] : [-1, 1];
      for (const arm of arms) {
        const sx = cx + lean + arm * 5; const sy = cy - 4;
        // Braço pendurado para fora; a lâmina continua o braço e curva para baixo.
        const angle = side ? 1.1 - swing * 2.2 : (arm < 0 ? Math.PI - 1.0 : 1.0) - swing * 1.4 * arm;
        const ex = sx + Math.cos(angle) * 6; const ey = sy + Math.sin(angle) * 6;
        line(ctx, OUTLINE, sx, sy, ex, ey, 3);
        line(ctx, c.light, sx, sy, ex, ey, 1);
        const bend = side ? 0.5 : 0.35 * arm;
        const bx = ex + Math.cos(angle + bend) * 10; const by = ey + Math.sin(angle + bend) * 10;
        line(ctx, OUTLINE, ex, ey, bx, by, 3);
        line(ctx, blade, ex, ey, bx, by, 1);
        rect(ctx, "#ffffff", bx, by, 1, 1);
      }
    },
  },

  // Gosma: bolha ácida que pula; ao morrer, se divide em duas menores.
  slime: {
    colors: { fill: "#a7d93f", dark: "#6b9a22", light: "#e2ff8a" },
    remains: "#6b9a22",
    draw(ctx, pose) {
      const c = this.colors;
      // Pulo: amassa, estica, no ar, cai.
      const hop = pose.step !== 0 ? [[1.18, 0.72, 0], [0.88, 1.15, 3], [0.95, 1.05, 7], [1.12, 0.82, 2]][pose.frame % 4] : [1.04, 0.96, 0];
      const wobble = pose.step === 0 ? 1 + pose.bob * 0.05 : 1;
      const lunge = pose.attack !== null ? Math.sin(pose.attack * Math.PI) : 0;
      const rx = 11 * hop[0] * wobble * (1 + lunge * 0.2); const ry = 10 * hop[1] / wobble * (1 - lunge * 0.15);
      const cx = 32 + (pose.view === "side" ? lunge * 4 : 0); const cy = 45 - ry - hop[2];
      shadow(ctx, 32, 46, rx * 0.9, 0.3);
      blob(ctx, cx, cy, rx, ry, c);
      // Bolhas dentro.
      rect(ctx, "#f4ffc8", cx - rx * 0.4, cy + 1, 2, 2);
      rect(ctx, "#f4ffc8", cx + rx * 0.3, cy + ry * 0.3, 1, 1);
      rect(ctx, c.light, cx - rx * 0.55, cy - ry * 0.55, 3, 1);
      if (pose.view === "back") return;
      const shift = pose.view === "side" ? rx * 0.35 : 0;
      const eyeY = cy - ry * 0.2;
      for (const ex of pose.view === "side" ? [cx + shift] : [cx - 4, cx + 3]) {
        rect(ctx, OUTLINE, ex - 1, eyeY - 1, 3, 3);
        rect(ctx, "#ffffff", ex - 1, eyeY - 1, 1, 1);
      }
      if (lunge > 0.3) rect(ctx, "#3d5a12", cx - 2 + shift, eyeY + 4, 5, 2);
    },
  },
};

// Animações de cada tipo (nomes iguais aos das folhas desenhadas à mão).
const ANIMATIONS = {
  mite: {
    idle: { durations: [80, 80, 80, 80] },
    run: { durations: [60, 60, 60, 60] },
    melee: { durations: [80, 60, 60, 80, 100], events: { 2: ["hit_start"], 3: ["hit_end"] } },
  },
  sentinel: {
    idle: { durations: [180, 180, 180, 180] },
    run: { durations: [110, 110, 110, 110] },
    spit: { durations: [120, 150, 150, 150, 150, 120], events: { 1: ["aim"] } },
  },
  mortar: {
    idle: { durations: [200, 200, 200, 200] },
    run: { durations: [140, 140, 140, 140] },
    spit: { durations: [140, 140, 120, 80, 140, 180], events: { 3: ["lob"] } },
  },
  symbiote: {
    idle: { durations: [150, 150, 150, 150, 150, 150] },
    run: { durations: [120, 120, 120, 120, 120, 120] },
    melee: { durations: [100, 100, 80, 120], events: { 2: ["hit_start"] } },
    roar: { durations: [120, 120, 120, 160, 160, 160], events: { 3: ["mend"] } },
  },
  stalker: {
    idle: { durations: [160, 160, 160, 160] },
    run: { durations: [80, 80, 80, 80] },
    melee: { durations: [90, 70, 50, 60, 90, 120], events: { 2: ["hit_start"], 4: ["hit_end"] } },
    roar: { durations: [110, 110, 110, 110], events: { 1: ["phase"] } },
  },
  slime: {
    idle: { durations: [160, 160, 160, 160] },
    run: { durations: [110, 120, 130, 110] },
    melee: { durations: [100, 80, 60, 90, 120], events: { 2: ["hit_start"], 3: ["hit_end"] } },
  },
};

export const CREATURE_TYPES = Object.freeze(Object.keys(DESIGNS));

const LOOPING = new Set(["idle", "run"]);
const PRIORITY = Object.freeze({ idle: 0, run: 1, melee: 3, spit: 3, roar: 3, hurt: 4, death: 5 });

function viewFor(direction) {
  const [x, y] = DIR_VECTOR[direction];
  return { view: y > 0.5 ? "front" : y < -0.5 ? "back" : "side", fx: Math.abs(x), flip: x < -0.1 };
}

// Uma pose a partir da animação e do quadro.
function poseFor(name, frame, count) {
  const t = count > 1 ? frame / (count - 1) : 0;
  const pose = { bob: 0, step: 0, attack: null, kind: name, frame };
  if (name === "idle") pose.bob = Math.round(Math.sin((frame / count) * Math.PI * 2));
  else if (name === "run") { pose.step = frame % 2 === 0 ? 1 : -1; pose.bob = frame % 2 === 0 ? -1 : 0; }
  else if (name === "melee" || name === "spit" || name === "roar") pose.attack = t;
  return pose;
}

function drawFrame(ctx, type, name, frame, count, direction) {
  const design = DESIGNS[type];
  const { view, fx, flip } = viewFor(direction);
  ctx.save();
  if (flip) { ctx.translate(CELL, 0); ctx.scale(-1, 1); }
  if (name === "hurt") {
    // Recua e pisca branco.
    ctx.translate(-1 - (frame === 1 ? 1 : 0), 0);
    design.draw(ctx, { ...poseFor("idle", 0, 4), view, fx, kind: "hurt" });
    if (frame < 2) {
      ctx.globalCompositeOperation = "source-atop";
      ctx.fillStyle = `rgba(255, 255, 255, ${frame === 0 ? 0.75 : 0.4})`;
      ctx.fillRect(0, 0, CELL, CELL);
    }
  } else if (name === "death") {
    if (frame < 4) {
      // Desaba: achata e escurece.
      const squash = 1 - frame * 0.2;
      ctx.translate(0, 46 * (1 - squash));
      ctx.scale(1, squash);
      ctx.globalAlpha = 1 - frame * 0.12;
      design.draw(ctx, { ...poseFor("idle", 0, 4), view, fx, kind: "death" });
      ctx.globalCompositeOperation = "source-atop";
      ctx.fillStyle = `rgba(20, 10, 30, ${frame * 0.15})`;
      ctx.fillRect(0, 0, CELL, CELL);
    } else {
      // Restos no chão.
      const spread = frame - 3;
      ellipse(ctx, 32, 45, 6 + spread * 2, 2 + spread * 0.5, design.remains);
      for (let i = 0; i < 4; i += 1) rect(ctx, design.remains, 32 + Math.cos(i * 1.7) * (8 + spread * 3), 44 + Math.sin(i * 2.3) * 3, 2, 1);
    }
  } else {
    design.draw(ctx, { ...poseFor(name, frame, count), view, fx });
  }
  ctx.restore();
}

// Monta a folha (canvas) e o atlas de um tipo novo.
export function buildCreatureAssets(type) {
  if (!DESIGNS[type] || typeof document === "undefined") return null;
  const animations = {
    ...ANIMATIONS[type],
    hurt: { durations: [60, 60, 80] },
    death: { durations: [80, 90, 100, 110, 120, 140, 900], hold: true },
  };
  const total = Object.values(animations).reduce((sum, animation) => sum + animation.durations.length, 0);
  const canvas = document.createElement("canvas");
  canvas.width = total * CELL;
  canvas.height = DIRECTIONS.length * CELL;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  const atlas = { version: 2, image: `${type}-procedural`, cell: { w: CELL, h: CELL }, pivot: { ...PIVOT }, directions: [...DIRECTIONS], animations: {} };
  let column = 0;
  for (const [name, animation] of Object.entries(animations)) {
    const count = animation.durations.length;
    const frames = {};
    DIRECTIONS.forEach((direction, row) => {
      frames[direction] = [];
      for (let frame = 0; frame < count; frame += 1) {
        const x = (column + frame) * CELL; const y = row * CELL;
        ctx.save();
        ctx.translate(x, y);
        ctx.beginPath(); ctx.rect(0, 0, CELL, CELL); ctx.clip();
        drawFrame(ctx, type, name, frame, count, direction);
        ctx.restore();
        frames[direction].push({ x, y, w: CELL, h: CELL });
      }
    });
    atlas.animations[name] = {
      loop: LOOPING.has(name), hold: animation.hold === true, priority: PRIORITY[name] ?? 2,
      durations: [...animation.durations], events: animation.events ?? {}, frames,
    };
    column += count;
  }
  return Object.freeze({ atlas, image: canvas });
}
