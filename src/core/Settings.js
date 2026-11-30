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
  minimap: true,
  // Tremor de tela (golpes recebidos, habilidades fortes, explosões).
  screenShake: true,
  // "auto": mira sozinha no inimigo mais próximo; "mouse": a arma segue o cursor.
  // (Chave nova: quem tinha salvo a opção antiga volta para o padrão automático.)
  weaponAim: "auto",
  // Volumes de 0 a 100.
  masterVolume: 80,
  musicVolume: 60,
  effectsVolume: 70,
  // Teclas das ações: ação (código padrão) → tecla física (veja keybinds.js).
  keybinds: Object.freeze({ KeyQ: "KeyQ", KeyZ: "KeyZ", KeyX: "KeyX", KeyC: "KeyC", KeyV: "KeyV", KeyF: "KeyF" }),
});

// Teclas salvas: só códigos simples e sem tecla repetida (a repetida volta ao padrão).
function sanitizeKeybinds(raw) {
  const result = { ...DEFAULT_SETTINGS.keybinds };
  if (!raw || typeof raw !== "object") return Object.freeze(result);
  for (const action of Object.keys(result)) {
    const code = raw[action];
    if (typeof code === "string" && /^[A-Za-z0-9]{2,24}$/.test(code)) result[action] = code;
  }
  const used = new Set();
  for (const action of Object.keys(result)) {
    if (used.has(result[action])) result[action] = DEFAULT_SETTINGS.keybinds[action];
    used.add(result[action]);
  }
  return Object.freeze(result);
}

const RANGES = Object.freeze({
  masterVolume: [0, 100],
  musicVolume: [0, 100],
  effectsVolume: [0, 100],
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
    if (key === "keybinds") result.keybinds = sanitizeKeybinds(value);
    const range = RANGES[key];
    if (range && Number.isFinite(Number(value)) && value !== null && value !== "") {
      result[key] = Math.round(Math.max(range[0], Math.min(range[1], Number(value))));
    }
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
