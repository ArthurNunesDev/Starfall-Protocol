const THEME_LAYOUTS = Object.freeze({
  station: { large: ["command", "hangar", "lab"], medium: ["container", "tower", "tank"], small: ["crate", "barrier", "light"] },
  lunar: { large: ["habitat", "mine", "dish"], medium: ["rover", "lander", "debris"], small: ["rock", "beacon", "crate"] },
  forest: { large: ["ancient-tree", "research-dome", "root-hollow"], medium: ["mushroom", "crystal", "plant"], small: ["sprout", "stone", "glow"] },
  magma: { large: ["smelter", "cooling-tower", "forge"], medium: ["pipeworks", "crane", "tank"], small: ["vent", "slag", "warning-light"] },
  cryo: { large: ["cryo-wing", "research-hub", "reactor"], medium: ["capsule", "ice-spire", "condenser"], small: ["ice-rock", "canister", "lamp"] },
  wreck: { large: ["ship-hull", "station-ring", "cargo-bay"], medium: ["engine", "solar-array", "shuttle"], small: ["debris", "panel", "beacon"] },
});

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function hashTheme(theme, width, height) {
  let hash = 2166136261;
  for (const char of `${theme}:${width}:${height}`) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function distanceSquared(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return dx * dx + dy * dy;
}

export function createMapStructures(world, theme) {
  const layout = THEME_LAYOUTS[theme] ?? THEME_LAYOUTS.station;
  const random = seededRandom(hashTheme(theme, world.width, world.height));
  const structures = [];
  const center = { x: world.width / 2, y: world.height / 2 };
  const margin = 150;
  const anchors = [
    { x: world.width * 0.22, y: world.height * 0.24 },
    { x: world.width * 0.77, y: world.height * 0.27 },
    { x: world.width * 0.27, y: world.height * 0.76 },
    { x: world.width * 0.76, y: world.height * 0.74 },
  ];

  const add = (size, cluster = -1) => {
    let point = null;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const anchor = cluster >= 0 ? anchors[cluster] : null;
      const spread = size === "large" ? 175 : size === "medium" ? 115 : 80;
      const x = anchor ? anchor.x + (random() - 0.5) * spread * 2 : margin + random() * (world.width - margin * 2);
      const y = anchor ? anchor.y + (random() - 0.5) * spread * 2 : margin + random() * (world.height - margin * 2);
      const candidate = { x: clamp(x, margin, world.width - margin), y: clamp(y, margin, world.height - margin) };
      const safeRadius = size === "large" ? 330 : 280;
      if (distanceSquared(candidate, center) < safeRadius * safeRadius) continue;
      if (structures.some((item) => distanceSquared(item, candidate) < (item.radius + (size === "large" ? 115 : 72)) ** 2)) continue;
      point = candidate;
      break;
    }
    if (!point) return;
    const base = size === "large" ? 1.35 : size === "medium" ? 0.92 : 0.55;
    const pool = layout[size];
    structures.push({
      ...point,
      type: pool[Math.floor(random() * pool.length)],
      size,
      scale: base * (0.82 + random() * 0.38),
      rotation: (random() - 0.5) * (size === "small" ? Math.PI * 2 : 0.9),
      radius: size === "large" ? 100 : size === "medium" ? 62 : 34,
      cluster,
      variant: Math.floor(random() * 3),
    });
  };

  anchors.forEach((_, index) => {
    add("large", index);
    for (let i = 0; i < 3; i += 1) add("medium", index);
    for (let i = 0; i < 4; i += 1) add("small", index);
  });
  for (let i = 0; i < 8; i += 1) add("large");
  for (let i = 0; i < 12; i += 1) add("medium");
  for (let i = 0; i < 22; i += 1) add("small");

  return structures;
}

function roundedRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, Math.min(radius, width / 2, height / 2));
}

function drawIndustrial(ctx, item, accent, theme) {
  const { type, scale: s } = item;
  const metal = theme === "magma" ? "#49302a" : "#263b4d";
  const light = theme === "magma" ? "#ff9a59" : accent;
  ctx.fillStyle = "rgba(0,0,0,.35)";
  roundedRect(ctx, -42*s + 5, -30*s + 7, 84*s, 60*s, 7*s); ctx.fill();
  ctx.fillStyle = metal;
  roundedRect(ctx, -42*s, -30*s, 84*s, 60*s, 7*s); ctx.fill();
  ctx.strokeStyle = "#6f8795"; ctx.lineWidth = 2*s; ctx.stroke();
  ctx.fillStyle = "#172735";
  roundedRect(ctx, -31*s, -20*s, 62*s, 40*s, 4*s); ctx.fill();
  ctx.strokeStyle = light; ctx.lineWidth = 2*s;
  if (type === "tower" || type === "cooling-tower") {
    ctx.beginPath(); ctx.arc(0, -2*s, 23*s, 0, Math.PI*2); ctx.fillStyle = "#344d5b"; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, -2*s, 14*s, 0, Math.PI*2); ctx.stroke();
    ctx.fillStyle = light; ctx.fillRect(-3*s, -34*s, 6*s, 10*s);
  } else if (["tank", "smelter", "forge"].includes(type)) {
    ctx.fillStyle = "#526675"; roundedRect(ctx, -25*s, -23*s, 50*s, 46*s, 8*s); ctx.fill(); ctx.stroke();
    ctx.fillStyle = light; ctx.fillRect(-17*s, -17*s, 34*s, 4*s);
    ctx.fillStyle = "#152432"; ctx.fillRect(-10*s, -7*s, 20*s, 17*s);
  } else if (["container", "cargo-bay", "hangar", "lab", "command", "cryo-wing", "research-hub", "reactor"].includes(type)) {
    for (let i = -2; i <= 2; i += 1) { ctx.beginPath(); ctx.moveTo(i*12*s, -18*s); ctx.lineTo(i*12*s, 18*s); ctx.stroke(); }
    ctx.fillStyle = light; ctx.fillRect(-27*s, -25*s, 12*s, 4*s); ctx.fillRect(15*s, -25*s, 12*s, 4*s);
    ctx.fillStyle = "#0b1722"; ctx.fillRect(-12*s, -8*s, 24*s, 20*s); ctx.strokeRect(-12*s, -8*s, 24*s, 20*s);
  } else if (type === "pipeworks" || type === "condenser") {
    ctx.strokeStyle = "#93a7ae"; ctx.lineWidth = 7*s;
    ctx.beginPath(); ctx.moveTo(-34*s, -18*s); ctx.lineTo(-8*s, -18*s); ctx.lineTo(-8*s, 15*s); ctx.lineTo(34*s, 15*s); ctx.stroke();
    ctx.strokeStyle = light; ctx.lineWidth = 2*s; ctx.stroke();
  } else {
    ctx.fillStyle = "#617482"; ctx.fillRect(-30*s, -14*s, 60*s, 28*s);
    ctx.fillStyle = light; ctx.fillRect(-23*s, -8*s, 9*s, 5*s); ctx.fillRect(14*s, -8*s, 9*s, 5*s);
    ctx.strokeRect(-30*s, -14*s, 60*s, 28*s);
  }
}

function drawLunar(ctx, item, accent) {
  const s = item.scale;
  if (["rock", "debris"].includes(item.type)) {
    ctx.fillStyle = "#41495b"; ctx.strokeStyle = "#818da5"; ctx.lineWidth = 2*s;
    ctx.beginPath(); ctx.moveTo(-28*s, 8*s); ctx.lineTo(-18*s, -18*s); ctx.lineTo(4*s, -25*s); ctx.lineTo(28*s, -8*s); ctx.lineTo(20*s, 20*s); ctx.lineTo(-10*s, 24*s); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#69748b"; ctx.beginPath(); ctx.ellipse(-5*s, -7*s, 9*s, 5*s, -.4, 0, Math.PI*2); ctx.fill(); return;
  }
  ctx.fillStyle = "#30394d"; ctx.strokeStyle = "#8998b5"; ctx.lineWidth = 2*s;
  ctx.beginPath(); ctx.ellipse(0, 8*s, 42*s, 27*s, 0, 0, Math.PI*2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#59647a"; ctx.beginPath(); ctx.arc(0, -5*s, 22*s, Math.PI, 0); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = accent; ctx.beginPath(); ctx.moveTo(-38*s, 17*s); ctx.lineTo(38*s, 17*s); ctx.stroke();
  ctx.fillStyle = "#b3c4e2"; ctx.fillRect(-5*s, -28*s, 10*s, 5*s);
}

function drawForest(ctx, item, accent) {
  const s = item.scale;
  if (item.type === "crystal") {
    ctx.fillStyle = "#276d69"; ctx.strokeStyle = "#78f5cb"; ctx.lineWidth = 2*s;
    for (let i = 0; i < 3; i += 1) { ctx.beginPath(); ctx.moveTo((i-1)*15*s, 22*s); ctx.lineTo((i-1)*12*s, -20*s-(i%2)*13*s); ctx.lineTo((i-1)*4*s, -7*s); ctx.closePath(); ctx.fill(); ctx.stroke(); } return;
  }
  if (item.type === "mushroom" || item.type === "glow") {
    ctx.fillStyle = "#8ce8c0"; ctx.fillRect(-4*s, -5*s, 8*s, 27*s);
    ctx.fillStyle = "#246d5a"; ctx.strokeStyle = accent; ctx.lineWidth = 2*s;
    ctx.beginPath(); ctx.ellipse(0, -7*s, 25*s, 15*s, 0, Math.PI, Math.PI*2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#d3ffe9"; ctx.beginPath(); ctx.arc(-9*s, -10*s, 3*s, 0, Math.PI*2); ctx.arc(8*s, -12*s, 3*s, 0, Math.PI*2); ctx.fill(); return;
  }
  ctx.fillStyle = "#102f2b"; ctx.strokeStyle = "#397c62"; ctx.lineWidth = 3*s;
  ctx.beginPath(); ctx.ellipse(0, 7*s, 39*s, 30*s, 0, 0, Math.PI*2); ctx.fill(); ctx.stroke();
  for (const [x,y,r] of [[-17,-3,17],[7,-13,21],[20,9,16],[-3,16,18]]) {
    ctx.fillStyle = item.variant === 1 ? "#246b54" : "#1d594a";
    ctx.beginPath(); ctx.arc(x*s, y*s, r*s, 0, Math.PI*2); ctx.fill();
  }
  ctx.fillStyle = accent; ctx.globalAlpha *= .55; ctx.beginPath(); ctx.arc(5*s, -7*s, 5*s, 0, Math.PI*2); ctx.fill();
}

function drawCryo(ctx, item, accent) {
  const s = item.scale;
  if (item.type === "ice-spire" || item.type === "ice-rock") {
    ctx.fillStyle = "#477d9b"; ctx.strokeStyle = "#b8efff"; ctx.lineWidth = 2*s;
    ctx.beginPath(); ctx.moveTo(-24*s, 20*s); ctx.lineTo(-12*s, -18*s); ctx.lineTo(-2*s, -35*s); ctx.lineTo(9*s, -9*s); ctx.lineTo(25*s, 20*s); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = accent; ctx.beginPath(); ctx.moveTo(-2*s, -30*s); ctx.lineTo(4*s, 10*s); ctx.stroke(); return;
  }
  ctx.fillStyle = "#27445b"; ctx.strokeStyle = "#79d9fa"; ctx.lineWidth = 2*s;
  roundedRect(ctx, -34*s, -23*s, 68*s, 46*s, 8*s); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#9ceaff"; ctx.globalAlpha *= .55;
  for (let i = -1; i <= 1; i += 1) { ctx.beginPath(); ctx.ellipse(i*19*s, 0, 8*s, 15*s, 0, 0, Math.PI*2); ctx.fill(); }
  ctx.fillStyle = "#b9f2ff"; ctx.fillRect(-28*s, -28*s, 56*s, 4*s);
}

function drawWreck(ctx, item, accent) {
  const s = item.scale;
  if (item.type === "solar-array" || item.type === "panel") {
    ctx.fillStyle = "#23364d"; ctx.strokeStyle = "#9e8ac5"; ctx.lineWidth = 2*s;
    ctx.fillRect(-39*s, -23*s, 78*s, 46*s); ctx.strokeRect(-39*s, -23*s, 78*s, 46*s);
    for (let i = -2; i <= 2; i += 1) { ctx.beginPath(); ctx.moveTo(i*13*s, -23*s); ctx.lineTo(i*13*s, 23*s); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(-39*s, 0); ctx.lineTo(39*s, 0); ctx.stroke();
    ctx.fillStyle = accent; ctx.fillRect(-4*s, -4*s, 8*s, 8*s); return;
  }
  ctx.fillStyle = "#424052"; ctx.strokeStyle = "#b6a2d5"; ctx.lineWidth = 2*s;
  ctx.beginPath(); ctx.moveTo(-43*s, -17*s); ctx.lineTo(22*s, -24*s); ctx.lineTo(42*s, -5*s); ctx.lineTo(28*s, 22*s); ctx.lineTo(-28*s, 17*s); ctx.lineTo(-45*s, 2*s); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#171b2a"; ctx.fillRect(-17*s, -12*s, 29*s, 24*s);
  ctx.strokeStyle = accent; ctx.beginPath(); ctx.moveTo(-30*s, -16*s); ctx.lineTo(-18*s, -32*s); ctx.moveTo(27*s, 12*s); ctx.lineTo(40*s, 28*s); ctx.stroke();
}

function drawSmallProp(ctx, item, accent) {
  const s = item.scale;
  ctx.fillStyle = "#344c5e"; ctx.strokeStyle = accent; ctx.lineWidth = 1.5*s;
  roundedRect(ctx, -17*s, -13*s, 34*s, 26*s, 3*s); ctx.fill(); ctx.stroke();
  ctx.fillStyle = accent; ctx.globalAlpha *= .75;
  ctx.fillRect(-10*s, -6*s, 20*s, 3*s); ctx.fillRect(-10*s, 3*s, 12*s, 3*s);
}

export function renderMapStructures(ctx, structures, camera, viewport, accent, theme) {
  for (const item of structures) {
    if (item.x < camera.x - 150 || item.x > camera.x + viewport.width + 150
      || item.y < camera.y - 150 || item.y > camera.y + viewport.height + 150) continue;
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.rotation);
    ctx.globalAlpha = item.size === "small" ? 0.84 : 0.96;
    if (item.size === "large") {
      ctx.fillStyle = "rgba(0,0,0,.24)";
      ctx.beginPath(); ctx.ellipse(7*item.scale, 13*item.scale, 58*item.scale, 42*item.scale, 0, 0, Math.PI*2); ctx.fill();
    }
    if (theme === "station" || theme === "magma") drawIndustrial(ctx, item, accent, theme);
    else if (theme === "lunar") drawLunar(ctx, item, accent);
    else if (theme === "forest") drawForest(ctx, item, accent);
    else if (theme === "cryo") drawCryo(ctx, item, accent);
    else drawWreck(ctx, item, accent);
    ctx.restore();
  }
}
