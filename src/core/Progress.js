// Experiência e nível de um operador. Cada jogador tem o seu: quem recolhe a
// bolinha ganha a experiência, e cada nível vale uma escolha de aprimoramento.

// Experiência para passar do nível atual: cresce 30% a cada nível, então cada
// nível novo custa bem mais que o anterior (30, 46, 64, 84, 107… 312 no 10).
export function xpForLevel(level) {
  const value = Math.max(1, Math.floor(level));
  return Math.round(20 * 1.3 ** (value - 1) + 10 * value);
}

// Tempo do aviso "NÍVEL X" na barra de experiência.
export const LEVEL_UP_BANNER = 2.6;

const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

export class Progress {
  experience = 0;
  level = 1;
  xpToNext = xpForLevel(1);
  levelUpTimer = 0;
  #pending = 0;

  add(amount) {
    if (!(amount > 0)) return;
    this.experience += amount;
    while (this.experience >= this.xpToNext) {
      this.experience -= this.xpToNext;
      this.level += 1;
      this.xpToNext = xpForLevel(this.level);
      this.#pending += 1;
      this.levelUpTimer = LEVEL_UP_BANNER;
    }
  }

  // Completa a barra de experiência: sobe um nível na hora (chefe derrotado).
  fillLevel() { this.add(Math.max(0.001, this.xpToNext - this.experience)); }

  // Quantos níveis foram ganhos desde a última consulta.
  takeLevelUps() {
    const count = this.#pending;
    this.#pending = 0;
    return count;
  }

  update(deltaTime) { this.levelUpTimer = Math.max(0, this.levelUpTimer - deltaTime); }

  // Partida salva (solo): volta com a mesma experiência, sem novas escolhas.
  restore({ experience, level, xpToNext }) {
    this.experience = Math.max(0, experience);
    this.level = Math.max(1, Math.floor(level));
    this.xpToNext = Math.max(1, xpToNext);
    while (this.experience >= this.xpToNext) {
      this.experience -= this.xpToNext;
      this.level += 1;
      this.xpToNext = xpForLevel(this.level);
    }
  }

  get netState() { return [round2(this.experience), this.level, this.xpToNext, round2(this.levelUpTimer)]; }

  applyNetState(state) {
    if (!Array.isArray(state)) return;
    this.experience = Number(state[0]) || 0;
    this.level = Number(state[1]) || 1;
    this.xpToNext = Number(state[2]) || 10;
    this.levelUpTimer = Math.max(0, Number(state[3]) || 0);
  }
}
