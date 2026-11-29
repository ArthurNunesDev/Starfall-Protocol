// Obstáculos sólidos do mapa: empurra operadores e inimigos para fora das
// estruturas, responde se há linha de visão entre dois pontos e mantém um
// mapa de rotas (flow field) para os inimigos contornarem os prédios.

const QUERY_CELL = 128;
const NAV_CELL = 32;
const NAV_CLEARANCE = 14;
const FLOW_INTERVAL = 0.25;
const UNREACHABLE = 0xffff;
const NEIGHBORS = Object.freeze([
  [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1],
]);

function segmentHitsBox(ax, ay, bx, by, box, pad) {
  // Teste de "laje" (slab) do segmento contra o retângulo expandido.
  const x0 = box.x0 - pad; const x1 = box.x1 + pad;
  const y0 = box.y0 - pad; const y1 = box.y1 + pad;
  const dx = bx - ax; const dy = by - ay;
  let t0 = 0; let t1 = 1;
  for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay - y0], [dy, y1 - ay]]) {
    if (p === 0) { if (q < 0) return false; continue; }
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
  }
  return true;
}

export class Obstacles {
  #boxes;
  #world;
  #buckets = new Map();
  #cols;
  #rows;
  #blocked;
  #distance;
  #queue;
  #flowTimer = Infinity;

  constructor(boxes, world) {
    this.#boxes = boxes;
    this.#world = world;
    for (const box of boxes) {
      for (const key of this.#keysFor(box.x0, box.y0, box.x1, box.y1)) {
        if (!this.#buckets.has(key)) this.#buckets.set(key, []);
        this.#buckets.get(key).push(box);
      }
    }
    this.#cols = Math.ceil(world.width / NAV_CELL);
    this.#rows = Math.ceil(world.height / NAV_CELL);
    this.#blocked = new Uint8Array(this.#cols * this.#rows);
    this.#distance = new Uint16Array(this.#cols * this.#rows).fill(UNREACHABLE);
    this.#queue = new Int32Array(this.#cols * this.#rows);
    for (const box of boxes) {
      const c0 = Math.max(0, Math.floor((box.x0 - NAV_CLEARANCE) / NAV_CELL));
      const c1 = Math.min(this.#cols - 1, Math.floor((box.x1 + NAV_CLEARANCE) / NAV_CELL));
      const r0 = Math.max(0, Math.floor((box.y0 - NAV_CLEARANCE) / NAV_CELL));
      const r1 = Math.min(this.#rows - 1, Math.floor((box.y1 + NAV_CLEARANCE) / NAV_CELL));
      for (let r = r0; r <= r1; r += 1) {
        for (let c = c0; c <= c1; c += 1) {
          const cx = (c + 0.5) * NAV_CELL; const cy = (r + 0.5) * NAV_CELL;
          if (cx > box.x0 - NAV_CLEARANCE && cx < box.x1 + NAV_CLEARANCE && cy > box.y0 - NAV_CLEARANCE && cy < box.y1 + NAV_CLEARANCE) {
            this.#blocked[r * this.#cols + c] = 1;
          }
        }
      }
    }
  }

  get boxes() { return this.#boxes; }

  // Empurra um círculo para fora de qualquer estrutura (desliza ao longo das paredes).
  resolveCircle(entity, radius) {
    for (let pass = 0; pass < 3; pass += 1) {
      let moved = false;
      for (const box of this.#near(entity.x - radius, entity.y - radius, entity.x + radius, entity.y + radius)) {
        const nearestX = Math.max(box.x0, Math.min(entity.x, box.x1));
        const nearestY = Math.max(box.y0, Math.min(entity.y, box.y1));
        let dx = entity.x - nearestX;
        let dy = entity.y - nearestY;
        const distanceSquared = dx * dx + dy * dy;
        if (distanceSquared >= radius * radius) continue;
        if (distanceSquared > 0.0001) {
          const distance = Math.sqrt(distanceSquared);
          entity.x += (dx / distance) * (radius - distance);
          entity.y += (dy / distance) * (radius - distance);
        } else {
          // Centro dentro da caixa: sai pelo lado mais próximo.
          const exits = [
            [entity.x - box.x0 + radius, -1, 0], [box.x1 - entity.x + radius, 1, 0],
            [entity.y - box.y0 + radius, 0, -1], [box.y1 - entity.y + radius, 0, 1],
          ].sort((a, b) => a[0] - b[0]);
          const [amount, sx, sy] = exits[0];
          entity.x += sx * amount;
          entity.y += sy * amount;
          dx = sx; dy = sy;
        }
        moved = true;
      }
      entity.x = Math.max(radius, Math.min(this.#world.width - radius, entity.x));
      entity.y = Math.max(radius, Math.min(this.#world.height - radius, entity.y));
      if (!moved) break;
    }
    return entity;
  }

  pointBlocked(x, y) {
    return this.#near(x, y, x, y).some((box) => x > box.x0 && x < box.x1 && y > box.y0 && y < box.y1);
  }

  // Linha de visão entre dois pontos; "pad" engrossa a linha (largura do corpo).
  lineClear(a, b, pad = 0) {
    const x0 = Math.min(a.x, b.x) - pad; const x1 = Math.max(a.x, b.x) + pad;
    const y0 = Math.min(a.y, b.y) - pad; const y1 = Math.max(a.y, b.y) + pad;
    for (const box of this.#near(x0, y0, x1, y1)) {
      if (segmentHitsBox(a.x, a.y, b.x, b.y, box, pad)) return false;
    }
    return true;
  }

  // Último ponto livre na linha de "a" até "b" (para efeitos lançados que batem numa parede).
  lastClearPoint(a, b, step = 8) {
    if (this.lineClear(a, b)) return { x: b.x, y: b.y };
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.max(1, Math.ceil(length / step));
    let last = { x: a.x, y: a.y };
    for (let i = 1; i <= steps; i += 1) {
      const point = { x: a.x + ((b.x - a.x) * i) / steps, y: a.y + ((b.y - a.y) * i) / steps };
      if (this.pointBlocked(point.x, point.y)) break;
      last = point;
    }
    return last;
  }

  // Recalcula o mapa de rotas a partir dos operadores (busca em largura na grade).
  updateFlow(targets, deltaTime) {
    this.#flowTimer += deltaTime;
    if (this.#flowTimer < FLOW_INTERVAL) return;
    this.#flowTimer = 0;
    const distance = this.#distance;
    distance.fill(UNREACHABLE);
    let head = 0; let tail = 0;
    for (const target of targets) {
      const c = Math.floor(target.x / NAV_CELL); const r = Math.floor(target.y / NAV_CELL);
      if (c < 0 || r < 0 || c >= this.#cols || r >= this.#rows) continue;
      const index = r * this.#cols + c;
      if (distance[index] === 0) continue;
      distance[index] = 0;
      this.#queue[tail++] = index;
    }
    while (head < tail) {
      const index = this.#queue[head++];
      const c = index % this.#cols; const r = (index - c) / this.#cols;
      const next = distance[index] + 1;
      for (const [dc, dr] of NEIGHBORS) {
        const nc = c + dc; const nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= this.#cols || nr >= this.#rows) continue;
        const neighbor = nr * this.#cols + nc;
        if (this.#blocked[neighbor] || distance[neighbor] <= next) continue;
        // Diagonais só quando os dois lados estão livres (não corta quinas).
        if (dc && dr && (this.#blocked[r * this.#cols + nc] || this.#blocked[nr * this.#cols + c])) continue;
        distance[neighbor] = next;
        this.#queue[tail++] = neighbor;
      }
    }
  }

  // Um operador consegue chegar a pé até este ponto? (evita inimigos presos
  // em áreas fechadas). Antes do primeiro mapa de rotas, responde que sim.
  reachable(x, y) {
    if (!Number.isFinite(this.#flowTimer)) return true;
    const c = Math.floor(x / NAV_CELL); const r = Math.floor(y / NAV_CELL);
    if (c < 0 || r < 0 || c >= this.#cols || r >= this.#rows) return false;
    return this.#distance[r * this.#cols + c] !== UNREACHABLE;
  }

  // Direção de movimento para o inimigo: reta se o caminho está livre,
  // senão a célula vizinha mais próxima de um operador pelo mapa de rotas.
  steer(entity, target, radius) {
    if (this.lineClear(entity, target, radius * 0.85)) return null;
    const c = Math.floor(entity.x / NAV_CELL); const r = Math.floor(entity.y / NAV_CELL);
    let best = null;
    let bestDistance = UNREACHABLE;
    for (const [dc, dr] of NEIGHBORS) {
      const nc = c + dc; const nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= this.#cols || nr >= this.#rows) continue;
      const value = this.#distance[nr * this.#cols + nc];
      if (dc && dr && (this.#blocked[r * this.#cols + nc] || this.#blocked[nr * this.#cols + c])) continue;
      if (value < bestDistance) { bestDistance = value; best = [nc, nr]; }
    }
    if (!best) return null;
    const dx = (best[0] + 0.5) * NAV_CELL - entity.x;
    const dy = (best[1] + 0.5) * NAV_CELL - entity.y;
    const length = Math.hypot(dx, dy) || 1;
    return [dx / length, dy / length];
  }

  #keysFor(x0, y0, x1, y1) {
    const keys = [];
    for (let r = Math.max(0, Math.floor(y0 / QUERY_CELL)); r <= Math.max(0, Math.floor(y1 / QUERY_CELL)); r += 1) {
      for (let c = Math.max(0, Math.floor(x0 / QUERY_CELL)); c <= Math.max(0, Math.floor(x1 / QUERY_CELL)); c += 1) keys.push(c * 4096 + r);
    }
    return keys;
  }

  #near(x0, y0, x1, y1) {
    const found = new Set();
    for (const key of this.#keysFor(x0, y0, x1, y1)) for (const box of this.#buckets.get(key) ?? []) found.add(box);
    return [...found];
  }
}
