// Gerador de planta compartilhado pelos mapas com cenário em pixel art.
// Mesma receita dos Ermos Lunares, só que configurável:
//   • chão base em blocos + camadas orgânicas pixel a pixel (ruído suave);
//   • borda do mapa fechada por uma "serra" (rocha, mata fechada, gelo…);
//   • área central livre para o nascimento dos operadores;
//   • quatro locais temáticos ligados ao centro por trilhas curvas;
//   • postos avançados e objetos espalhados conforme o tamanho do mapa.
// Tudo é determinístico pelo tamanho do mapa (anfitrião e convidado veem o mesmo).

export const TILE = 64;

export function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

// Ruído de valor suave (duas oitavas).
export function valueNoise(cols, rows, random, coarseSpacing = 7, fineSpacing = 3) {
  const layer = (spacing) => {
    const gw = Math.ceil(cols / spacing) + 2; const gh = Math.ceil(rows / spacing) + 2;
    const grid = Array.from({ length: gw * gh }, () => random());
    return (c, r) => {
      const gx = c / spacing; const gy = r / spacing;
      const x0 = Math.floor(gx); const y0 = Math.floor(gy);
      const tx = gx - x0; const ty = gy - y0;
      const sx = tx * tx * (3 - 2 * tx); const sy = ty * ty * (3 - 2 * ty);
      const v = (x, y) => grid[Math.max(0, Math.min(gh - 1, y)) * gw + Math.max(0, Math.min(gw - 1, x))];
      const top = v(x0, y0) * (1 - sx) + v(x0 + 1, y0) * sx;
      const bottom = v(x0, y0 + 1) * (1 - sx) + v(x0 + 1, y0 + 1) * sx;
      return top * (1 - sy) + bottom * sy;
    };
  };
  const coarse = layer(coarseSpacing); const fine = layer(fineSpacing);
  return (c, r) => coarse(c, r) * 0.72 + fine(c, r) * 0.28;
}

export function buildSiteLayout(world, config) {
  const random = seeded(Math.imul(world.width, 2654435761) ^ Math.imul(world.height, 40503) ^ config.seed);
  const cols = Math.ceil(world.width / TILE);
  const rows = Math.ceil(world.height / TILE);
  const fullCols = Math.floor(world.width / TILE);
  const fullRows = Math.floor(world.height / TILE);
  const cx = Math.floor(fullCols / 2);
  const cy = Math.floor(fullRows / 2);
  const tiles = new Array(cols * rows);
  const kinds = new Array(cols * rows).fill("ground");
  const kindAt = (col, row) => kinds[row * cols + col] ?? "edge";
  const pick = (list) => list[Math.floor(random() * list.length)];
  const area = (world.width * world.height) / (2800 * 2000);
  const R = config.centerRadius ?? 3;

  const noise = valueNoise(cols, rows, random);
  const edgeNoise = valueNoise(cols, rows, random);
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const inset = Math.min(col, row, fullCols - 1 - col, fullRows - 1 - row);
      tiles[row * cols + col] = pick(config.baseTiles);
      kinds[row * cols + col] = inset < 2 || col >= fullCols || row >= fullRows ? "edge" : "ground";
    }
  }
  const noiseAt = (x, y) => noise(x / TILE - 0.5, y / TILE - 0.5);
  const edgeDepth = (x, y) => TILE * (config.edgeDepth ?? 0.9) + TILE * edgeNoise(x / TILE, y / TILE) * 1.4;
  const insetOf = (x, y) => Math.min(x, y, fullCols * TILE - x, fullRows * TILE - y);

  const props = [];
  const decals = [];
  const blocked = [];
  const addProp = (name, x, y) => props.push({ name, x: Math.round(x), y: Math.round(y) });
  const addDecal = (name, x, y, rotation = 0) => decals.push({ name, x: Math.round(x), y: Math.round(y), rotation });
  const center = { x: (cx + 0.5) * TILE, y: (cy + 0.5) * TILE };

  const jitter = () => (random() - 0.5) * 0.06;
  const siteKeys = Object.keys(config.sites);
  const anchors = [[0.25, 0.27], [0.75, 0.26], [0.25, 0.74], [0.75, 0.74]];
  const sites = siteKeys.slice(0, 4).map((key, index) => ({
    key, x: world.width * (anchors[index][0] + jitter()), y: world.height * (anchors[index][1] + jitter()),
  }));

  // Trilhas curvas do centro até cada local.
  const trailPoints = [];
  const mark = (x, y, radius, kind, allowed) => {
    const c0 = Math.floor((x - radius) / TILE); const c1 = Math.floor((x + radius) / TILE);
    const r0 = Math.floor((y - radius) / TILE); const r1 = Math.floor((y + radius) / TILE);
    for (let row = r0; row <= r1; row += 1) {
      for (let col = c0; col <= c1; col += 1) {
        if (col < 0 || row < 0 || col >= cols || row >= rows) continue;
        if (Math.hypot((col + 0.5) * TILE - x, (row + 0.5) * TILE - y) > radius) continue;
        if (allowed.includes(kindAt(col, row))) kinds[row * cols + col] = kind;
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
      mark(x, y, TILE * 0.95, "trail", ["ground"]);
      trailPoints.push({ x, y });
      const decalPool = config.trail?.decals ?? [];
      if (decalPool.length && Math.round(t * 100) % 14 === 7 && Math.hypot(x - center.x, y - center.y) > (R + 2.5) * TILE) {
        const tx = 2 * (1 - t) * (control.x - center.x) + 2 * t * (site.x - control.x);
        const ty = 2 * (1 - t) * (control.y - center.y) + 2 * t * (site.y - control.y);
        addDecal(pick(decalPool), x, y, Math.abs(tx) > Math.abs(ty) ? 0 : 90);
      }
    }
  }

  for (const site of sites) {
    const template = config.sites[site.key];
    mark(site.x, site.y, template.radius * TILE, "site", ["ground", "trail"]);
    for (const [name, tx, ty] of template.props) addProp(name, site.x + tx * TILE, site.y + ty * TILE);
    for (const [name, tx, ty, rotation = 0] of template.decals ?? []) addDecal(name, site.x + tx * TILE, site.y + ty * TILE, rotation);
    blocked.push({ x: site.x, y: site.y, radius: (template.radius + 0.6) * TILE });
  }

  // Área central de nascimento.
  for (let row = cy - R; row <= cy + R; row += 1) {
    for (let col = cx - R; col <= cx + R; col += 1) {
      const ring = Math.max(Math.abs(row - cy), Math.abs(col - cx)) === R;
      const corner = Math.abs(row - cy) === R && Math.abs(col - cx) === R;
      const set = config.center.tiles;
      tiles[row * cols + col] = corner ? set.corner : ring ? set.ring : (Array.isArray(set.plain) ? set.plain[(row * 3 + col * 5) % set.plain.length] : set.plain);
      kinds[row * cols + col] = "pad";
    }
  }
  for (const [name, tx, ty] of config.center.props ?? []) addProp(name, center.x + tx * TILE, center.y + ty * TILE);
  for (const [name, tx, ty, rotation = 0] of config.center.decals ?? []) addDecal(name, center.x + tx * TILE, center.y + ty * TILE, rotation);
  blocked.push({ x: center.x, y: center.y, radius: (R + 3) * TILE });

  const nearBlocked = (x, y, margin = 0) => blocked.some((zone) => Math.hypot(x - zone.x, y - zone.y) < zone.radius + margin);
  const groundAt = (x, y) => kindAt(Math.floor(x / TILE), Math.floor(y / TILE));
  const inPlay = (x, y, margin = 2.6) => x > TILE * margin && y > TILE * margin && x < world.width - TILE * margin && y < world.height - TILE * margin;

  // Postos avançados nos mapas maiores.
  const outpostCount = Math.max(0, Math.round((area - 0.7) * 4));
  for (let placed = 0, attempts = 0; placed < outpostCount && attempts < 500 && config.outposts?.length; attempts += 1) {
    const x = TILE * 4 + random() * (world.width - TILE * 8);
    const y = TILE * 4 + random() * (world.height - TILE * 8);
    if (nearBlocked(x, y, TILE * 2.5) || groundAt(x, y) !== "ground") continue;
    const outpost = config.outposts[placed % config.outposts.length];
    for (const [name, tx, ty] of outpost.props) addProp(name, x + tx * TILE, y + ty * TILE);
    for (const [name, tx, ty, rotation = 0] of outpost.decals ?? []) addDecal(name, x + tx * TILE, y + ty * TILE, rotation);
    blocked.push({ x, y, radius: TILE * 2.6 });
    placed += 1;
  }

  // Decalques soltos (atravessáveis).
  for (const scatter of config.decalScatter ?? []) {
    const count = Math.round(scatter.count * area);
    for (let i = 0, attempts = 0; i < count && attempts < count * 30; attempts += 1) {
      const x = random() * world.width; const y = random() * world.height;
      if (!inPlay(x, y, 2) || nearBlocked(x, y, scatter.margin ?? 40) || !(scatter.on ?? ["ground"]).includes(groundAt(x, y))) continue;
      const name = pick(scatter.pool);
      addDecal(name, x, y, scatter.rotate ? pick([0, 90, 180, 270]) : 0);
      if (scatter.satellites?.[name]) {
        for (let k = 0; k < 3; k += 1) addDecal(scatter.satellites[name], x + (random() - 0.5) * 300, y + (random() - 0.5) * 220);
      }
      i += 1;
    }
  }

  // Objetos soltos (a maioria sólidos).
  const freeFor = (x, y, spacing) => inPlay(x, y) && !nearBlocked(x, y) && groundAt(x, y) === "ground"
    && !props.some((prop) => Math.hypot(prop.x - x, prop.y - y) < spacing)
    && !decals.some((decal) => config.decalColliders?.[decal.name] && Math.hypot(decal.x - x, decal.y - y) < spacing + 90);
  for (const scatter of config.propScatter ?? []) {
    const count = Math.round(scatter.count * area);
    for (let i = 0, attempts = 0; i < count && attempts < count * 30; attempts += 1) {
      const x = random() * world.width; const y = random() * world.height;
      if (!freeFor(x, y, scatter.spacing ?? 140)) continue;
      const name = pick(scatter.pool);
      addProp(name, x, y);
      if (scatter.decal) addDecal(scatter.decal, x, y + (scatter.decalOffset ?? 16));
      if (scatter.companion && random() < 0.45 && freeFor(x + 64, y + 28, 50)) addProp(scatter.companion, x + 64, y + 28);
      i += 1;
    }
  }
  // Objetos ao pé da borda do mapa.
  if (config.perimeterProps) {
    for (let i = 0, attempts = 0; i < Math.round(config.perimeterProps.count * area) && attempts < 500; attempts += 1) {
      const side = Math.floor(random() * 4);
      const t = random();
      const x = side < 2 ? TILE * 3 + t * (world.width - TILE * 6) : side === 2 ? TILE * 2.9 : world.width - TILE * 2.9;
      const y = side >= 2 ? TILE * 3 + t * (world.height - TILE * 6) : side === 0 ? TILE * 3.3 : world.height - TILE * 2.6;
      if (nearBlocked(x, y) || props.some((prop) => Math.hypot(prop.x - x, prop.y - y) < 110)) continue;
      addProp(pick(config.perimeterProps.pool), x, y);
      i += 1;
    }
  }

  // Decalques de trilha não atravessam a área central.
  const onPad = (decal) => kindAt(Math.floor(decal.x / TILE), Math.floor(decal.y / TILE)) === "pad";
  const trailDecals = new Set(config.trail?.decals ?? []);
  for (let i = decals.length - 1; i >= 0; i -= 1) if (trailDecals.has(decals[i].name) && onPad(decals[i])) decals.splice(i, 1);

  props.sort((a, b) => a.y - b.y);
  const lights = [];
  props.forEach((prop, index) => {
    for (const light of config.propLights[prop.name] ?? []) {
      lights.push({ ...light, x: prop.x + light.dx, y: prop.y + light.dy, phase: (light.phase ?? 0) + (index * 0.137) % 1 });
    }
  });
  for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    lights.push({ x: center.x + dx * R * TILE, y: center.y + dy * R * TILE, radius: 60, color: config.center.lightColor, intensity: 0.45, mode: "pulse", phase: (dx + dy + 2) * 0.2 });
  }
  for (const light of config.decalLights ?? []) {
    decals.forEach((decal, index) => {
      if (decal.name !== light.decal) return;
      lights.push({ ...light, x: decal.x, y: decal.y, phase: (index * 0.173) % 1 });
    });
  }
  // Uma caixa por objeto; objetos vazados (arco) usam "parts", uma caixa por pé.
  const colliders = props.filter((prop) => config.propColliders[prop.name]).flatMap((prop) => {
    const spec = config.propColliders[prop.name];
    return (spec.parts ?? [spec]).map((box) => {
      const x = prop.x + (box.dx ?? 0);
      return { x0: x - box.w / 2, x1: x + box.w / 2, y0: prop.y + (box.bottom ?? 0) - box.h, y1: prop.y + (box.bottom ?? 0) };
    });
  });
  // Decalques que também bloqueiam (lago, poço de lava, fenda no gelo): caixa centrada.
  for (const decal of decals) {
    const box = config.decalColliders?.[decal.name];
    if (!box) continue;
    const turned = decal.rotation === 90 || decal.rotation === 270;
    const w = turned ? box.h : box.w; const h = turned ? box.w : box.h;
    colliders.push({ x0: decal.x - w / 2, x1: decal.x + w / 2, y0: decal.y - h / 2, y1: decal.y + h / 2 });
  }

  // Camadas pixel a pixel.
  const offPad = (x, y) => groundAt(x, y) !== "pad";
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
  const fineNoise = valueNoise(cols * 3, rows * 3, seeded(cols * 7919 + rows + config.seed));
  const wobble = (x, y) => (fineNoise((x / TILE) * 3, (y / TILE) * 3) - 0.5) * 0.9;
  const trailNear = (x0, y0, width, height) => {
    for (let j = Math.floor(y0 / 128) - 1; j <= Math.floor((y0 + height) / 128) + 1; j += 1) {
      for (let i = Math.floor(x0 / 128) - 1; i <= Math.floor((x0 + width) / 128) + 1; i += 1) if (buckets.has(`${i},${j}`)) return true;
    }
    return false;
  };
  const edgeReach = TILE * 2.4;
  const overlays = [
    ...(config.noiseLayers ?? []).map((layer) => ({
      tiles: layer.tiles, step: 2,
      level: (x, y) => (offPad(x, y) ? (layer.below !== undefined ? layer.below - noiseAt(x, y) : noiseAt(x, y) - layer.above) : -1),
    })),
    ...(config.trail?.tiles ? [{
      tiles: config.trail.tiles, step: 2,
      skip: (x0, y0, width, height) => !trailNear(x0, y0, width, height),
      level: (x, y) => (offPad(x, y) ? (TILE * (config.trail.width ?? 0.85) - trailDistance(x, y)) / TILE + wobble(x, y) * 0.25 : -1),
    }] : []),
    ...sites.map((site) => {
      const template = config.sites[site.key];
      const reach = (template.radius + 1) * TILE;
      return {
        tiles: template.floor, step: 2,
        bounds: { x0: site.x - reach, y0: site.y - reach, x1: site.x + reach, y1: site.y + reach },
        level: (x, y) => (offPad(x, y) ? (template.radius * TILE - Math.hypot(x - site.x, y - site.y)) / TILE + wobble(x, y) : -1),
      };
    }),
    {
      tiles: config.edgeTiles,
      skip: (x0, y0, width, height) => x0 > edgeReach && y0 > edgeReach && x0 + width < fullCols * TILE - edgeReach && y0 + height < fullRows * TILE - edgeReach,
      level: (x, y) => (edgeDepth(x, y) - insetOf(x, y)) / TILE,
    },
  ];

  return { cols, rows, tiles, props, decals, lights, searchlights: [], colliders, overlays };
}
