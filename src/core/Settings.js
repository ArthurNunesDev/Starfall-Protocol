// Preferências do jogador, salvas no navegador. Qualquer parte do jogo lê os
// valores com settings.get(); a tela de configurações altera com settings.set().

const STORAGE_KEY = "starfall-protocol:settings";

export const DEFAULT_SETTINGS = Object.freeze({
  reducedMotion: false,
  quality: "high",
  showFps: false,
  damageNumbers: true,
  enemyHealthBars: "damaged",
  allyArrow: true,
  nameTags: true,
  // "auto": mira sozinha no inimigo mais próximo; "mouse": a arma segue o cursor.
  // (Chave nova: quem tinha salvo a opção antiga volta para o padrão automático.)
  weaponAim: "auto",
});

const CHOICES = Object.freeze({
  quality: ["high", "low"],
  enemyHealthBars: ["damaged", "always", "never"],
  weaponAim: ["auto", "mouse"],
});

function sanitize(raw) {
  const result = { ...DEFAULT_SETTINGS };
  for (const [key, fallback] of Object.entries(DEFAULT_SETTINGS)) {
    const value = raw?.[key];
    if (typeof fallback === "boolean" && typeof value === "boolean") result[key] = value;
    if (CHOICES[key]?.includes(value)) result[key] = value;
  }
  return result;
}

class Settings {
  #values;
  #listeners = new Set();

  constructor() {
    let stored = null;
    try { stored = JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch (error) { stored = null; }
    this.#values = sanitize(stored);
  }

  get(key) { return this.#values[key]; }
  get all() { return { ...this.#values }; }

  set(key, value) {
    const next = sanitize({ ...this.#values, [key]: value });
    if (next[key] === this.#values[key]) return;
    this.#values = next;
    this.#save();
    for (const listener of this.#listeners) listener(key, next[key]);
  }

  reset() {
    this.#values = { ...DEFAULT_SETTINGS };
    this.#save();
    for (const listener of this.#listeners) listener(null, null);
  }

  subscribe(listener) {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  #save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(this.#values)); } catch (error) { /* armazenamento indisponível */ }
  }
}

export const settings = new Settings();
