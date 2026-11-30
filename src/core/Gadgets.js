// Dispositivos de combate: aprimoramentos que agem sozinhos ao lado da arma
// (granada de gravidade, campo de pulso, chuva orbital, onda de choque, laser,
// arco elétrico, lâmina de plasma, torreta, minas e drone de reparo).
// O anfitrião simula; o convidado recebe objetos e efeitos para desenhar.
import { toWireList } from "../net/wire.js";

const TAU = Math.PI * 2;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const byDistance = (from) => (a, b) => distance(a, from) - distance(b, from);
const GIANTS = new Set(["boss", "crawler", "bloater"]);
const MAX_EFFECTS = 48;

// Cor de cada dispositivo: [principal, núcleo].
const COLORS = Object.freeze({
  grenade: ["#a27bff", "#efe4ff"],
  pulse: ["#5ef2d0", "#e0fff7"],
  orbital: ["#ff9a4d", "#ffe4c8"],
  nova: ["#8fb8ff", "#e8f0ff"],
  laser: ["#ff5a6e", "#ffe0e6"],
  arc: ["#7fd8ff", "#e8f9ff"],
  blade: ["#ff5ad1", "#ffe3f6"],
  turret: ["#9ce86b", "#efffe0"],
  mines: ["#ffcf4d", "#fff3c8"],
  drone: ["#7dffb0", "#e6fff0"],
});

// Números de cada dispositivo por nível (r = 1 a 3).
export const GADGET_RULES = Object.freeze({
  grenade: { interval: 6, range: 320, radius: (r) => 100 + 15 * (r - 1), tick: 2, implode: 10 },
  pulse: { interval: 1.5, radius: (r) => 120 + 15 * (r - 1), damage: (r) => 2 + 1.5 * (r - 1) },
  orbital: { interval: 5, range: 380, marks: (r) => 2 + r, damage: 9, area: 65, delay: 0.8 },
  nova: { interval: (r) => 5 - 0.5 * (r - 1), radius: 150, damage: (r) => 4 + 2 * (r - 1), knock: 70 },
  laser: { range: 260, dps: (r) => 3 + 2 * (r - 1) },
  arc: { interval: 2.5, range: 260, jumps: (r) => 3 + r, damage: 4, falloff: 0.8 },
  blade: { interval: 2.2, range: 110, arc: 140, damage: (r) => 5 + 2 * (r - 1) },
  turret: { interval: 10, max: (r) => Math.min(2, r), life: 8, rate: 0.6, range: 280, damage: 2 },
  mines: { cooldown: 1.2, step: 40, max: (r) => 4 + 2 * (r - 1), damage: 6, area: 70, life: 25 },
  drone: { interval: 4, range: 240, heal: (r) => 0.03 + 0.01 * (r - 1), shield: 4 },
});

export class Gadgets {
  // Coisas no mapa: granadas, poços, marcas, torretas, minas e ondas atrasadas.
  objects = [];
  // Efeitos rápidos (pulsos, cortes, explosões, raios, feixes, curas).
  effects = [];
  #timers = {};
  #lastPos = null;
  #trail = 0;
  owner;

  constructor(owner = "host") { this.owner = owner; }

  reset() {
    this.objects = [];
    this.effects = [];
    this.#timers = {};
    this.#lastPos = null;
    this.#trail = 0;
  }

  #effect(data) {
    this.effects.push({ age: 0, ...data });
    if (this.effects.length > MAX_EFFECTS) this.effects.splice(0, this.effects.length - MAX_EFFECTS);
  }

  // Quanto falta para cada dispositivo agir (começa pronto para agir logo).
  #ready(key, deltaTime, interval) {
    this.#timers[key] = (this.#timers[key] ?? Math.min(1, interval)) - deltaTime;
    return this.#timers[key] <= 0;
  }

  #reset(key, interval) { this.#timers[key] = interval; }

  // context: { player, targets, obstacles, ranks, scale, elec, hurt(enemy, amount), squad }
  update(deltaTime, context) {
    const { player, ranks } = context;
    for (const effect of this.effects) effect.age += deltaTime;
    this.effects = this.effects.filter((effect) => effect.age < effect.duration);
    const moved = this.#lastPos && player ? distance(player, this.#lastPos) : 0;
    if (player) this.#lastPos = { x: player.x, y: player.y };
    this.#updateObjects(deltaTime, context);
    if (!player || player.health <= 0 || player.inVehicle) return;
    const targets = context.targets.filter((enemy) => !enemy.dead && !enemy.removed && !enemy.isAlly && !enemy.exploding);
    const ctx = { ...context, targets };
    if (ranks.grenade > 0) this.#grenade(deltaTime, ctx);
    if (ranks.pulse > 0) this.#pulse(deltaTime, ctx);
    if (ranks.orbital > 0) this.#orbital(deltaTime, ctx);
    if (ranks.nova > 0) this.#nova(deltaTime, ctx);
    if (ranks.laser > 0) this.#laser(deltaTime, ctx);
    if (ranks.arc > 0) this.#arc(deltaTime, ctx);
    if (ranks.blade > 0) this.#blade(deltaTime, ctx);
    if (ranks.turret > 0) this.#turret(deltaTime, ctx);
    if (ranks.mines > 0) this.#mines(deltaTime, ctx, moved);
    if (ranks.drone > 0) this.#drone(deltaTime, ctx);
  }

  #visible(context, from, enemy, range) {
    return distance(from, enemy) <= range + (enemy.radius ?? 0) && (!context.obstacles || context.obstacles.lineClear(from, enemy, 2));
  }

  #nearest(context, from, range) {
    return context.targets.filter((enemy) => this.#visible(context, from, enemy, range)).sort(byDistance(from))[0] ?? null;
  }

  // Explosão em área (amount já com a escala de dano).
  #blast(context, x, y, radius, amount, { knock = 0, stun = 0, type = "blast", color = "orbital", skip = null } = {}) {
    this.#effect({ type, x, y, range: radius, duration: 0.45, color });
    const hits = [];
    for (const enemy of context.targets) {
      if (enemy.dead || skip?.has(enemy)) continue;
      const dx = enemy.x - x; const dy = enemy.y - y; const d = Math.hypot(dx, dy);
      if (d > radius + enemy.radius) continue;
      hits.push(enemy);
      context.hurt(enemy, amount);
      if (stun > 0) enemy.applyStun?.(stun);
      if (knock > 0 && d > 0.001 && enemy.type !== "boss") {
        const push = knock * (GIANTS.has(enemy.type) ? 0.3 : 1);
        enemy.x += dx / d * push; enemy.y += dy / d * push;
      }
    }
    return hits;
  }

  // ---------- Cada dispositivo ----------

  // Granada de Gravidade: lança no maior grupo por perto e abre um poço.
  #grenade(deltaTime, context) {
    const rules = GADGET_RULES.grenade;
    if (!this.#ready("grenade", deltaTime, rules.interval)) return;
    const { player, ranks, scale } = context;
    const near = context.targets.filter((enemy) => this.#visible(context, player, enemy, rules.range));
    if (!near.length) { this.#timers.grenade = 0.3; return; }
    const crowd = (enemy) => near.filter((other) => distance(other, enemy) <= 90).length;
    const target = near.reduce((best, enemy) => (!best || crowd(enemy) > crowd(best) ? enemy : best), null);
    this.#reset("grenade", rules.interval);
    this.objects.push({
      kind: "grenade", sx: player.x, sy: player.y - 10, x: player.x, y: player.y, tx: target.x, ty: target.y, flight: 0.45, age: 0,
      r: rules.radius(ranks.grenade), life: 1.6, pull: 240, damage: rules.tick * scale,
      nova: ranks.grenade >= 3 ? rules.implode * scale : 0,
    });
  }

  // Campo de Pulso: pulso elétrico em volta que fere e afasta.
  #pulse(deltaTime, context) {
    const rules = GADGET_RULES.pulse;
    if (!this.#ready("pulse", deltaTime, rules.interval)) return;
    const { player, ranks, scale, elec = 1 } = context;
    const radius = rules.radius(ranks.pulse);
    const inside = context.targets.filter((enemy) => distance(enemy, player) <= radius + enemy.radius);
    if (!inside.length) { this.#timers.pulse = 0.2; return; }
    this.#reset("pulse", rules.interval);
    for (const enemy of inside) {
      const d = distance(enemy, player);
      context.hurt(enemy, rules.damage(ranks.pulse) * scale * elec);
      if (d > 0.001 && !GIANTS.has(enemy.type)) {
        enemy.x += (enemy.x - player.x) / d * 18; enemy.y += (enemy.y - player.y) / d * 18;
      }
    }
    this.#effect({ type: "pulse", x: player.x, y: player.y, range: radius, duration: 0.4, color: "pulse" });
  }

  // Chuva Orbital: marca o chão nos inimigos; o bombardeio cai depois.
  #orbital(deltaTime, context) {
    const rules = GADGET_RULES.orbital;
    if (!this.#ready("orbital", deltaTime, rules.interval)) return;
    const { player, ranks, scale } = context;
    const near = context.targets.filter((enemy) => distance(enemy, player) <= rules.range).sort(byDistance(player));
    if (!near.length) { this.#timers.orbital = 0.3; return; }
    this.#reset("orbital", rules.interval);
    const spots = [];
    for (const enemy of near) {
      if (spots.length >= rules.marks(ranks.orbital)) break;
      if (spots.every((spot) => distance(spot, enemy) > rules.area)) spots.push({ x: enemy.x, y: enemy.y });
    }
    spots.forEach((spot, index) => this.objects.push({
      kind: "mark", x: spot.x, y: spot.y, r: rules.area, delay: rules.delay + index * 0.12, age: 0, damage: rules.damage * scale,
    }));
  }

  // Onda de Choque: anel em volta que fere e empurra para longe.
  #nova(deltaTime, context) {
    const rules = GADGET_RULES.nova;
    const interval = rules.interval(context.ranks.nova);
    if (!this.#ready("nova", deltaTime, interval)) return;
    const { player, ranks, scale } = context;
    if (!context.targets.some((enemy) => distance(enemy, player) <= rules.radius + enemy.radius)) { this.#timers.nova = 0.2; return; }
    this.#reset("nova", interval);
    this.#blast(context, player.x, player.y, rules.radius, rules.damage(ranks.nova) * scale, {
      knock: rules.knock, stun: ranks.nova >= 3 ? 0.4 : 0, type: "nova", color: "nova",
    });
  }

  // Laser Contínuo: feixe ligado no inimigo mais próximo.
  #laser(deltaTime, context) {
    const rules = GADGET_RULES.laser;
    if (!this.#ready("laser", deltaTime, 0.2)) return;
    const { player, ranks, scale, elec = 1 } = context;
    const target = this.#nearest(context, player, rules.range);
    if (!target) { this.#timers.laser = 0.1; return; }
    this.#reset("laser", 0.2);
    const angle = Math.atan2(target.y - player.y, target.x - player.x);
    const amount = rules.dps(ranks.laser) * 0.2 * scale * elec;
    let end = distance(target, player);
    // No nível 3 o feixe atravessa todos na linha.
    if (ranks.laser >= 3) {
      end = rules.range;
      const dx = Math.cos(angle); const dy = Math.sin(angle);
      for (const enemy of context.targets) {
        const px = enemy.x - player.x; const py = enemy.y - player.y;
        const t = px * dx + py * dy;
        if (t < 0 || t > rules.range + enemy.radius || Math.abs(px * dy - py * dx) > enemy.radius + 4) continue;
        context.hurt(enemy, amount);
      }
    } else context.hurt(target, amount);
    this.#effect({
      type: "beam", x1: player.x + Math.cos(angle) * 18, y1: player.y - 14 + Math.sin(angle) * 18,
      x2: player.x + Math.cos(angle) * end, y2: player.y + Math.sin(angle) * end, duration: 0.24, color: "laser", w: 3 + ranks.laser,
    });
  }

  // Arco Elétrico: raio que salta de inimigo em inimigo.
  #arc(deltaTime, context) {
    const rules = GADGET_RULES.arc;
    if (!this.#ready("arc", deltaTime, rules.interval)) return;
    const { player, ranks, scale, elec = 1 } = context;
    const first = this.#nearest(context, player, rules.range);
    if (!first) { this.#timers.arc = 0.2; return; }
    this.#reset("arc", rules.interval);
    const hit = new Set();
    const segments = [[player.x, player.y - 16, first.x, first.y]];
    let current = first; let damage = rules.damage * scale * elec;
    for (let jump = 0; jump < rules.jumps(ranks.arc) && current; jump += 1) {
      hit.add(current);
      context.hurt(current, damage);
      if (ranks.arc >= 3) current.applyStun?.(0.2);
      damage *= rules.falloff;
      const next = context.targets
        .filter((enemy) => !hit.has(enemy) && distance(enemy, current) <= 140)
        .sort(byDistance(current))[0];
      if (next) segments.push([current.x, current.y, next.x, next.y]);
      current = next;
    }
    this.#effect({ type: "chain", segments, duration: 0.25, color: "arc" });
  }

  // Lâmina de Plasma: corte em arco na frente (e atrás no nível 3).
  #blade(deltaTime, context) {
    const rules = GADGET_RULES.blade;
    if (!this.#ready("blade", deltaTime, rules.interval)) return;
    const { player, ranks, scale } = context;
    const near = context.targets.filter((enemy) => distance(enemy, player) <= rules.range + enemy.radius);
    if (!near.length) { this.#timers.blade = 0.15; return; }
    this.#reset("blade", rules.interval);
    const facing = Number.isFinite(player.facingAngle) ? player.facingAngle : 0;
    // Corta para o lado onde está o inimigo mais perto.
    const closest = near.sort(byDistance(player))[0];
    const forward = closest ? Math.atan2(closest.y - player.y, closest.x - player.x) : facing;
    const half = (rules.arc / 2) * (Math.PI / 180);
    const swings = ranks.blade >= 3 ? [forward, forward + Math.PI] : [forward];
    const hit = new Set();
    for (const swing of swings) {
      this.#effect({ type: "slash", x: player.x, y: player.y, angle: swing, half, range: rules.range, duration: 0.26, color: "blade" });
      for (const enemy of near) {
        if (hit.has(enemy)) continue;
        const delta = Math.abs(Math.atan2(Math.sin(Math.atan2(enemy.y - player.y, enemy.x - player.x) - swing), Math.cos(Math.atan2(enemy.y - player.y, enemy.x - player.x) - swing)));
        if (delta > half + 0.2) continue;
        hit.add(enemy);
        context.hurt(enemy, rules.damage(ranks.blade) * scale);
        const d = distance(enemy, player);
        if (d > 0.001 && enemy.type !== "boss") {
          enemy.x += (enemy.x - player.x) / d * 22; enemy.y += (enemy.y - player.y) / d * 22;
        }
      }
    }
  }

  // Torreta Portátil: monta perto quando há inimigos e atira sozinha.
  #turret(deltaTime, context) {
    const rules = GADGET_RULES.turret;
    if (!this.#ready("turret", deltaTime, rules.interval)) return;
    const { player, ranks } = context;
    const nearest = this.#nearest(context, player, rules.range + 140);
    if (!nearest) { this.#timers.turret = 0.3; return; }
    this.#reset("turret", rules.interval);
    const turrets = this.objects.filter((item) => item.kind === "turret");
    for (let i = 0; i <= turrets.length - rules.max(ranks.turret); i += 1) turrets[i].done = true;
    this.objects = this.objects.filter((item) => !item.done);
    const side = Math.atan2(nearest.y - player.y, nearest.x - player.x) + (Math.random() - 0.5) * 1.6;
    const x = player.x + Math.cos(side) * 44; const y = player.y + Math.sin(side) * 44;
    this.objects.push({ kind: "turret", x, y, age: 0, life: rules.life, cd: 0.3, angle: side, shots: ranks.turret >= 3 ? 2 : 1 });
    this.#effect({ type: "pulse", x, y, range: 30, duration: 0.3, color: "turret" });
  }

  // Mina de Proximidade: solta minas enquanto você anda.
  #mines(deltaTime, context, moved) {
    const rules = GADGET_RULES.mines;
    const { player, ranks, scale } = context;
    if (moved > 12 * deltaTime) this.#trail += moved;
    this.#timers.mines = (this.#timers.mines ?? 0) - deltaTime;
    if (this.#timers.mines > 0 || this.#trail < rules.step) return;
    this.#timers.mines = rules.cooldown;
    this.#trail = 0;
    const mines = this.objects.filter((item) => item.kind === "mine");
    for (let i = 0; i <= mines.length - rules.max(ranks.mines); i += 1) mines[i].done = true;
    this.objects = this.objects.filter((item) => !item.done);
    this.objects.push({
      kind: "mine", x: player.x, y: player.y + 8, r: rules.area, age: 0, life: rules.life,
      damage: rules.damage * scale, frag: ranks.mines >= 3,
    });
  }

  // Drone de Reparo: cura quem estiver mais ferido por perto.
  #drone(deltaTime, context) {
    const rules = GADGET_RULES.drone;
    if (!this.#ready("drone", deltaTime, rules.interval)) return;
    const { player, ranks } = context;
    const squad = (Array.isArray(context.squad) && context.squad.length ? context.squad : [player])
      .filter((ally) => ally && ally.health > 0 && ally.health < ally.maxHealth && distance(ally, player) <= rules.range)
      .sort((a, b) => a.health / a.maxHealth - b.health / b.maxHealth);
    if (!squad.length) { this.#timers.drone = 0.3; return; }
    this.#reset("drone", rules.interval);
    const ally = squad[0];
    const before = ally.health;
    ally.heal(ally.maxHealth * rules.heal(ranks.drone));
    if (ranks.drone >= 3 && (ally.shield ?? 0) < 15) ally.addShield?.(Math.min(rules.shield, 15 - (ally.shield ?? 0)));
    const from = Gadgets.dronePosition(player);
    this.#effect({
      type: "repair", x1: from.x, y1: from.y, x2: ally.x, y2: ally.y, x: ally.x, y: ally.y - 34,
      amount: Math.round((ally.health - before) * 10) / 10, duration: 0.8, color: "drone",
    });
  }

  static dronePosition(player, time = performance.now() / 1000) {
    const t = time * 2.2;
    return { x: player.x + Math.cos(t) * 30, y: player.y - 52 + Math.sin(t) * 5 };
  }

  // Granadas viram poços, marcas viram bombardeio, minas e torretas agem.
  #updateObjects(deltaTime, context) {
    if (!this.objects.length) return;
    const targets = context.targets.filter((enemy) => !enemy.dead && !enemy.removed && !enemy.isAlly);
    const ctx = { ...context, targets };
    for (const item of this.objects) {
      item.age += deltaTime;
      if (item.kind === "grenade") {
        const progress = Math.min(1, item.age / item.flight);
        item.x = item.sx + (item.tx - item.sx) * progress;
        item.y = item.sy + (item.ty - item.sy) * progress;
        if (progress >= 1) {
          Object.assign(item, { kind: "well", x: item.tx, y: item.ty, age: 0, tick: 0 });
          this.#effect({ type: "pulse", x: item.x, y: item.y, range: item.r, duration: 0.3, color: "grenade" });
        }
      } else if (item.kind === "well") {
        for (const enemy of targets) {
          const dx = item.x - enemy.x; const dy = item.y - enemy.y; const d = Math.hypot(dx, dy);
          if (d > item.r * 1.4 + enemy.radius || d < 6) continue;
          const resist = enemy.type === "boss" ? 0.15 : GIANTS.has(enemy.type) ? 0.35 : 1;
          const step = Math.min(d - 5, item.pull * resist * deltaTime);
          enemy.x += dx / d * step; enemy.y += dy / d * step;
        }
        item.tick -= deltaTime;
        if (item.tick <= 0) {
          item.tick = 0.4;
          for (const enemy of targets) if (distance(enemy, item) <= item.r + enemy.radius) context.hurt(enemy, item.damage);
        }
        if (item.age >= item.life) {
          item.done = true;
          if (item.nova > 0) this.#blast(ctx, item.x, item.y, item.r * 1.1, item.nova, { type: "implode", color: "grenade" });
        }
      } else if (item.kind === "mark") {
        if (item.age >= item.delay) {
          item.done = true;
          this.#blast(ctx, item.x, item.y, item.r, item.damage, { type: "blast", color: "orbital" });
        }
      } else if (item.kind === "mine") {
        if (item.age >= item.life) { item.done = true; continue; }
        if (item.age < 0.4) continue;
        if (!targets.some((enemy) => distance(enemy, item) <= 32 + enemy.radius)) continue;
        item.done = true;
        const hit = new Set(this.#blast(ctx, item.x, item.y, item.r, item.damage, { type: "blast", color: "mines" }));
        // Nível 3: estilhaços ferem mais longe.
        if (item.frag) this.#blast(ctx, item.x, item.y, item.r * 2, item.damage * 0.4, { type: "fragments", color: "mines", skip: hit });
      } else if (item.kind === "turret") {
        if (item.age >= item.life) { item.done = true; continue; }
        item.cd -= deltaTime;
        if (item.cd > 0) continue;
        const rules = GADGET_RULES.turret;
        const aims = targets
          .filter((enemy) => this.#visible(ctx, item, enemy, rules.range))
          .sort(byDistance(item))
          .slice(0, item.shots);
        if (!aims.length) { item.cd = 0.15; continue; }
        item.cd = rules.rate;
        item.angle = Math.atan2(aims[0].y - item.y, aims[0].x - item.x);
        for (const enemy of aims) {
          context.hurt(enemy, rules.damage * context.scale);
          this.#effect({
            type: "tracer", x1: item.x + Math.cos(item.angle) * 17, y1: item.y - 8 + Math.sin(item.angle) * 17,
            x2: enemy.x, y2: enemy.y, duration: 0.12, color: "turret",
          });
        }
      }
    }
    this.objects = this.objects.filter((item) => !item.done);
  }

  // ---------- Rede ----------

  get netState() {
    return { o: toWireList(this.objects), e: toWireList(this.effects) };
  }

  applyNetState(state) {
    if (!state) return;
    this.objects = Array.isArray(state.o) ? state.o : [];
    this.effects = Array.isArray(state.e) ? state.e : [];
  }

  advanceNet(deltaTime) {
    for (const item of this.objects) item.age = (item.age ?? 0) + deltaTime;
    for (const effect of this.effects) effect.age = (effect.age ?? 0) + deltaTime;
    this.effects = this.effects.filter((effect) => effect.age < effect.duration);
  }

  // ---------- Desenho ----------

  // ranks: para desenhar o que fica com o operador (anel do campo e o drone).
  render(ctx, player, ranks = {}) {
    const time = performance.now() / 1000;
    if (player && player.health > 0 && !player.inVehicle) {
      if (ranks.pulse > 0) this.#renderField(ctx, player, GADGET_RULES.pulse.radius(ranks.pulse), time);
      if (ranks.drone > 0) this.#renderDrone(ctx, player, time);
    }
    for (const item of this.objects) this.#renderObject(ctx, item, time);
    for (const effect of this.effects) this.#renderEffect(ctx, effect);
  }

  #renderField(ctx, player, radius, time) {
    const [color] = COLORS.pulse;
    ctx.save();
    const gradient = ctx.createRadialGradient(player.x, player.y, radius * 0.55, player.x, player.y, radius);
    gradient.addColorStop(0, "rgba(0,0,0,0)");
    gradient.addColorStop(1, `${color}24`);
    ctx.fillStyle = gradient;
    ctx.beginPath(); ctx.arc(player.x, player.y, radius, 0, TAU); ctx.fill();
    ctx.strokeStyle = color; ctx.globalAlpha = 0.45; ctx.lineWidth = 1.5; ctx.setLineDash([12, 10]);
    ctx.beginPath(); ctx.arc(player.x, player.y, radius, time * 0.8, time * 0.8 + TAU); ctx.stroke();
    ctx.restore();
  }

  #renderDrone(ctx, player, time) {
    const [color] = COLORS.drone;
    const { x, y } = Gadgets.dronePosition(player, time);
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.22)"; ctx.beginPath(); ctx.ellipse(x, player.y + 14, 8, 3, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = "#8fa3ad"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x - 13, y - 5); ctx.lineTo(x + 13, y - 5); ctx.stroke();
    ctx.strokeStyle = "#e6f6ee"; ctx.lineWidth = 1.5; ctx.globalAlpha = 0.75;
    const spin = Math.abs(Math.cos(time * 40)) * 6 + 2;
    for (const side of [-1, 1]) { ctx.beginPath(); ctx.moveTo(x + side * 13 - spin, y - 7); ctx.lineTo(x + side * 13 + spin, y - 7); ctx.stroke(); }
    ctx.globalAlpha = 1; ctx.fillStyle = "#26323a"; ctx.strokeStyle = color; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(x, y, 10, 6.5, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.shadowColor = color; ctx.shadowBlur = 12; ctx.fillStyle = color;
    ctx.fillRect(x - 1.2, y - 3.6, 2.4, 7.2); ctx.fillRect(x - 3.6, y - 1.2, 7.2, 2.4);
    ctx.restore();
  }

  #renderObject(ctx, item, time) {
    ctx.save();
    if (item.kind === "grenade") {
      const [color, core] = COLORS.grenade;
      const progress = Math.min(1, item.age / (item.flight || 0.45));
      const x = item.sx + (item.tx - item.sx) * progress;
      const y = item.sy + (item.ty - item.sy) * progress;
      const lift = Math.sin(progress * Math.PI) * 46;
      ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(x, y + 4, 6, 3, 0, 0, TAU); ctx.fill();
      ctx.shadowColor = color; ctx.shadowBlur = 16; ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(x, y - lift, 6, 0, TAU); ctx.fill();
      ctx.fillStyle = core; ctx.beginPath(); ctx.arc(x, y - lift, 2.5, 0, TAU); ctx.fill();
    } else if (item.kind === "well") {
      const [color, core] = COLORS.grenade;
      const life = Math.max(0.01, item.life || 1.6);
      const fade = Math.max(0, Math.min(1, (life - item.age) / 0.25, item.age / 0.12));
      const r = item.r * (0.92 + 0.08 * Math.sin(item.age * 9));
      ctx.globalAlpha = fade;
      const gradient = ctx.createRadialGradient(item.x, item.y, r * 0.1, item.x, item.y, r);
      gradient.addColorStop(0, "rgba(8,4,22,0.85)"); gradient.addColorStop(0.35, "rgba(30,12,60,0.45)"); gradient.addColorStop(1, "rgba(30,12,60,0)");
      ctx.fillStyle = gradient; ctx.beginPath(); ctx.arc(item.x, item.y, r, 0, TAU); ctx.fill();
      ctx.strokeStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 14; ctx.lineWidth = 2.5;
      for (let arm = 0; arm < 3; arm += 1) {
        const start = item.age * 5 + arm * (TAU / 3);
        ctx.beginPath(); ctx.arc(item.x, item.y, r * (0.35 + 0.18 * arm), start, start + 1.4); ctx.stroke();
      }
      ctx.fillStyle = core; ctx.beginPath(); ctx.arc(item.x, item.y, 4, 0, TAU); ctx.fill();
    } else if (item.kind === "mark") {
      const [color, core] = COLORS.orbital;
      const progress = Math.min(1, item.age / Math.max(0.05, item.delay));
      ctx.strokeStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 10; ctx.lineWidth = 2;
      ctx.globalAlpha = 0.5 + 0.4 * progress; ctx.setLineDash([5, 6]);
      ctx.beginPath(); ctx.arc(item.x, item.y, item.r, item.age * 1.5, item.age * 1.5 + TAU); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = color; ctx.globalAlpha = 0.12 + 0.22 * progress;
      ctx.beginPath(); ctx.arc(item.x, item.y, item.r * progress, 0, TAU); ctx.fill();
      if (progress > 0.55) {
        const beam = (progress - 0.55) / 0.45;
        ctx.globalAlpha = 0.25 + 0.6 * beam; ctx.fillStyle = core;
        const w = 3 + beam * 9;
        ctx.fillRect(item.x - w / 2, item.y - 420, w, 420);
      }
    } else if (item.kind === "mine") {
      const [color] = COLORS.mines;
      const armed = item.age >= 0.4;
      const blink = armed ? 0.5 + 0.5 * Math.sin(item.age * 7) : 0.2;
      ctx.translate(item.x, item.y);
      ctx.fillStyle = "#20252e"; ctx.strokeStyle = color; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(7, 0); ctx.lineTo(0, 7); ctx.lineTo(-7, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.shadowColor = color; ctx.shadowBlur = 10 * blink; ctx.fillStyle = color; ctx.globalAlpha = 0.35 + 0.65 * blink;
      ctx.beginPath(); ctx.arc(0, 0, 2.6, 0, TAU); ctx.fill();
    } else if (item.kind === "turret") {
      const [color] = COLORS.turret;
      const left = Math.max(0, 1 - item.age / Math.max(0.1, item.life));
      ctx.translate(item.x, item.y);
      ctx.fillStyle = "rgba(0,0,0,0.3)"; ctx.beginPath(); ctx.ellipse(0, 8, 16, 6, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = "#566573"; ctx.lineWidth = 2.5;
      for (const leg of [-1, 0, 1]) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(leg * 13, 9 - Math.abs(leg) * 2); ctx.stroke(); }
      ctx.fillStyle = "#1c2430"; ctx.strokeStyle = color; ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 6; i += 1) { const a = i * (TAU / 6) + Math.PI / 6; ctx.lineTo(Math.cos(a) * 12, Math.sin(a) * 9 - 4); }
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.save(); ctx.translate(0, -8); ctx.rotate(item.angle ?? 0);
      ctx.fillStyle = "#2e3a4a"; ctx.fillRect(-5, -5, 10, 10);
      ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 8; ctx.fillRect(3, -2.2, 15, 4.4);
      ctx.restore();
      ctx.strokeStyle = color; ctx.globalAlpha = 0.7; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, -2, 19, -Math.PI / 2, -Math.PI / 2 + TAU * left); ctx.stroke();
    }
    ctx.restore();
    void time;
  }

  #renderEffect(ctx, effect) {
    const [color, core] = COLORS[effect.color] ?? COLORS.orbital;
    const fade = Math.max(0, 1 - effect.age / effect.duration);
    const t = 1 - fade;
    ctx.save();
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 14;
    if (effect.type === "pulse") {
      ctx.globalAlpha = 0.8 * fade; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(effect.x, effect.y, effect.range * (0.55 + 0.45 * t), 0, TAU); ctx.stroke();
      ctx.globalAlpha = 0.12 * fade;
      ctx.beginPath(); ctx.arc(effect.x, effect.y, effect.range * (0.55 + 0.45 * t), 0, TAU); ctx.fill();
    } else if (effect.type === "nova") {
      ctx.globalAlpha = fade; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(effect.x, effect.y, effect.range * (0.3 + 0.7 * t), 0, TAU); ctx.stroke();
      ctx.globalAlpha = fade * 0.2;
      ctx.beginPath(); ctx.arc(effect.x, effect.y, effect.range * (0.3 + 0.7 * t), 0, TAU); ctx.fill();
    } else if (effect.type === "blast") {
      ctx.globalAlpha = 0.35 * fade;
      ctx.beginPath(); ctx.arc(effect.x, effect.y, effect.range * (0.5 + 0.5 * t), 0, TAU); ctx.fill();
      ctx.globalAlpha = fade; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(effect.x, effect.y, effect.range * (0.5 + 0.5 * t), 0, TAU); ctx.stroke();
      ctx.fillStyle = core; ctx.globalAlpha = Math.max(0, 1 - t * 2.5);
      ctx.beginPath(); ctx.arc(effect.x, effect.y, effect.range * 0.45, 0, TAU); ctx.fill();
    } else if (effect.type === "implode") {
      ctx.globalAlpha = fade; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(effect.x, effect.y, Math.max(2, effect.range * (1.2 - t)), 0, TAU); ctx.stroke();
      ctx.fillStyle = core; ctx.globalAlpha = t > 0.6 ? (1 - t) * 2.5 : 0;
      ctx.beginPath(); ctx.arc(effect.x, effect.y, effect.range * 0.6, 0, TAU); ctx.fill();
    } else if (effect.type === "fragments") {
      ctx.globalAlpha = fade; ctx.lineWidth = 2; ctx.strokeStyle = core;
      for (let i = 0; i < 10; i += 1) {
        const a = i * (TAU / 10) + 0.3;
        const d1 = effect.range * (0.3 + 0.6 * t); const d2 = d1 + 10;
        ctx.beginPath(); ctx.moveTo(effect.x + Math.cos(a) * d1, effect.y + Math.sin(a) * d1);
        ctx.lineTo(effect.x + Math.cos(a) * d2, effect.y + Math.sin(a) * d2); ctx.stroke();
      }
    } else if (effect.type === "beam") {
      const width = effect.w ?? 4;
      ctx.lineCap = "round";
      ctx.globalAlpha = 0.3 * fade; ctx.lineWidth = width * 2.2;
      ctx.beginPath(); ctx.moveTo(effect.x1, effect.y1); ctx.lineTo(effect.x2, effect.y2); ctx.stroke();
      ctx.globalAlpha = 0.9 * fade; ctx.lineWidth = width;
      ctx.beginPath(); ctx.moveTo(effect.x1, effect.y1); ctx.lineTo(effect.x2, effect.y2); ctx.stroke();
      ctx.globalAlpha = fade; ctx.strokeStyle = core; ctx.lineWidth = Math.max(1.5, width * 0.35);
      ctx.beginPath(); ctx.moveTo(effect.x1, effect.y1); ctx.lineTo(effect.x2, effect.y2); ctx.stroke();
    } else if (effect.type === "chain") {
      ctx.globalAlpha = fade; ctx.lineWidth = 3;
      for (const [x1, y1, x2, y2] of effect.segments ?? []) {
        // Raio em zigue-zague entre os pontos.
        ctx.beginPath(); ctx.moveTo(x1, y1);
        for (let i = 1; i < 5; i += 1) {
          const k = i / 5;
          ctx.lineTo(x1 + (x2 - x1) * k + (Math.random() - 0.5) * 12, y1 + (y2 - y1) * k + (Math.random() - 0.5) * 12);
        }
        ctx.lineTo(x2, y2); ctx.stroke();
      }
      ctx.strokeStyle = core; ctx.lineWidth = 1;
      for (const [x1, y1, x2, y2] of effect.segments ?? []) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
    } else if (effect.type === "slash") {
      const half = effect.half ?? Math.PI / 3;
      const sweep = Math.min(1, t * 2.2);
      const start = effect.angle - half; const end = effect.angle - half + 2 * half * sweep;
      const outer = effect.range; const inner = effect.range * 0.45;
      ctx.globalAlpha = 0.55 * fade;
      ctx.beginPath(); ctx.arc(effect.x, effect.y, outer, start, end); ctx.arc(effect.x, effect.y, inner, end, start, true); ctx.closePath(); ctx.fill();
      ctx.globalAlpha = fade; ctx.strokeStyle = core; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(effect.x, effect.y, outer, start, end); ctx.stroke();
    } else if (effect.type === "tracer") {
      ctx.globalAlpha = fade; ctx.lineWidth = 2; ctx.strokeStyle = core;
      ctx.beginPath(); ctx.moveTo(effect.x1, effect.y1); ctx.lineTo(effect.x2, effect.y2); ctx.stroke();
    } else if (effect.type === "repair") {
      if (t < 0.4) {
        ctx.globalAlpha = (1 - t / 0.4) * 0.9; ctx.lineWidth = 2.5; ctx.setLineDash([4, 5]);
        ctx.beginPath(); ctx.moveTo(effect.x1, effect.y1); ctx.lineTo(effect.x2, effect.y2); ctx.stroke();
        ctx.setLineDash([]);
      }
      if ((effect.amount ?? 0) > 0.05) {
        ctx.globalAlpha = fade; ctx.shadowBlur = 0;
        ctx.font = "bold 13px 'Press Start 2P', monospace"; ctx.textAlign = "center";
        ctx.fillStyle = "#0b1a10"; ctx.fillText(`+${effect.amount}`, effect.x + 1, effect.y - t * 18 + 1);
        ctx.fillStyle = "#7dffb0"; ctx.fillText(`+${effect.amount}`, effect.x, effect.y - t * 18);
      }
    }
    ctx.restore();
  }
}
