// Efeitos sonoros sintetizados (estilo 8 bits). sfx.play("nome", { volume, pitch }).
// Cada efeito tem um intervalo mínimo entre repetições, para tiros e acertos
// em sequência não virarem uma parede de ruído.
import { audio } from "./AudioEngine.js";
import { playVoice } from "./synth.js";

const bus = () => audio.effectsBus;

function tone(wave, freq, duration, volume, extra = {}) {
  playVoice({ bus: bus(), wave, freq, duration, volume, time: audio.now + (extra.delay ?? 0), ...extra });
}

function arpeggio(wave, notes, step, volume, extra = {}) {
  notes.forEach((freq, index) => tone(wave, freq, extra.length ?? step * 0.9, volume, { ...extra, delay: (extra.delay ?? 0) + index * step }));
}

// Receitas: (escala de volume, variação de tom) → sons.
const RECIPES = {
  // Interface
  hover: (v) => tone("pulse25", 1318, 0.022, 0.05 * v, { release: 0.02 }),
  click: (v) => { tone("pulse50", 880, 0.03, 0.07 * v); tone("pulse50", 1318, 0.04, 0.06 * v, { delay: 0.03 }); },
  select: (v) => { tone("pulse25", 988, 0.035, 0.07 * v); tone("pulse25", 1480, 0.05, 0.06 * v, { delay: 0.035 }); },
  confirm: (v) => arpeggio("pulse25", [659, 880, 1318], 0.04, 0.07 * v),
  start: (v) => {
    arpeggio("pulse25", [523, 659, 784, 1047, 1318], 0.05, 0.08 * v);
    tone("noise", 300, 0.3, 0.05 * v, { endFreq: 2400, filter: "bandpass", filterFrequency: 1800, delay: 0.05 });
  },
  back: (v) => { tone("pulse50", 880, 0.035, 0.06 * v); tone("pulse50", 587, 0.05, 0.06 * v, { delay: 0.035 }); },
  locked: (v) => tone("pulse50", 110, 0.12, 0.08 * v, { endFreq: 92 }),
  toggleOn: (v) => { tone("pulse25", 740, 0.03, 0.06 * v); tone("pulse25", 1109, 0.04, 0.06 * v, { delay: 0.03 }); },
  toggleOff: (v) => { tone("pulse25", 1109, 0.03, 0.06 * v); tone("pulse25", 740, 0.04, 0.06 * v, { delay: 0.03 }); },
  tick: (v) => tone("pulse12", 1760, 0.015, 0.045 * v, { release: 0.01 }),
  pressStart: (v) => {
    arpeggio("pulse50", [392, 523, 659, 784, 1047], 0.06, 0.08 * v);
    tone("pulse25", 1568, 0.25, 0.06 * v, { delay: 0.3, vibrato: 20 });
  },

  // Tiros (um timbre por arma)
  "shot-operator-01": (v, p) => tone("pulse12", 1500 * p, 0.05, 0.05 * v, { endFreq: 520 * p, release: 0.02 }),
  "shot-operator-02": (v, p) => {
    tone("noise", 520 * p, 0.09, 0.07 * v, { endFreq: 180, filter: "lowpass", filterFrequency: 2400 });
    tone("pulse50", 220 * p, 0.07, 0.05 * v, { endFreq: 70 });
  },
  "shot-operator-03": (v, p) => {
    tone("pulse25", 2400 * p, 0.07, 0.05 * v, { endFreq: 700 * p });
    tone("metal", 1400, 0.02, 0.03 * v, { filter: "highpass", filterFrequency: 3000 });
  },
  "shot-operator-04": (v, p) => tone("metal", 900 * p, 0.07, 0.05 * v, { endFreq: 2400, filter: "bandpass", filterFrequency: 2600 }),
  // Lança-Nanitos: um "tic" agudo e limpo.
  "shot-operator-05": (v, p) => {
    tone("sine", 1400 * p, 0.06, 0.04 * v, { endFreq: 2100 });
    tone("triangle", 700 * p, 0.05, 0.025 * v, { endFreq: 1100 });
  },

  // Armas novas (escolha depois de um chefe): um timbre por arma.
  "shot-plasma-shotgun": (v, p) => {
    tone("noise", 900 * p, 0.12, 0.08 * v, { endFreq: 200, filter: "lowpass", filterFrequency: 1800 });
    tone("square", 220 * p, 0.1, 0.04 * v, { endFreq: 90 });
  },
  "shot-rotary-minigun": (v, p) => tone("noise", 1600 * p, 0.035, 0.035 * v, { filter: "bandpass", filterFrequency: 2200 }),
  "shot-rocket-launcher": (v, p) => {
    tone("noise", 500 * p, 0.25, 0.06 * v, { endFreq: 1400, filter: "lowpass", filterFrequency: 1200 });
    tone("triangle", 140 * p, 0.2, 0.05 * v, { endFreq: 70 });
  },
  "shot-sniper-rifle": (v, p) => {
    tone("noise", 2400 * p, 0.08, 0.09 * v, { endFreq: 600, filter: "highpass", filterFrequency: 900 });
    tone("square", 90 * p, 0.22, 0.05 * v, { endFreq: 45 });
  },
  "shot-flamethrower": (v, p) => tone("noise", 700 * p, 0.14, 0.025 * v, { filter: "lowpass", filterFrequency: 900 }),
  "shot-disc-launcher": (v, p) => tone("metal", 1400 * p, 0.12, 0.04 * v, { endFreq: 2600, filter: "bandpass", filterFrequency: 2400 }),
  "shot-twin-pistols": (v, p) => tone("pulse25", 900 * p, 0.05, 0.04 * v, { endFreq: 300 }),
  "shot-cryo-cannon": (v, p) => arpeggio("triangle", [1568 * p, 1175 * p, 784 * p], 0.04, 0.035 * v),
  "shot-pulse-crossbow": (v, p) => tone("pulse50", 520 * p, 0.07, 0.04 * v, { endFreq: 1100 }),
  "shot-mag-harpoon": (v, p) => {
    tone("saw", 180 * p, 0.12, 0.035 * v, { endFreq: 420, filter: "lowpass", filterFrequency: 1400 });
    tone("metal", 900 * p, 0.05, 0.03 * v, { delay: 0.04 });
  },

  // Combate
  hit: (v) => tone("noise", 1200, 0.018, 0.035 * v, { filter: "highpass", filterFrequency: 2500, release: 0.015 }),
  kill: (v, p) => {
    tone("noise", 700 * p, 0.12, 0.07 * v, { endFreq: 160, filter: "lowpass", filterFrequency: 2000 });
    tone("pulse25", 620 * p, 0.08, 0.04 * v, { endFreq: 140 });
  },
  bossKill: (v) => {
    tone("noise", 500, 0.9, 0.16 * v, { endFreq: 60, filter: "lowpass", filterFrequency: 1600, decay: 0.5, sustain: 0.5, release: 0.4 });
    tone("sine", 140, 0.7, 0.18 * v, { endFreq: 35 });
    arpeggio("pulse25", [523, 659, 784, 1047], 0.09, 0.06 * v, { delay: 0.5 });
  },
  hurt: (v) => {
    tone("noise", 400, 0.16, 0.12 * v, { endFreq: 120, filter: "lowpass", filterFrequency: 1200 });
    tone("pulse50", 196, 0.14, 0.08 * v, { endFreq: 82 });
  },
  shieldHit: (v) => tone("pulse12", 1300, 0.07, 0.06 * v, { endFreq: 620 }),
  shieldBreak: (v) => { tone("metal", 1200, 0.2, 0.08 * v, { endFreq: 300 }); tone("pulse25", 900, 0.18, 0.06 * v, { endFreq: 200 }); },
  xp: (v, p) => tone("pulse12", 1180 * p, 0.03, 0.04 * v, { endFreq: 1700 * p, release: 0.02 }),
  levelup: (v) => arpeggio("pulse25", [523, 659, 784, 1047, 1318, 1568], 0.055, 0.08 * v, { vibrato: 10 }),
  augmentPick: (v) => {
    arpeggio("pulse25", [784, 1047, 1318], 0.04, 0.07 * v);
    tone("pulse12", 2093, 0.3, 0.05 * v, { delay: 0.12, vibrato: 25 });
  },
  reroll: (v) => tone("noise", 400, 0.22, 0.06 * v, { endFreq: 3200, filter: "bandpass", filterFrequency: 2000 }),
  death: (v) => {
    arpeggio("pulse50", [784, 659, 523, 392, 262], 0.11, 0.08 * v, { length: 0.1 });
    tone("noise", 300, 0.7, 0.08 * v, { endFreq: 60, filter: "lowpass", filterFrequency: 900, delay: 0.2, decay: 0.4, sustain: 0.4 });
  },
  revive: (v) => arpeggio("pulse25", [392, 523, 659, 784, 1047], 0.06, 0.07 * v),

  // Habilidades (pelo tipo)
  "cast-mobilidade": (v) => {
    tone("noise", 300, 0.18, 0.07 * v, { endFreq: 3000, filter: "bandpass", filterFrequency: 1500 });
    tone("pulse25", 440, 0.12, 0.05 * v, { endFreq: 1320 });
  },
  "cast-ofensiva": (v) => {
    tone("sine", 160, 0.2, 0.14 * v, { endFreq: 50 });
    tone("noise", 900, 0.2, 0.08 * v, { endFreq: 200, filter: "lowpass", filterFrequency: 2200 });
  },
  "cast-defensiva": (v) => { tone("triangle", 220, 0.3, 0.12 * v, { vibrato: 20 }); tone("pulse12", 660, 0.25, 0.04 * v, { delay: 0.02 }); },
  "cast-controle": (v) => tone("pulse25", 330, 0.3, 0.06 * v, { endFreq: 880, vibrato: 60, vibratoDelay: 0, vibratoRate: 14 }),
  "cast-ultimate": (v) => {
    tone("pulse50", 196, 0.5, 0.07 * v, { endFreq: 784, slideTime: 0.4 });
    tone("noise", 400, 0.7, 0.1 * v, { endFreq: 80, filter: "lowpass", filterFrequency: 1600, delay: 0.35, decay: 0.4, sustain: 0.4 });
    tone("sine", 120, 0.5, 0.14 * v, { endFreq: 40, delay: 0.35 });
  },
  ready: (v) => tone("pulse12", 1568, 0.05, 0.035 * v, { release: 0.04 }),
  deny: (v) => tone("pulse50", 140, 0.08, 0.06 * v, { endFreq: 110 }),

  // Waves e chefes
  waveStart: (v) => { tone("pulse25", 392, 0.12, 0.07 * v); tone("pulse25", 523, 0.22, 0.07 * v, { delay: 0.13, vibrato: 12 }); },
  waveClear: (v) => arpeggio("pulse25", [523, 659, 784, 1047], 0.07, 0.07 * v, { vibrato: 10 }),
  bossAlarm: (v) => { for (let i = 0; i < 4; i += 1) tone("pulse50", i % 2 ? 622 : 880, 0.16, 0.07 * v, { delay: i * 0.18 }); },
  // Horda caindo: assobio descendo (as estrelas) e duas batidas graves.
  horde: (v) => {
    tone("pulse25", 1760, 0.5, 0.05 * v, { endFreq: 330, vibrato: 18 });
    tone("noise", 1800, 0.55, 0.04 * v, { endFreq: 300, filter: "bandpass", filterFrequency: 1400 });
    tone("pulse50", 110, 0.14, 0.09 * v, { endFreq: 70, delay: 0.5 });
    tone("pulse50", 110, 0.14, 0.09 * v, { endFreq: 70, delay: 0.68 });
  },
  // Poção apareceu no mapa: carrilhão curto e brilhante.
  potionSpawn: (v) => { arpeggio("triangle", [1047, 1319, 1568, 2093], 0.07, 0.06 * v, { vibrato: 8 }); },
  // Beber a poção: gole borbulhante e um acorde subindo.
  potion: (v) => {
    for (let i = 0; i < 3; i += 1) tone("sine", 320 + i * 90, 0.07, 0.07 * v, { endFreq: 620 + i * 120, delay: i * 0.07 });
    arpeggio("pulse25", [659, 880, 1047, 1319, 1760], 0.05, 0.05 * v, { delay: 0.2 });
  },
  // Poder estelar (aprimoramentos Estelares e Supernova): acorde brilhante.
  supernova: (v) => {
    tone("noise", 300, 0.6, 0.1 * v, { endFreq: 60, filter: "lowpass", filterFrequency: 1800, decay: 0.3, sustain: 0.4, release: 0.3 });
    tone("sine", 180, 0.5, 0.12 * v, { endFreq: 45 });
    arpeggio("pulse25", [784, 988, 1175, 1568], 0.05, 0.05 * v, { vibrato: 14 });
  },
  // M3A3 Bradley
  // Canhão 25 mm: estampido curto e grave.
  tankShot: (v, p = 1) => {
    tone("noise", 900 * p, 0.09, 0.08 * v, { endFreq: 180, filter: "lowpass", filterFrequency: 1500 });
    tone("pulse50", 140 * p, 0.07, 0.06 * v, { endFreq: 60 });
  },
  // Míssil TOW (e granadas de fumaça): sopro subindo.
  tow: (v) => {
    tone("noise", 500, 0.45, 0.06 * v, { endFreq: 2400, filter: "bandpass", filterFrequency: 1200 });
    tone("pulse25", 220, 0.2, 0.035 * v, { endFreq: 440 });
  },
  // Explosão de míssil.
  tankBoom: (v, p = 1) => {
    tone("noise", 420 * p, 0.5, 0.11 * v, { endFreq: 50, filter: "lowpass", filterFrequency: 900 });
    tone("sine", 90 * p, 0.42, 0.13 * v, { endFreq: 32 });
  },
  // Golpe na blindagem: batida metálica.
  tankHit: (v) => {
    tone("triangle", 1150, 0.08, 0.045 * v, { endFreq: 680 });
    tone("noise", 2600, 0.05, 0.035 * v, { filter: "bandpass", filterFrequency: 3000 });
  },
  // Entrar no tanque: motor dando partida.
  tankEnter: (v) => {
    tone("pulse25", 50, 0.6, 0.08 * v, { endFreq: 95, vibrato: 22 });
    tone("noise", 220, 0.5, 0.04 * v, { filter: "lowpass", filterFrequency: 480 });
    arpeggio("triangle", [392, 523], 0.07, 0.035 * v, { delay: 0.42 });
  },
};

// Armas iniciais: o mesmo som do operador que começa com elas.
for (const [weapon, operator] of [["pulse-rifle", "operator-01"], ["shock-cannon", "operator-02"], ["gauss-rifle", "operator-03"], ["arc-emitter", "operator-04"], ["nano-lance", "operator-05"]]) {
  RECIPES[`shot-${weapon}`] = RECIPES[`shot-${operator}`];
}

const MIN_GAP = {
  hover: 0.04, tick: 0.05, hit: 0.035, kill: 0.045, xp: 0.03, shieldHit: 0.06, hurt: 0.1,
  "shot-operator-01": 0.045, "shot-operator-02": 0.06, "shot-operator-03": 0.06, "shot-operator-04": 0.05, "shot-operator-05": 0.05,
  "shot-pulse-rifle": 0.045, "shot-shock-cannon": 0.06, "shot-gauss-rifle": 0.06, "shot-arc-emitter": 0.05, "shot-nano-lance": 0.05,
  "shot-plasma-shotgun": 0.1, "shot-rotary-minigun": 0.05, "shot-rocket-launcher": 0.15, "shot-sniper-rifle": 0.1, "shot-flamethrower": 0.16,
  "shot-disc-launcher": 0.1, "shot-twin-pistols": 0.05, "shot-cryo-cannon": 0.12, "shot-pulse-crossbow": 0.1, "shot-mag-harpoon": 0.15,
  ready: 0.08, deny: 0.08, horde: 0.8, supernova: 0.3, potionSpawn: 1, potion: 0.3,
  tankShot: 0.1, tow: 0.06, tankBoom: 0.07, tankHit: 0.12, tankEnter: 0.5,
};

class SoundEffects {
  #last = new Map();

  play(name, { volume = 1, pitch = 1 } = {}) {
    if (!audio.unlocked) return;
    const recipe = RECIPES[name];
    if (!recipe) return;
    const now = audio.now;
    const gap = MIN_GAP[name] ?? 0.02;
    if (now - (this.#last.get(name) ?? -1) < gap) return;
    this.#last.set(name, now);
    try { recipe(volume, pitch); } catch (error) { /* som é opcional */ }
  }
}

export const sfx = new SoundEffects();
