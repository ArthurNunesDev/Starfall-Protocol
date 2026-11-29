// Planta do Setor de Contenção. Tudo é derivado do tamanho do mapa por uma
// semente fixa, então anfitrião e convidado montam exatamente o mesmo cenário.
//
//  ┌──────────── faixa de perigo + passarela de grade no perímetro ────────────┐
//  │  LABORATÓRIOS (NO)        avenida norte-sul        HANGAR E GARAGEM (NE)  │
//  │ ═══════════ avenida leste-oeste ═══ PRAÇA + HELIPONTO ═══════════════════ │
//  │  COMANDO (SO)                                      QUARENTENA (SE)        │
//  └───────────────────────────────────────────────────────────────────────────┘

export const TILE = 64;
const PAD_COLS = 12;
const PAD_ROWS = 8;
const PLAZA_RADIUS = 4;

function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

// Luzes de cada tipo de objeto, relativas ao ponto de apoio (base) do sprite.
// mode: steady (fixa), pulse (respira), blink (pisca), flicker (falha).
export const PROP_LIGHTS = Object.freeze({
  floodlight: [{ dx: 0, dy: -66, radius: 190, color: "255,236,196", intensity: 0.34, mode: "flicker" }],
  "research-lab": [
    { dx: -70, dy: -30, radius: 120, color: "105,229,245", intensity: 0.32, mode: "steady" },
    { dx: 70, dy: -30, radius: 110, color: "105,229,245", intensity: 0.3, mode: "steady" },
    { dx: 0, dy: -46, radius: 70, color: "105,229,245", intensity: 0.45, mode: "pulse" },
  ],
  "quarantine-block": [
    { dx: -88, dy: -160, radius: 70, color: "255,70,70", intensity: 0.55, mode: "blink" },
    { dx: 88, dy: -160, radius: 70, color: "255,70,70", intensity: 0.55, mode: "blink", phase: 0.5 },
    { dx: 0, dy: -24, radius: 120, color: "125,255,106", intensity: 0.3, mode: "pulse" },
  ],
  hangar: [{ dx: 0, dy: -20, radius: 170, color: "255,190,120", intensity: 0.32, mode: "steady" }],
  "command-bunker": [
    { dx: -70, dy: -34, radius: 80, color: "255,154,60", intensity: 0.32, mode: "steady" },
    { dx: 70, dy: -34, radius: 80, color: "255,154,60", intensity: 0.32, mode: "steady" },
  ],
  pod: [{ dx: 0, dy: -50, radius: 90, color: "125,255,106", intensity: 0.42, mode: "pulse" }],
  "pod-broken": [{ dx: 0, dy: -20, radius: 70, color: "125,255,106", intensity: 0.22, mode: "flicker" }],
  generator: [{ dx: 18, dy: -24, radius: 40, color: "125,255,106", intensity: 0.4, mode: "blink" }],
  "radar-dish": [{ dx: 0, dy: -88, radius: 36, color: "255,70,70", intensity: 0.6, mode: "blink" }],
  antenna: [{ dx: 0, dy: -106, radius: 40, color: "255,70,70", intensity: 0.7, mode: "blink", phase: 0.3 }],
  "server-rack": [{ dx: 0, dy: -30, radius: 50, color: "105,229,245", intensity: 0.3, mode: "flicker" }],
  console: [{ dx: 0, dy: -30, radius: 60, color: "105,229,245", intensity: 0.34, mode: "pulse" }],
  "barrel-toxic": [{ dx: 0, dy: -12, radius: 40, color: "125,255,106", intensity: 0.22, mode: "pulse" }],
  watchtower: [{ dx: 0, dy: -138, radius: 60, color: "255,236,196", intensity: 0.45, mode: "steady" }],
});

// Área de colisão de cada objeto, em unidades do mundo, a partir da base do sprite:
// largura (w) e altura (h) do retângulo que termina "bottom" unidades abaixo da base.
// Prédios e veículos bloqueiam o volume inteiro; torres, postes e placas só o pé.
export const PROP_COLLIDERS = Object.freeze({
  "research-lab": { w: 216, h: 156, bottom: 2 },
  "quarantine-block": { w: 184, h: 156, bottom: 2 },
  hangar: { w: 262, h: 186, bottom: 2 },
  "command-bunker": { w: 200, h: 128, bottom: 2 },
  watchtower: { w: 52, h: 24, bottom: 2 },
  pod: { w: 46, h: 30, bottom: 2 },
  "pod-broken": { w: 46, h: 30, bottom: 2 },
  "fuel-tank": { w: 96, h: 48, bottom: 2 },
  generator: { w: 84, h: 50, bottom: 2 },
  "radar-dish": { w: 30, h: 26, bottom: 2 },
  "server-rack": { w: 40, h: 36, bottom: 2 },
  floodlight: { w: 12, h: 10, bottom: 2 },
  antenna: { w: 22, h: 12, bottom: 2 },
  apc: { w: 138, h: 78, bottom: 2 },
  "apc-v": { w: 80, h: 138, bottom: 2 },
  truck: { w: 154, h: 70, bottom: 2 },
  "truck-v": { w: 70, h: 154, bottom: 2 },
  jeep: { w: 86, h: 46, bottom: 2 },
  crate: { w: 32, h: 24, bottom: 2 },
  "crate-metal": { w: 32, h: 24, bottom: 2 },
  "crate-stack": { w: 68, h: 38, bottom: 2 },
  barrel: { w: 22, h: 16, bottom: 2 },
  "barrel-toxic": { w: 22, h: 16, bottom: 2 },
  "barrel-red": { w: 22, h: 16, bottom: 2 },
  sandbags: { w: 68, h: 20, bottom: 2 },
  barrier: { w: 70, h: 18, bottom: 2 },
  "fence-h": { w: 128, h: 12, bottom: 2 },
  "fence-v": { w: 12, h: 140, bottom: 2 },
  "sign-bio": { w: 8, h: 6, bottom: 2 },
  "sign-warning": { w: 8, h: 6, bottom: 2 },
  "cable-spool": { w: 28, h: 18, bottom: 2 },
  console: { w: 56, h: 28, bottom: 2 },
});

// Zonas temáticas: posições em blocos a partir do canto do pátio (12 × 8 blocos).
const ZONES = Object.freeze({
  labs: {
    floor: "tile-concrete-light", alt: "tile-concrete-light-crack",
    props: [
      ["research-lab", 3.1, 3.5], ["research-lab", 8.9, 3.5],
      ["server-rack", 5.55, 2.6], ["server-rack", 6.45, 2.6], ["console", 6, 3.5],
      ["pod", 1.4, 5.7], ["pod", 2.3, 5.7], ["pod", 3.2, 5.7], ["pod-broken", 4.1, 5.7],
      ["generator", 9.6, 6.1], ["crate-metal", 10.9, 6.5], ["cable-spool", 8.3, 6.6],
      ["floodlight", 0.6, 7.6], ["floodlight", 11.4, 7.6], ["sign-bio", 5.3, 7.4], ["barrel-toxic", 4.8, 6.6],
    ],
    decals: [["decal-acid", 4.4, 6.4], ["decal-cable", 8.6, 5.1], ["decal-crack-a", 10.2, 7.2]],
  },
  hangar: {
    floor: "tile-asphalt", alt: "tile-asphalt-b",
    props: [
      ["hangar", 4.2, 3.4], ["apc", 4.2, 5.9], ["truck", 9.4, 2.4], ["jeep", 9.6, 4.3],
      ["fuel-tank", 10.4, 6.6], ["barrel-red", 11.3, 7.3], ["barrel-red", 11.6, 6.9], ["barrel", 9.2, 7.3],
      ["crate-stack", 7.3, 6.9], ["crate", 8.0, 7.4], ["floodlight", 0.6, 7.6], ["cone", 6.6, 5.5], ["cone", 1.9, 5.5],
    ],
    decals: [["decal-tires", 4.4, 7.2], ["decal-oil", 6.2, 6.8], ["decal-oil", 9.0, 5.6], ["decal-arrow", 4.2, 7.6]],
  },
  command: {
    floor: "tile-concrete", alt: "tile-concrete-crack",
    props: [
      ["command-bunker", 4.0, 3.7], ["radar-dish", 8.6, 3.0], ["antenna", 10.6, 2.6], ["generator", 9.4, 4.4],
      ["sandbags", 1.5, 6.1], ["sandbags", 2.6, 6.1], ["sandbags", 5.4, 6.1], ["sandbags", 6.5, 6.1],
      ["barrier", 8.6, 6.4], ["barrier", 9.8, 6.4], ["jeep", 10.0, 7.6], ["crate", 0.8, 4.2], ["crate-metal", 1.1, 4.8],
      ["watchtower", 11.3, 5.6], ["floodlight", 0.6, 7.6],
    ],
    decals: [["decal-scorch", 7.4, 7.3], ["decal-crack-b", 2.0, 7.4]],
  },
  quarantine: {
    floor: "tile-grate-toxic", alt: "tile-grate-toxic", border: true,
    props: [
      ["quarantine-block", 6.0, 3.5],
      ["pod", 1.7, 5.6], ["pod", 2.7, 5.6], ["pod-broken", 3.7, 5.6], ["pod", 8.3, 5.6], ["pod", 9.3, 5.6], ["pod", 10.3, 5.6],
      ["barrel-toxic", 2.1, 2.6], ["barrel-toxic", 2.5, 2.9], ["barrel-toxic", 10.4, 2.7],
      ["sign-bio", -0.4, 3.4], ["sign-bio", -0.4, 5.9], ["floodlight", 0.4, 7.7], ["floodlight", 11.6, 7.7],
      ["fence-h", 1.0, 0.45], ["fence-h", 3.0, 0.45], ["fence-h", 5.0, 0.45], ["fence-h", 7.0, 0.45], ["fence-h", 9.0, 0.45], ["fence-h", 11.0, 0.45],
      ["fence-h", 1.0, 7.95], ["fence-h", 3.0, 7.95], ["fence-h", 5.0, 7.95], ["fence-h", 7.0, 7.95], ["fence-h", 9.0, 7.95], ["fence-h", 11.0, 7.95],
      ["fence-v", 0.1, 2.6], ["fence-v", 0.1, 7.0],
      ["fence-v", 11.9, 2.5], ["fence-v", 11.9, 4.75], ["fence-v", 11.9, 7.0],
    ],
    decals: [["decal-acid", 3.9, 6.5], ["decal-acid", 8.0, 2.4], ["decal-scorch", 9.8, 6.8]],
  },
});

// Postos avançados (4 × 4 blocos) espalhados pelo espaço livre dos mapas maiores.
const OUTPOSTS = Object.freeze([
  { floor: "tile-concrete", props: [["sandbags", 1.0, 1.4], ["sandbags", 2.2, 1.4], ["barrier", 1.6, 3.4], ["jeep", 2.9, 2.6], ["floodlight", 0.4, 3.6], ["crate", 0.6, 2.4]] },
  { floor: "tile-asphalt", props: [["crate-stack", 1.0, 1.5], ["crate-stack", 2.3, 1.5], ["fuel-tank", 2.8, 3.3], ["barrel", 0.6, 2.9], ["barrel-red", 0.9, 3.4], ["cone", 3.6, 1.2]] },
  { floor: "tile-concrete-light", props: [["antenna", 0.9, 2.4], ["radar-dish", 2.6, 2.0], ["console", 2.5, 3.3], ["generator", 1.2, 3.5], ["floodlight", 3.6, 3.6]] },
  { floor: "tile-grate-toxic", border: true, props: [["pod", 1.2, 2.4], ["pod-broken", 2.0, 2.4], ["pod", 2.8, 2.4], ["sign-bio", 0.5, 3.6], ["barrel-toxic", 3.4, 3.4]], decals: [["decal-acid", 2.0, 3.0]] },
  { floor: "tile-asphalt-b", props: [["apc-v", 1.2, 3.6], ["truck-v", 2.9, 3.7], ["cone", 0.4, 0.8], ["cone", 3.6, 0.8]], decals: [["decal-tires", 2.0, 1.0], ["decal-oil", 1.4, 2.2]] },
]);

const SCATTER = Object.freeze([
  { names: ["crate", "crate", "crate-metal", "crate-stack"], weight: 5 },
  { names: ["barrel", "barrel", "barrel-red"], weight: 4 },
  { names: ["debris-a", "debris-b"], weight: 3 },
  { names: ["cable-spool", "crate-metal"], weight: 2 },
  { names: ["sandbags", "barrier"], weight: 2 },
  { names: ["barrel-toxic", "sign-warning"], weight: 1 },
  { names: ["generator"], weight: 1 },
]);

const layoutCache = new Map();

// Planta compartilhada entre o cenário (desenho) e a simulação (colisão).
export function getContainmentLayout(world) {
  const key = `${world.width}x${world.height}`;
  if (!layoutCache.has(key)) layoutCache.set(key, buildContainmentLayout(world));
  return layoutCache.get(key);
}

export function buildContainmentLayout(world) {
  const random = seeded(Math.imul(world.width, 73856093) ^ Math.imul(world.height, 19349663) ^ 0x5eed);
  const cols = Math.ceil(world.width / TILE);
  const rows = Math.ceil(world.height / TILE);
  const fullCols = Math.floor(world.width / TILE);
  const fullRows = Math.floor(world.height / TILE);
  const cx = Math.floor(fullCols / 2);
  const cy = Math.floor(fullRows / 2);
  const tiles = new Array(cols * rows);
  const kinds = new Array(cols * rows).fill("deck");
  const setTile = (col, row, name, kind = "floor") => {
    if (col < 0 || row < 0 || col >= cols || row >= rows) return;
    tiles[row * cols + col] = name;
    kinds[row * cols + col] = kind;
  };
  const kindAt = (col, row) => kinds[row * cols + col] ?? "edge";

  // Piso base: chapas de aço com variações e grelhas de ventilação.
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const roll = random();
      setTile(col, row, roll < 0.68 ? "tile-deck-a" : roll < 0.88 ? "tile-deck-b" : roll < 0.97 ? "tile-deck-worn" : "tile-vent", "deck");
    }
  }

  // Perímetro: faixa de perigo na borda e passarela de grade logo dentro.
  for (let col = 0; col < cols; col += 1) {
    setTile(col, 0, "tile-hazard-h", "edge");
    setTile(col, fullRows - 1, "tile-hazard-h", "edge");
    for (let row = fullRows; row < rows; row += 1) setTile(col, row, "tile-hazard-h", "edge");
    if (col > 0 && col < fullCols - 1) { setTile(col, 1, "tile-grate", "walk"); setTile(col, fullRows - 2, "tile-grate", "walk"); }
  }
  for (let row = 1; row < fullRows - 1; row += 1) {
    setTile(0, row, "tile-hazard-v", "edge");
    setTile(fullCols - 1, row, "tile-hazard-v", "edge");
    for (let col = fullCols; col < cols; col += 1) setTile(col, row, "tile-hazard-v", "edge");
    setTile(1, row, "tile-grate", "walk");
    setTile(fullCols - 2, row, "tile-grate", "walk");
  }

  // Avenidas em cruz (3 blocos de largura) com meio-fio e faixa central.
  for (let col = 1; col < fullCols - 1; col += 1) {
    setTile(col, cy - 1, "tile-asphalt-edge-n", "road");
    setTile(col, cy, col % 2 ? "tile-asphalt-line-h" : "tile-asphalt", "road");
    setTile(col, cy + 1, "tile-asphalt-edge-s", "road");
  }
  for (let row = 1; row < fullRows - 1; row += 1) {
    if (Math.abs(row - cy) <= 1) continue;
    setTile(cx - 1, row, "tile-asphalt-edge-w", "road");
    setTile(cx, row, row % 2 ? "tile-asphalt-line-v" : "tile-asphalt", "road");
    setTile(cx + 1, row, "tile-asphalt-edge-e", "road");
  }
  for (let row = cy - 1; row <= cy + 1; row += 1) for (let col = cx - 1; col <= cx + 1; col += 1) setTile(col, row, "tile-asphalt-b", "road");

  // Praça central: área de pouso livre, onde os operadores começam.
  for (let row = cy - PLAZA_RADIUS; row <= cy + PLAZA_RADIUS; row += 1) {
    for (let col = cx - PLAZA_RADIUS; col <= cx + PLAZA_RADIUS; col += 1) {
      const ring = Math.max(Math.abs(row - cy), Math.abs(col - cx)) === PLAZA_RADIUS;
      const onRoad = Math.abs(row - cy) <= 1 || Math.abs(col - cx) <= 1;
      if (ring && onRoad) continue;
      setTile(col, row, ring ? (Math.abs(row - cy) === PLAZA_RADIUS ? "tile-hazard-h" : "tile-hazard-v") : "tile-concrete-light", "plaza");
    }
  }

  const props = [];
  const decals = [];
  const blocked = [];
  const pads = [];
  const addProp = (name, x, y) => props.push({ name, x: Math.round(x), y: Math.round(y) });
  const addDecal = (name, x, y, rotation = 0) => decals.push({ name, x: Math.round(x), y: Math.round(y), rotation });
  const center = { x: (cx + 0.5) * TILE, y: (cy + 0.5) * TILE };
  addDecal("decal-helipad", center.x, center.y);

  // Zonas: pátio de 12 × 8 blocos centralizado em cada quadrante.
  const quadrants = {
    labs: { c0: 2, c1: cx - 3, r0: 2, r1: cy - 3 },
    hangar: { c0: cx + 3, c1: fullCols - 3, r0: 2, r1: cy - 3 },
    command: { c0: 2, c1: cx - 3, r0: cy + 3, r1: fullRows - 3 },
    quarantine: { c0: cx + 3, c1: fullCols - 3, r0: cy + 3, r1: fullRows - 3 },
  };
  for (const [key, quadrant] of Object.entries(quadrants)) {
    const zone = ZONES[key];
    const col0 = Math.round((quadrant.c0 + quadrant.c1 + 1 - PAD_COLS) / 2);
    const row0 = Math.round((quadrant.r0 + quadrant.r1 + 1 - PAD_ROWS) / 2);
    for (let row = row0; row < row0 + PAD_ROWS; row += 1) {
      for (let col = col0; col < col0 + PAD_COLS; col += 1) {
        const edge = row === row0 || row === row0 + PAD_ROWS - 1 || col === col0 || col === col0 + PAD_COLS - 1;
        let name = random() < 0.12 ? zone.alt : zone.floor;
        if (zone.border && edge) name = row === row0 || row === row0 + PAD_ROWS - 1 ? "tile-hazard-h" : "tile-hazard-v";
        setTile(col, row, name, "zone");
      }
    }
    const originX = col0 * TILE;
    const originY = row0 * TILE;
    for (const [name, tx, ty] of zone.props) addProp(name, originX + tx * TILE, originY + ty * TILE);
    for (const [name, tx, ty] of zone.decals) addDecal(name, originX + tx * TILE, originY + ty * TILE);
    blocked.push({ x0: originX - 40, y0: originY - 40, x1: originX + PAD_COLS * TILE + 40, y1: originY + PAD_ROWS * TILE + 40 });
    pads.push({ key, col0, row0 });
  }

  // Passarelas de serviço ligando cada complexo às avenidas.
  const paveWalk = (col, row) => { if (kindAt(col, row) === "deck") setTile(col, row, "tile-grate", "walk"); };
  for (const { key, col0, row0 } of pads) {
    const east = col0 < cx;
    const south = row0 < cy;
    const midRow = row0 + Math.floor(PAD_ROWS / 2) - 1;
    const midCol = col0 + Math.floor(PAD_COLS / 2) - 1;
    const fromCol = east ? col0 + PAD_COLS : cx + 2;
    const toCol = east ? cx - 2 : col0 - 1;
    for (let col = fromCol; col <= toCol; col += 1) { paveWalk(col, midRow); paveWalk(col, midRow + 1); }
    if (key === "quarantine") continue;
    const fromRow = south ? row0 + PAD_ROWS : cy + 2;
    const toRow = south ? cy - 2 : row0 - 1;
    for (let row = fromRow; row <= toRow; row += 1) { paveWalk(midCol, row); paveWalk(midCol + 1, row); }
  }

  // Torres de vigia nos quatro cantos, sobre a passarela.
  for (const [x, y] of [[1.5, 2.7], [fullCols - 1.5, 2.7], [1.5, fullRows - 1.4], [fullCols - 1.5, fullRows - 1.4]]) {
    addProp("watchtower", x * TILE, y * TILE);
  }

  // Mobiliário das avenidas: refletores alternados, barreiras e cones.
  for (let col = 3; col < fullCols - 3; col += 1) {
    if (Math.abs(col - cx) <= PLAZA_RADIUS + 1) continue;
    if (col % 8 === 0) addProp("floodlight", (col + 0.5) * TILE, (col % 16 ? cy - 1 : cy + 2) * TILE + (col % 16 ? -8 : 36));
    if (col % 11 === 5) addProp("barrier", (col + 0.5) * TILE, (cy + 2) * TILE + 30);
    if (col % 13 === 3) addDecal("decal-tires", (col + 0.5) * TILE, (cy + 0.5) * TILE);
    if (col % 9 === 4) addDecal("decal-oil", (col + 0.3) * TILE, (cy + 0.2) * TILE);
  }
  for (let row = 3; row < fullRows - 3; row += 1) {
    if (Math.abs(row - cy) <= PLAZA_RADIUS + 1) continue;
    if (row % 7 === 0) addProp("floodlight", (row % 14 ? cx - 1 : cx + 2) * TILE + (row % 14 ? -12 : 44), (row + 0.5) * TILE);
    if (row % 10 === 4) addProp("barrier", (cx - 2) * TILE + 20, (row + 0.5) * TILE);
  }
  // Setas no asfalto apontando para a praça e cones nos acessos.
  addDecal("decal-arrow", center.x, (cy - PLAZA_RADIUS - 2) * TILE, 180);
  addDecal("decal-arrow", center.x, (cy + PLAZA_RADIUS + 3) * TILE, 0);
  addDecal("decal-arrow", (cx - PLAZA_RADIUS - 2) * TILE, center.y, 90);
  addDecal("decal-arrow", (cx + PLAZA_RADIUS + 3) * TILE, center.y, 270);
  for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    addProp("floodlight", center.x + dx * (PLAZA_RADIUS + 0.2) * TILE, center.y + dy * (PLAZA_RADIUS + 0.2) * TILE + 10);
  }

  const insideBlocked = (x, y, margin = 0) => blocked.some((box) => x > box.x0 - margin && x < box.x1 + margin && y > box.y0 - margin && y < box.y1 + margin);

  // Postos avançados nos mapas maiores, em áreas livres longe das avenidas.
  const area = (world.width * world.height) / (2800 * 2000);
  const outpostCount = Math.max(0, Math.round((area - 0.7) * 4));
  const padIsFree = (col0, row0, size) => {
    for (let row = row0 - 1; row <= row0 + size; row += 1) {
      for (let col = col0 - 1; col <= col0 + size; col += 1) if (kindAt(col, row) !== "deck") return false;
    }
    return true;
  };
  for (let placed = 0, attempts = 0; placed < outpostCount && attempts < 400; attempts += 1) {
    const col0 = 3 + Math.floor(random() * (fullCols - 9));
    const row0 = 3 + Math.floor(random() * (fullRows - 9));
    const x = (col0 + 2) * TILE; const y = (row0 + 2) * TILE;
    if (!padIsFree(col0, row0, 4) || insideBlocked(x, y, 180)) continue;
    const outpost = OUTPOSTS[placed % OUTPOSTS.length];
    for (let row = row0; row < row0 + 4; row += 1) {
      for (let col = col0; col < col0 + 4; col += 1) {
        const edge = row === row0 || row === row0 + 3 || col === col0 || col === col0 + 3;
        setTile(col, row, outpost.border && edge ? (row === row0 || row === row0 + 3 ? "tile-hazard-h" : "tile-hazard-v") : outpost.floor, "zone");
      }
    }
    for (const [name, tx, ty] of outpost.props) addProp(name, (col0 + tx) * TILE, (row0 + ty) * TILE);
    for (const [name, tx, ty] of outpost.decals ?? []) addDecal(name, (col0 + tx) * TILE, (row0 + ty) * TILE);
    blocked.push({ x0: col0 * TILE - 30, y0: row0 * TILE - 30, x1: (col0 + 4) * TILE + 30, y1: (row0 + 4) * TILE + 30 });
    placed += 1;
  }

  // Ocupação livre: grupos de suprimentos e destroços pelo restante do setor.
  const freeSpot = (x, y, spacing) => {
    if (x < TILE * 2.4 || y < TILE * 2.6 || x > world.width - TILE * 2.4 || y > world.height - TILE * 2.2) return false;
    const col = Math.floor(x / TILE); const row = Math.floor(y / TILE);
    if (kindAt(col, row) !== "deck") return false;
    if (Math.hypot(x - center.x, y - center.y) < (PLAZA_RADIUS + 2) * TILE) return false;
    if (insideBlocked(x, y)) return false;
    return !props.some((prop) => Math.hypot(prop.x - x, prop.y - y) < spacing);
  };
  const totalWeight = SCATTER.reduce((sum, group) => sum + group.weight, 0);
  const clusters = Math.round(26 * area);
  for (let i = 0, attempts = 0; i < clusters && attempts < clusters * 30; attempts += 1) {
    const x = TILE * 2 + random() * (world.width - TILE * 4);
    const y = TILE * 2 + random() * (world.height - TILE * 4);
    if (!freeSpot(x, y, 150)) continue;
    let roll = random() * totalWeight;
    const group = SCATTER.find((entry) => (roll -= entry.weight) < 0) ?? SCATTER[0];
    const count = 1 + Math.floor(random() * 3);
    for (let k = 0; k < count; k += 1) {
      const px = x + (k === 0 ? 0 : (random() - 0.5) * 90);
      const py = y + (k === 0 ? 0 : (random() - 0.5) * 60);
      if (k > 0 && !freeSpot(px, py, 34)) continue;
      addProp(group.names[Math.floor(random() * group.names.length)], px, py);
    }
    i += 1;
  }
  const decalCount = Math.round(34 * area);
  const decalPool = ["decal-crack-a", "decal-crack-b", "decal-crack-a", "decal-oil", "decal-scorch", "decal-cable"];
  for (let i = 0, attempts = 0; i < decalCount && attempts < decalCount * 20; attempts += 1) {
    const x = TILE * 2 + random() * (world.width - TILE * 4);
    const y = TILE * 2 + random() * (world.height - TILE * 4);
    const col = Math.floor(x / TILE); const row = Math.floor(y / TILE);
    if (!["deck", "walk"].includes(kindAt(col, row)) || insideBlocked(x, y)) continue;
    addDecal(decalPool[Math.floor(random() * decalPool.length)], x, y, Math.floor(random() * 2) * 180);
    i += 1;
  }

  props.sort((a, b) => a.y - b.y);
  const lights = [];
  props.forEach((prop, index) => {
    for (const light of PROP_LIGHTS[prop.name] ?? []) {
      lights.push({ ...light, x: prop.x + light.dx, y: prop.y + light.dy, phase: (light.phase ?? 0) + (index * 0.137) % 1 });
    }
  });
  const searchlights = props.filter((prop) => prop.name === "watchtower")
    .map((prop, index) => ({ x: prop.x, y: prop.y - 130, phase: index * 1.7 }));

  const colliders = props.filter((prop) => PROP_COLLIDERS[prop.name]).map((prop) => {
    const box = PROP_COLLIDERS[prop.name];
    return { x0: prop.x - box.w / 2, x1: prop.x + box.w / 2, y0: prop.y + box.bottom - box.h, y1: prop.y + box.bottom };
  });

  return { cols, rows, tiles, props, decals, lights, searchlights, colliders };
}
