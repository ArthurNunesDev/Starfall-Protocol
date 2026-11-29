// Organiza a partida em waves com começo, meio e fim:
//   anúncio (3 s) → combate (inimigos chegam aos poucos) → intervalo (6 s).
// A wave termina quando todos os inimigos dela são derrotados ou quando o tempo
// limite estoura (para a partida nunca travar). A cada 5 waves vem um chefe, e
// essa wave só acaba quando ele cai.

export const MAX_WAVES = 100;
export const BOSS_EVERY = 5;
const INTRO_TIME = 3;
const BREAK_TIME = 6;
const TIME_LIMIT = 75;

export const WAVE_PHASES = Object.freeze(["intro", "combat", "break"]);

// Novos tipos entram aos poucos; o peso define a chance de cada um aparecer.
const ENEMY_TABLE = Object.freeze([
  { type: "brute", from: 1, weight: () => 1 },
  { type: "spitter", from: 4, weight: (wave) => Math.min(0.55, 0.22 + wave * 0.012) },
  { type: "crawler", from: 16, weight: (wave) => Math.min(0.3, 0.08 + (wave - 16) * 0.006) },
  { type: "bloater", from: 26, weight: (wave) => Math.min(0.2, 0.05 + (wave - 26) * 0.004) },
]);

export function isBossWave(wave) { return wave % BOSS_EVERY === 0; }
export function bossNumber(wave) { return Math.floor(wave / BOSS_EVERY); }

const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII", "XIV", "XV", "XVI", "XVII", "XVIII", "XIX", "XX"];
export function bossTitle(wave) {
  const number = bossNumber(wave);
  return `COLOSSO ${ROMAN[number] ?? number}`;
}

// Tamanho e ritmo de cada wave.
export function wavePlan(wave) {
  const n = wave - 1;
  const base = Math.round(6 + n * 2.6 + n * n * 0.035);
  const boss = isBossWave(wave);
  return {
    quota: Math.min(170, boss ? Math.round(base * 0.5) : base),
    maxAlive: Math.min(50, 7 + Math.floor(wave * 1.3)),
    interval: Math.max(0.45, 1.9 - n * 0.035),
    group: Math.min(6, 1 + Math.floor(n / 5)),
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
  #spawnTimer = 0;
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
  }

  // Avança o relógio e devolve o que o EnemyManager deve fazer neste quadro.
  update(deltaTime, { alive, bossAlive }) {
    const actions = { spawn: 0, spawnBoss: false, waveCleared: false, waveStarted: false };
    if (this.phase === "intro") {
      this.timer -= deltaTime;
      if (this.timer <= 0) {
        this.phase = "combat";
        this.combatTime = 0;
        this.#spawnTimer = 0;
        actions.spawnBoss = this.#plan.boss;
      }
      return actions;
    }
    if (this.phase === "combat") {
      this.combatTime += deltaTime;
      this.#spawnTimer -= deltaTime;
      const left = this.#plan.quota - this.spawned;
      if (left > 0 && this.#spawnTimer <= 0) {
        const room = Math.max(0, this.#plan.maxAlive - alive);
        const count = Math.min(left, room, this.#plan.group);
        if (count > 0) {
          actions.spawn = count;
          this.spawned += count;
        }
        this.#spawnTimer = this.#plan.interval;
      }
      const allSpawned = this.spawned >= this.#plan.quota;
      const cleared = allSpawned && alive === 0 && !bossAlive;
      const timedOut = !bossAlive && this.combatTime >= TIME_LIMIT && allSpawned;
      if (cleared || timedOut) {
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
