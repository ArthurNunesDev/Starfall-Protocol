// Organiza a partida em waves com começo, meio e fim:
//   anúncio (3 s) → combate (uma chuva de inimigos cai pelo mapa) → intervalo (6 s).
// A wave termina quando todos os inimigos dela são derrotados ou quando o tempo
// limite estoura; quem sobrar continua vivo na wave seguinte (a pressão acumula).
// A cada 5 waves vem um chefe, e essa wave só acaba quando ele cai.
//
// Dificuldade: a quantidade de inimigos cresce de forma exponencial (+12% por
// wave), com uma leva grande logo no começo e hordas que caem juntas num ponto.

export const MAX_WAVES = 100;
export const BOSS_EVERY = 5;
const INTRO_TIME = 3;
const BREAK_TIME = 6;
const TIME_LIMIT = 75;
// Crescimento por wave e tetos (os tetos protegem o desempenho).
const QUOTA_START = 26;
const QUOTA_GROWTH = 1.12;
const MAX_QUOTA = 420;
const ALIVE_START = 24;
const ALIVE_GROWTH = 1.09;
export const MAX_ALIVE = 150;
// Tempo em que o resto da wave (depois da leva de abertura) termina de cair.
const SPAWN_WINDOW = 42;

export const WAVE_PHASES = Object.freeze(["intro", "combat", "break"]);

// Novos tipos entram aos poucos; o peso define a chance de cada um aparecer.
// Com as waves bem maiores, o Spitter (que acerta de longe) começa com uma
// fatia menor e cresce aos poucos, para a wave 4 não virar um paredão de tiros.
const ENEMY_TABLE = Object.freeze([
  { type: "brute", from: 1, weight: () => 1 },
  { type: "spitter", from: 4, weight: (wave) => Math.min(0.45, 0.12 + (wave - 4) * 0.015) },
  { type: "crawler", from: 16, weight: (wave) => Math.min(0.3, 0.08 + (wave - 16) * 0.006) },
  { type: "bloater", from: 26, weight: (wave) => Math.min(0.2, 0.05 + (wave - 26) * 0.004) },
  // Inimigos novos, cada um a partir de uma wave (o Ácaro vem em bando).
  { type: "mite", from: 3, weight: (wave) => Math.min(0.13, 0.06 + (wave - 3) * 0.004) },
  { type: "sentinel", from: 7, weight: (wave) => Math.min(0.2, 0.07 + (wave - 7) * 0.005) },
  { type: "symbiote", from: 9, weight: (wave) => Math.min(0.1, 0.04 + (wave - 9) * 0.002) },
  { type: "mortar", from: 12, weight: (wave) => Math.min(0.14, 0.05 + (wave - 12) * 0.003) },
  { type: "stalker", from: 14, weight: (wave) => Math.min(0.14, 0.05 + (wave - 14) * 0.003) },
  { type: "slime", from: 18, weight: (wave) => Math.min(0.16, 0.06 + (wave - 18) * 0.003) },
]);

import { bossName } from "./bosses.js";

export function isBossWave(wave) { return wave % BOSS_EVERY === 0; }
export function bossNumber(wave) { return Math.floor(wave / BOSS_EVERY); }

// Cada wave de chefe traz um chefe diferente, com nome próprio (ver bosses.js).
export function bossTitle(wave) { return bossName(wave); }

// Tamanho e ritmo de cada wave.
//   quota: inimigos da wave · maxAlive: vivos ao mesmo tempo
//   opening: leva que cai assim que o combate começa
//   group/interval: o resto chega em grupos a cada "interval" segundos
//   hordeEvery/hordeSize: hordas que caem juntas num ponto do mapa
export function wavePlan(wave) {
  const n = Math.max(0, Math.floor(wave) - 1);
  const boss = isBossWave(wave);
  const base = Math.round(QUOTA_START * QUOTA_GROWTH ** n + n * 2);
  const quota = Math.min(MAX_QUOTA, boss ? Math.round(base * 0.6) : base);
  const maxAlive = Math.min(MAX_ALIVE, Math.round(ALIVE_START * ALIVE_GROWTH ** n + n));
  const opening = Math.min(maxAlive, Math.round(quota * 0.35));
  const group = Math.min(12, 2 + Math.floor(n / 3));
  const batches = Math.max(1, (quota - opening) / group);
  return {
    quota,
    maxAlive,
    opening,
    group,
    interval: Math.min(2.2, Math.max(0.3, SPAWN_WINDOW / batches)),
    hordeEvery: boss || wave < 2 ? 0 : Math.max(8, 17 - n * 0.25),
    hordeSize: Math.min(30, Math.round(7 * 1.07 ** n)),
    boss,
  };
}

export function pickEnemyType(wave, random = Math.random) {
  const options = ENEMY_TABLE.filter((entry) => wave >= entry.from).map((entry) => ({ type: entry.type, weight: entry.weight(wave) }));
  const total = options.reduce((sum, option) => sum + option.weight, 0);
  let roll = random() * total;
  for (const option of options) {
    roll -= option.weight;
    if (roll <= 0) return option.type;
  }
  return options[0].type;
}

export class WaveDirector {
  wave = 1;
  phase = "intro";
  timer = INTRO_TIME;
  spawned = 0;
  combatTime = 0;
  hordes = 0;
  #spawnTimer = 0;
  #hordeTimer = 0;
  #plan = wavePlan(1);

  get plan() { return this.#plan; }

  // Começa (ou recomeça, ao carregar uma partida salva) numa wave específica.
  begin(wave = 1) {
    this.wave = Math.max(1, Math.min(MAX_WAVES, Math.floor(wave) || 1));
    this.#plan = wavePlan(this.wave);
    this.phase = "intro";
    this.timer = INTRO_TIME;
    this.spawned = 0;
    this.combatTime = 0;
    this.#spawnTimer = 0;
    this.#hordeTimer = this.#plan.hordeEvery * 0.55;
  }

  // Avança o relógio e devolve o que o EnemyManager deve fazer neste quadro.
  // "alive" inclui os inimigos que ainda estão caindo do céu.
  update(deltaTime, { alive, bossAlive }) {
    const actions = { spawn: 0, horde: 0, spawnBoss: false, waveCleared: false, waveStarted: false };
    const plan = this.#plan;
    if (this.phase === "intro") {
      this.timer -= deltaTime;
      if (this.timer <= 0) {
        this.phase = "combat";
        this.combatTime = 0;
        this.#spawnTimer = plan.interval;
        actions.spawnBoss = plan.boss;
        // Leva de abertura: uma chuva de inimigos logo no primeiro segundo.
        const count = Math.min(plan.opening, plan.quota, Math.max(0, plan.maxAlive - alive));
        actions.spawn = count;
        this.spawned += count;
      }
      return actions;
    }
    if (this.phase === "combat") {
      this.combatTime += deltaTime;
      this.#spawnTimer -= deltaTime;
      let left = plan.quota - this.spawned;
      if (left > 0 && this.#spawnTimer <= 0) {
        const room = Math.max(0, plan.maxAlive - alive);
        const count = Math.min(left, room, plan.group);
        if (count > 0) {
          actions.spawn = count;
          this.spawned += count;
          left -= count;
        }
        this.#spawnTimer = plan.interval;
      }
      // Horda: um grupo grande cai junto num ponto; pode passar um pouco do limite de vivos.
      if (plan.hordeEvery > 0 && left > 0) {
        this.#hordeTimer -= deltaTime;
        if (this.#hordeTimer <= 0) {
          this.#hordeTimer = plan.hordeEvery;
          const room = Math.max(0, MAX_ALIVE + 20 - alive - actions.spawn);
          const count = Math.min(plan.hordeSize, left, room);
          if (count >= 4) {
            actions.horde = count;
            this.spawned += count;
            this.hordes += 1;
          }
        }
      }
      const allSpawned = this.spawned >= plan.quota;
      const cleared = allSpawned && alive === 0 && !bossAlive;
      // Estourou o tempo: a wave avança e quem sobrou continua no mapa.
      const timedOut = !bossAlive && this.combatTime >= TIME_LIMIT;
      if (cleared || timedOut) {
        if (timedOut) this.spawned = plan.quota;
        actions.waveCleared = true;
        if (this.wave >= MAX_WAVES) {
          this.phase = "break";
          this.timer = Infinity;
        } else {
          this.phase = "break";
          this.timer = BREAK_TIME;
        }
      }
      return actions;
    }
    this.timer -= deltaTime;
    if (this.timer <= 0) {
      this.begin(this.wave + 1);
      actions.waveStarted = true;
    }
    return actions;
  }

  // Quantos inimigos ainda faltam nesta wave (os que vão chegar + os vivos).
  remaining(alive) {
    return Math.max(0, this.#plan.quota - this.spawned) + alive;
  }

  get timeLeft() {
    if (this.phase === "combat") return Math.max(0, TIME_LIMIT - this.combatTime);
    return Number.isFinite(this.timer) ? Math.max(0, this.timer) : 0;
  }
}
