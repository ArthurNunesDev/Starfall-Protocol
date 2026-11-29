// Planta dos Ermos Lunares: terreno orgânico (regolito, mares de basalto e
// planaltos), serra rochosa no perímetro, plataforma de pouso no centro e
// quatro locais ligados por trilhas curvas. Determinística pelo tamanho do mapa.
//
//   COLÔNIA (NO) ── trilha ──╮          ╭── trilha ── MINERAÇÃO (NE)
//                       PLATAFORMA DE POUSO
//   FAZENDA SOLAR (SO) ── trilha ──╯    ╰── trilha ── QUEDA DA NAVE (SE)

export const TILE = 64;
const PAD_RADIUS = 3;

function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

// Ruído de valor suave (duas oitavas) para espalhar os tipos de terreno.
function valueNoise(cols, rows, random) {
  const layer = (spacing) => {
    const gw = Math.ceil(cols / spacing) + 2; const gh = Math.ceil(rows / spacing) + 2;
    const grid = Array.from({ length: gw * gh }, () => random());
    return (c, r) => {
      const gx = c / spacing; const gy = r / spacing;
      const x0 = Math.floor(gx); const y0 = Math.floor(gy);
      const tx = gx - x0; const ty = gy - y0;
      const sx = tx * tx * (3 - 2 * tx); const sy = ty * ty * (3 - 2 * ty);
      // Índices presos à grade: fora do mapa, repete a borda em vez de ler lixo.
      const v = (x, y) => grid[Math.max(0, Math.min(gh - 1, y)) * gw + Math.max(0, Math.min(gw - 1, x))];
      const top = v(x0, y0) * (1 - sx) + v(x0 + 1, y0) * sx;
      const bottom = v(x0, y0 + 1) * (1 - sx) + v(x0 + 1, y0 + 1) * sx;
      return top * (1 - sy) + bottom * sy;
    };
  };
  const coarse = layer(7); const fine = layer(3);
  return (c, r) => coarse(c, r) * 0.72 + fine(c, r) * 0.28;
}

export const PROP_LIGHTS = Object.freeze({
  "habitat-dome": [
    { dx: -52, dy: -34, radius: 110, color: "159,228,255", intensity: 0.3, mode: "steady" },
    { dx: 52, dy: -34, radius: 110, color: "159,228,255", intensity: 0.3, mode: "steady" },
    { dx: 0, dy: -26, radius: 60, color: "255,179,71", intensity: 0.4, mode: "pulse" },
  ],
  "habitat-module": [{ dx: 0, dy: -44, radius: 130, color: "159,228,255", intensity: 0.3, mode: "steady" }],
  lander: [
    { dx: 0, dy: -70, radius: 100, color: "230,240,255", intensity: 0.14, mode: "steady" },
    { dx: 14, dy: -170, radius: 34, color: "255,90,90", intensity: 0.7, mode: "blink" },
  ],
  "drill-rig": [
    { dx: 0, dy: -200, radius: 210, color: "255,200,120", intensity: 0.34, mode: "flicker" },
    { dx: 0, dy: -12, radius: 80, color: "90,209,255", intensity: 0.45, mode: "pulse" },
  ],
  hauler: [{ dx: 92, dy: -52, radius: 90, color: "240,245,255", intensity: 0.28, mode: "steady" }],
  "hauler-v": [{ dx: 0, dy: 6, radius: 90, color: "240,245,255", intensity: 0.28, mode: "steady" }],
  "ore-crystal": [{ dx: 0, dy: -30, radius: 96, color: "90,209,255", intensity: 0.46, mode: "pulse" }],
  "ore-pile": [{ dx: 0, dy: -20, radius: 70, color: "90,209,255", intensity: 0.16, mode: "pulse" }],
  beacon: [{ dx: 0, dy: -58, radius: 80, color: "255,179,71", intensity: 0.55, mode: "blink" }],
  battery: [{ dx: 0, dy: -24, radius: 50, color: "125,255,154", intensity: 0.32, mode: "pulse" }],
  "big-dish": [{ dx: 0, dy: -136, radius: 36, color: "255,90,90", intensity: 0.7, mode: "blink" }],
  "lunar-antenna": [{ dx: 0, dy: -124, radius: 36, color: "255,90,90", intensity: 0.7, mode: "blink", phase: 0.4 }],
  "ship-hull": [
    { dx: 128, dy: -80, radius: 90, color: "255,150,60", intensity: 0.5, mode: "flicker" },
    { dx: 132, dy: -130, radius: 60, color: "255,190,90", intensity: 0.45, mode: "flicker", phase: 0.6 },
  ],
  "engine-wreck": [{ dx: 30, dy: -46, radius: 70, color: "255,120,50", intensity: 0.4, mode: "pulse" }],
  rover: [{ dx: 50, dy: -36, radius: 60, color: "240,245,255", intensity: 0.2, mode: "steady" }],
});

// Área de colisão a partir da base do sprite (unidades do mundo).
// Painéis solares e antenas ficam elevados: só o pé bloqueia.
export const PROP_COLLIDERS = Object.freeze({
  "habitat-dome": { w: 178, h: 118, bottom: 0 },
  "habitat-module": { w: 206, h: 94, bottom: 0 },
  "tube-h": { w: 96, h: 32, bottom: 0 },
  "tube-v": { w: 34, h: 94, bottom: 0 },
  lander: { w: 108, h: 70, bottom: 0 },
  "solar-array": { w: 30, h: 16, bottom: 0 },
  "big-dish": { w: 40, h: 38, bottom: 0 },
  "drill-rig": { w: 112, h: 40, bottom: 0 },
  conveyor: { w: 150, h: 16, bottom: 0 },
  "ore-pile": { w: 84, h: 34, bottom: 0 },
  "ore-crystal": { w: 34, h: 20, bottom: 0 },
  hauler: { w: 178, h: 94, bottom: 0 },
  "hauler-v": { w: 94, h: 178, bottom: 0 },
  rover: { w: 106, h: 68, bottom: 0 },
  "ship-hull": { w: 270, h: 124, bottom: -8 },
  "ship-wing": { w: 176, h: 58, bottom: 0 },
  "engine-wreck": { w: 108, h: 68, bottom: 0 },
  "boulder-l": { w: 92, h: 56, bottom: 0 },
  "boulder-m": { w: 58, h: 38, bottom: 0 },
  "rock-cluster": { w: 78, h: 30, bottom: 0 },
  battery: { w: 66, h: 42, bottom: 0 },
  beacon: { w: 10, h: 8, bottom: 0 },
  "supply-crate": { w: 40, h: 28, bottom: 0 },
  "lunar-antenna": { w: 24, h: 14, bottom: 0 },
});

// Locais: posições em blocos a partir do centro do local.
const SITES = Object.freeze({
  colony: {
    floor: "tile-regolith-dust", radius: 5.2,
    props: [
      ["habitat-dome", -2.3, 0.7], ["habitat-dome", 2.5, -0.3], ["tube-h", 0.1, 0.2], ["habitat-module", 0.3, 3.1],
      ["solar-array", -0.4, -2.4], ["battery", -4.3, 2.7], ["lunar-antenna", 4.5, 2.5],
      ["supply-crate", -1.9, 3.6], ["supply-crate", -1.4, 3.9], ["beacon", -4.7, -1.4], ["beacon", 4.9, -1.9], ["rover", 3.4, 4.6],
    ],
    decals: [["decal-footprints", -0.6, 1.7, 0], ["decal-tracks", 2.6, 5.2, 0], ["decal-footprints", 3.6, 1.2, 90]],
  },
  mining: {
    floor: "tile-trail-a", radius: 5.4,
    props: [
      ["drill-rig", -1.6, 0.6], ["conveyor", 1.2, 0.4], ["ore-pile", 3.3, 0.8], ["ore-pile", 3.8, 2.2],
      ["hauler", 1.1, 2.9], ["ore-crystal", -3.5, 2.0], ["ore-crystal", -4.0, 2.6], ["ore-crystal", 4.3, -1.6],
      ["supply-crate", -3.3, -1.2], ["beacon", -4.3, -1.0], ["beacon", 4.7, 3.0], ["battery", 2.6, -1.8],
    ],
    decals: [["decal-ore", 2.3, 1.2, 0], ["decal-ore", -2.6, 2.4, 0], ["decal-tracks", 0.4, 4.0, 0], ["decal-tracks-b", -0.6, -2.6, 0]],
  },
  solar: {
    floor: "tile-regolith-dust", radius: 5.0,
    props: [
      ["big-dish", 2.9, 0.5], ["solar-array", -3.4, -1.5], ["solar-array", -1.1, -1.5], ["solar-array", -3.4, 0.5],
      ["solar-array", -1.1, 0.5], ["solar-array", -3.4, 2.5], ["solar-array", -1.1, 2.5],
      ["battery", 0.8, -1.7], ["battery", 0.8, 3.0], ["lunar-antenna", 4.5, 2.7], ["rover", 2.9, 3.4], ["beacon", -4.6, 3.6],
    ],
    decals: [["decal-tracks", 2.0, 4.3, 0], ["decal-footprints", 0.4, 1.0, 90]],
  },
  crash: {
    floor: "tile-mare-a", radius: 4.6,
    props: [
      ["ship-hull", 0.2, 1.0], ["ship-wing", -3.5, 2.6], ["engine-wreck", 3.8, 2.8],
      ["debris-white-a", -2.1, -1.6], ["debris-white-b", 2.5, -1.9], ["debris-white-a", -4.1, 0.4], ["debris-white-b", 1.2, 3.7],
      ["boulder-m", 4.4, -0.7], ["rock-s", -0.8, -2.4], ["beacon", -4.5, -1.7],
    ],
    decals: [["decal-crater-xl", 0.2, 0.4, 0], ["decal-crater-m", 3.2, -1.0, 0], ["decal-crater-s", -3.2, -0.6, 0]],
  },
});

const OUTPOSTS = Object.freeze([
  { props: [["rover", 0, 0.3], ["supply-crate", 1.4, 0.6], ["supply-crate", 1.7, 1.0], ["beacon", -1.3, -0.4]], decals: [["decal-tracks", -1.2, 0.8, 0], ["decal-footprints", 1.0, 1.6, 0]] },
  { props: [["solar-array", -0.6, 0], ["battery", 1.2, 0.4], ["beacon", 1.6, -0.8], ["lunar-antenna", -1.6, 0.9]], decals: [["decal-footprints", 0, 1.4, 0]] },
  { props: [["ore-crystal", 0, 0.2], ["ore-crystal", 0.7, 0.6], ["ore-crystal", -0.6, 0.7], ["boulder-m", 1.6, -0.2], ["rock-cluster", -1.6, -0.4]], decals: [["decal-ore", 0, 1.0, 0]] },
  { props: [["engine-wreck", 0.2, 0.6], ["debris-white-a", -1.4, 0.2], ["debris-white-b", 1.5, 1.2], ["rock-s", -0.4, -0.9]], decals: [["decal-crater-l", 0, 0.2, 0]] },
]);

const layoutCache = new Map();

export function getLunarLayout(world) {
  const key = `${world.width}x${world.height}`;
  if (!layoutCache.has(key)) layoutCache.set(key, buildLunarLayout(world));
  return layoutCache.get(key);
}

export function buildLunarLayout(world) {
  const random = seeded(Math.imul(world.width, 2654435761) ^ Math.imul(world.height, 40503) ^ 0x10a7);
  const cols = Math.ceil(world.width / TILE);
  const rows = Math.ceil(world.height / TILE);
  const fullCols = Math.floor(world.width / TILE);
  const fullRows = Math.floor(world.height / TILE);
  const cx = Math.floor(fullCols / 2);
  const cy = Math.floor(fullRows / 2);
  const tiles = new Array(cols * rows);
  const kinds = new Array(cols * rows).fill("ground");
  const setTile = (col, row, name, kind) => {
    if (col < 0 || row < 0 || col >= cols || row >= rows) return;
    tiles[row * cols + col] = name;
    kinds[row * cols + col] = kind;
  };
  const kindAt = (col, row) => kinds[row * cols + col] ?? "edge";
  const pick = (list) => list[Math.floor(random() * list.length)];

  // Terreno base: regolito. Mares, planaltos e a serra entram depois como
  // camadas desenhadas pixel a pixel (bordas orgânicas, sem degraus de bloco).
  const noise = valueNoise(cols, rows, random);
  const edgeNoise = valueNoise(cols, rows, random);
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const inset = Math.min(col, row, fullCols - 1 - col, fullRows - 1 - row);
      const name = pick(["tile-regolith-a", "tile-regolith-b", "tile-regolith-c"]);
      setTile(col, row, name, inset < 2 || col >= fullCols || row >= fullRows ? "edge" : "ground");
    }
  }
  const noiseAt = (x, y) => noise(x / TILE - 0.5, y / TILE - 0.5);
  const ridgeDepth = (x, y) => TILE * (0.9 + edgeNoise(x / TILE, y / TILE) * 1.4);
  const insetOf = (x, y) => Math.min(x, y, fullCols * TILE - x, fullRows * TILE - y);

  const props = [];
  const decals = [];
  const blocked = [];
  const addProp = (name, x, y) => props.push({ name, x: Math.round(x), y: Math.round(y) });
  const addDecal = (name, x, y, rotation = 0) => decals.push({ name, x: Math.round(x), y: Math.round(y), rotation });
  const center = { x: (cx + 0.5) * TILE, y: (cy + 0.5) * TILE };

  // Locais nos quatro quadrantes, levemente deslocados para não parecer grade.
  const jitter = () => (random() - 0.5) * 0.06;
  const sites = [
    { key: "colony", x: world.width * (0.25 + jitter()), y: world.height * (0.27 + jitter()) },
    { key: "mining", x: world.width * (0.75 + jitter()), y: world.height * (0.26 + jitter()) },
    { key: "solar", x: world.width * (0.25 + jitter()), y: world.height * (0.74 + jitter()) },
    { key: "crash", x: world.width * (0.75 + jitter()), y: world.height * (0.74 + jitter()) },
  ];

  // Trilhas curvas da plataforma até cada local (regolito compactado).
  const trailPoints = [];
  const paint = (x, y, radius, name, kind, allowed) => {
    const c0 = Math.floor((x - radius) / TILE); const c1 = Math.floor((x + radius) / TILE);
    const r0 = Math.floor((y - radius) / TILE); const r1 = Math.floor((y + radius) / TILE);
    for (let row = r0; row <= r1; row += 1) {
      for (let col = c0; col <= c1; col += 1) {
        if (Math.hypot((col + 0.5) * TILE - x, (row + 0.5) * TILE - y) > radius) continue;
        if (!allowed.includes(kindAt(col, row))) continue;
        // Só marca o tipo do bloco (usado para posicionar objetos); o desenho
        // da trilha e do chão dos locais vem das camadas pixel a pixel.
        kinds[row * cols + col] = kind;
      }
    }
  };
  for (const site of sites) {
    const dx = site.x - center.x; const dy = site.y - center.y;
    const length = Math.hypot(dx, dy);
    const bend = (random() - 0.5) * 0.5 * length;
    const control = { x: center.x + dx / 2 - (dy / length) * bend, y: center.y + dy / 2 + (dx / length) * bend };
    for (let t = 0; t <= 1; t += 0.01) {
      const x = (1 - t) ** 2 * center.x + 2 * (1 - t) * t * control.x + t * t * site.x;
      const y = (1 - t) ** 2 * center.y + 2 * (1 - t) * t * control.y + t * t * site.y;
      paint(x, y, TILE * 0.95, null, "trail", ["ground"]);
      trailPoints.push({ x, y });
      if (Math.round(t * 100) % 14 === 7 && Math.hypot(x - center.x, y - center.y) > (PAD_RADIUS + 2.5) * TILE) {
        const tx = 2 * (1 - t) * (control.x - center.x) + 2 * t * (site.x - control.x);
        const ty = 2 * (1 - t) * (control.y - center.y) + 2 * t * (site.y - control.y);
        addDecal(random() < 0.5 ? "decal-tracks" : "decal-tracks-b", x, y, Math.abs(tx) > Math.abs(ty) ? 0 : 90);
      }
    }
  }

  // Chão próprio de cada local e seus objetos.
  for (const site of sites) {
    const template = SITES[site.key];
    paint(site.x, site.y, template.radius * TILE, null, "site", ["ground", "trail"]);
    for (const [name, tx, ty] of template.props) addProp(name, site.x + tx * TILE, site.y + ty * TILE);
    for (const [name, tx, ty, rotation] of template.decals) addDecal(name, site.x + tx * TILE, site.y + ty * TILE, rotation);
    blocked.push({ x: site.x, y: site.y, radius: (template.radius + 0.6) * TILE });
  }

  // Plataforma de pouso no centro (área livre de nascimento) e o módulo lunar ao lado.
  for (let row = cy - PAD_RADIUS; row <= cy + PAD_RADIUS; row += 1) {
    for (let col = cx - PAD_RADIUS; col <= cx + PAD_RADIUS; col += 1) {
      const ring = Math.max(Math.abs(row - cy), Math.abs(col - cx)) === PAD_RADIUS;
      const corner = Math.abs(row - cy) === PAD_RADIUS && Math.abs(col - cx) === PAD_RADIUS;
      setTile(col, row, corner ? "tile-pad-light" : ring ? "tile-pad-stripe" : "tile-pad", "pad");
    }
  }
  addProp("lander", center.x + (PAD_RADIUS + 2.6) * TILE, center.y - 1.2 * TILE);
  addProp("supply-crate", center.x - (PAD_RADIUS + 1.4) * TILE, center.y + 1.6 * TILE);
  addProp("beacon", center.x - (PAD_RADIUS + 1.2) * TILE, center.y - (PAD_RADIUS + 0.8) * TILE);
  addProp("beacon", center.x + (PAD_RADIUS + 1.2) * TILE, center.y + (PAD_RADIUS + 1.2) * TILE);
  blocked.push({ x: center.x, y: center.y, radius: (PAD_RADIUS + 3) * TILE });

  const nearBlocked = (x, y, margin = 0) => blocked.some((zone) => Math.hypot(x - zone.x, y - zone.y) < zone.radius + margin);
  const groundAt = (x, y) => kindAt(Math.floor(x / TILE), Math.floor(y / TILE));
  const inPlay = (x, y, margin = 2.6) => x > TILE * margin && y > TILE * margin && x < world.width - TILE * margin && y < world.height - TILE * margin;

  // Postos avançados nos mapas maiores.
  const area = (world.width * world.height) / (2800 * 2000);
  const outpostCount = Math.max(0, Math.round((area - 0.7) * 4));
  for (let placed = 0, attempts = 0; placed < outpostCount && attempts < 500; attempts += 1) {
    const x = TILE * 4 + random() * (world.width - TILE * 8);
    const y = TILE * 4 + random() * (world.height - TILE * 8);
    if (nearBlocked(x, y, TILE * 2.5) || groundAt(x, y) !== "ground") continue;
    const outpost = OUTPOSTS[placed % OUTPOSTS.length];
    for (const [name, tx, ty] of outpost.props) addProp(name, x + tx * TILE, y + ty * TILE);
    for (const [name, tx, ty, rotation] of outpost.decals) addDecal(name, x + tx * TILE, y + ty * TILE, rotation);
    blocked.push({ x, y, radius: TILE * 2.6 });
    placed += 1;
  }

  // Crateras espalhadas (atravessáveis) e rochas (sólidas).
  const craterCount = Math.round(30 * area);
  const craterPool = ["decal-crater-s", "decal-crater-s", "decal-crater-m", "decal-crater-m", "decal-crater-l", "decal-crater-xl"];
  for (let i = 0, attempts = 0; i < craterCount && attempts < craterCount * 30; attempts += 1) {
    const x = random() * world.width; const y = random() * world.height;
    if (!inPlay(x, y, 2) || nearBlocked(x, y, 40) || !["ground"].includes(groundAt(x, y))) continue;
    const name = craterPool[Math.floor(random() * craterPool.length)];
    addDecal(name, x, y);
    // Pequenas crateras secundárias ao redor das grandes.
    if (name === "decal-crater-xl" || name === "decal-crater-l") {
      for (let k = 0; k < 3; k += 1) addDecal("decal-crater-s", x + (random() - 0.5) * 320, y + (random() - 0.5) * 220);
    }
    i += 1;
  }
  const freeFor = (x, y, spacing) => inPlay(x, y) && !nearBlocked(x, y) && groundAt(x, y) === "ground"
    && !props.some((prop) => Math.hypot(prop.x - x, prop.y - y) < spacing);
  const rockCount = Math.round(34 * area);
  const rockPool = ["boulder-l", "boulder-m", "boulder-m", "rock-cluster", "rock-s", "rock-s"];
  for (let i = 0, attempts = 0; i < rockCount && attempts < rockCount * 30; attempts += 1) {
    const x = random() * world.width; const y = random() * world.height;
    if (!freeFor(x, y, 140)) continue;
    addProp(rockPool[Math.floor(random() * rockPool.length)], x, y);
    if (random() < 0.45 && freeFor(x + 70, y + 30, 50)) addProp("rock-s", x + 70, y + 30);
    i += 1;
  }
  // Rochas ao pé da serra do perímetro.
  for (let i = 0, attempts = 0; i < Math.round(16 * area) && attempts < 400; attempts += 1) {
    const side = Math.floor(random() * 4);
    const t = random();
    const x = side < 2 ? TILE * 3 + t * (world.width - TILE * 6) : side === 2 ? TILE * 2.9 : world.width - TILE * 2.9;
    const y = side >= 2 ? TILE * 3 + t * (world.height - TILE * 6) : side === 0 ? TILE * 3.3 : world.height - TILE * 2.6;
    if (nearBlocked(x, y) || props.some((prop) => Math.hypot(prop.x - x, prop.y - y) < 120)) continue;
    addProp(random() < 0.5 ? "boulder-m" : "rock-cluster", x, y);
    i += 1;
  }
  // Cristais de minério isolados, raros.
  for (let i = 0, attempts = 0; i < Math.round(5 * area) && attempts < 200; attempts += 1) {
    const x = random() * world.width; const y = random() * world.height;
    if (!freeFor(x, y, 160)) continue;
    addProp("ore-crystal", x, y);
    addDecal("decal-ore", x, y + 18);
    i += 1;
  }

  // Marcas de pneu não atravessam a plataforma de pouso.
  const onPad = (decal) => kindAt(Math.floor(decal.x / TILE), Math.floor(decal.y / TILE)) === "pad";
  for (let i = decals.length - 1; i >= 0; i -= 1) if (decals[i].name.startsWith("decal-tracks") && onPad(decals[i])) decals.splice(i, 1);

  props.sort((a, b) => a.y - b.y);
  const lights = [];
  props.forEach((prop, index) => {
    for (const light of PROP_LIGHTS[prop.name] ?? []) {
      lights.push({ ...light, x: prop.x + light.dx, y: prop.y + light.dy, phase: (light.phase ?? 0) + (index * 0.137) % 1 });
    }
  });
  for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    lights.push({ x: center.x + dx * PAD_RADIUS * TILE, y: center.y + dy * PAD_RADIUS * TILE, radius: 60, color: "159,228,255", intensity: 0.45, mode: "pulse", phase: (dx + dy + 2) * 0.2 });
  }
  const colliders = props.filter((prop) => PROP_COLLIDERS[prop.name]).map((prop) => {
    const box = PROP_COLLIDERS[prop.name];
    return { x0: prop.x - box.w / 2, x1: prop.x + box.w / 2, y0: prop.y + box.bottom - box.h, y1: prop.y + box.bottom };
  });

  // Camadas de terreno: o cenário testa cada pixel da arte (2 unidades) e
  // aplica um pontilhado na borda para a transição ficar suave.
  const groundKind = (x, y) => kindAt(Math.floor(x / TILE), Math.floor(y / TILE));
  const offPad = (x, y) => groundKind(x, y) !== "pad";
  // Pontos das trilhas agrupados numa grade para medir distância rápido.
  const buckets = new Map();
  for (const point of trailPoints) {
    const key = `${Math.floor(point.x / 128)},${Math.floor(point.y / 128)}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(point);
  }
  const trailDistance = (x, y) => {
    let best = Infinity;
    const bx = Math.floor(x / 128); const by = Math.floor(y / 128);
    for (let j = by - 1; j <= by + 1; j += 1) for (let i = bx - 1; i <= bx + 1; i += 1) {
      for (const point of buckets.get(`${i},${j}`) ?? []) best = Math.min(best, Math.hypot(point.x - x, point.y - y));
    }
    return best;
  };
  // Ondulação fina das bordas, com grade própria (três vezes mais densa).
  const fineNoise = valueNoise(cols * 3, rows * 3, seeded(cols * 7919 + rows));
  const wobble = (x, y) => (fineNoise((x / TILE) * 3, (y / TILE) * 3) - 0.5) * 0.9;
  const trailNear = (x0, y0, width, height) => {
    for (let j = Math.floor(y0 / 128) - 1; j <= Math.floor((y0 + height) / 128) + 1; j += 1) {
      for (let i = Math.floor(x0 / 128) - 1; i <= Math.floor((x0 + width) / 128) + 1; i += 1) if (buckets.has(`${i},${j}`)) return true;
    }
    return false;
  };
  const ridgeReach = TILE * 2.4;
  const overlays = [
    { tiles: ["tile-mare-a", "tile-mare-b"], step: 2, level: (x, y) => (offPad(x, y) ? 0.36 - noiseAt(x, y) : -1) },
    { tiles: ["tile-highland-a", "tile-highland-b"], step: 2, level: (x, y) => (offPad(x, y) ? noiseAt(x, y) - 0.66 : -1) },
    {
      tiles: ["tile-trail-a", "tile-trail-b"], step: 2,
      skip: (x0, y0, width, height) => !trailNear(x0, y0, width, height),
      level: (x, y) => (offPad(x, y) ? (TILE * 0.85 - trailDistance(x, y)) / TILE + wobble(x, y) * 0.25 : -1),
    },
    ...sites.map((site) => {
      const template = SITES[site.key];
      const reach = (template.radius + 1) * TILE;
      return {
        tiles: [template.floor], step: 2,
        bounds: { x0: site.x - reach, y0: site.y - reach, x1: site.x + reach, y1: site.y + reach },
        level: (x, y) => (offPad(x, y) ? (template.radius * TILE - Math.hypot(x - site.x, y - site.y)) / TILE + wobble(x, y) : -1),
      };
    }),
    {
      tiles: ["tile-ridge-a", "tile-ridge-b"],
      skip: (x0, y0, width, height) => x0 > ridgeReach && y0 > ridgeReach && x0 + width < fullCols * TILE - ridgeReach && y0 + height < fullRows * TILE - ridgeReach,
      level: (x, y) => (ridgeDepth(x, y) - insetOf(x, y)) / TILE,
    },
  ];

  return { cols, rows, tiles, props, decals, lights, searchlights: [], colliders, overlays };
}
