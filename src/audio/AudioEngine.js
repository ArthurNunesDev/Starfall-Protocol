// Motor de áudio do jogo, todo sintetizado com a Web Audio API (sem arquivos de
// som): ondas de pulso, triângulo e ruído como nos consoles de 8 bits.
// Barramentos: música e efeitos, cada um com volume próprio, somados no geral.
// Navegadores só liberam o som depois de um clique ou tecla; até lá nada toca.
import { settings } from "../core/Settings.js";

const PULSE_DUTIES = [0.125, 0.25, 0.5];

class AudioEngine {
  context = null;
  #master = null;
  #music = null;
  #effects = null;
  #echo = null;
  #waves = new Map();
  #noise = null;
  #metalNoise = null;
  #readyListeners = new Set();
  #unlocked = false;

  constructor() {
    if (typeof window === "undefined") return;
    // Primeiro gesto do jogador libera o som.
    const unlock = () => this.unlock();
    for (const type of ["pointerdown", "pointerup", "keydown", "touchend", "click"]) window.addEventListener(type, unlock, { capture: true, passive: true });
    settings.subscribe(() => this.#applyVolumes());
    // Aba escondida: pausa tudo (o agendador de notas também fica parado).
    document.addEventListener("visibilitychange", () => {
      if (!this.context || !this.#unlocked) return;
      if (document.hidden) this.context.suspend().catch(() => {});
      else this.context.resume().catch(() => {});
    });
  }

  get unlocked() { return this.#unlocked && this.context?.state === "running"; }
  get musicBus() { return this.#music; }

  // Música mais baixa enquanto a partida está pausada.
  #ducked = false;
  setDucked(value) {
    if (this.#ducked === (value === true)) return;
    this.#ducked = value === true;
    this.#applyVolumes();
  }
  get effectsBus() { return this.#effects; }
  get echoBus() { return this.#echo; }
  get now() { return this.context?.currentTime ?? 0; }

  onReady(listener) {
    if (this.#unlocked) listener();
    else this.#readyListeners.add(listener);
  }

  unlock() {
    if (!this.#ensure()) return;
    if (this.context.state === "running") this.#markReady();
    else this.context.resume().then(() => this.#markReady()).catch(() => {});
  }

  #markReady() {
    if (this.#unlocked || this.context?.state !== "running") return;
    this.#unlocked = true;
    for (const listener of this.#readyListeners) listener();
    this.#readyListeners.clear();
  }

  #ensure() {
    if (this.context) return true;
    const AudioContextClass = typeof window !== "undefined" ? (window.AudioContext ?? window.webkitAudioContext) : null;
    if (!AudioContextClass) return false;
    try { this.context = new AudioContextClass({ latencyHint: "interactive" }); } catch (error) { return false; }
    const ctx = this.context;
    // Compressor no fim evita estourar quando muitos sons tocam juntos.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10; limiter.knee.value = 8; limiter.ratio.value = 6;
    limiter.attack.value = 0.003; limiter.release.value = 0.18;
    limiter.connect(ctx.destination);
    this.#master = ctx.createGain(); this.#master.connect(limiter);
    this.#music = ctx.createGain(); this.#music.connect(this.#master);
    this.#effects = ctx.createGain(); this.#effects.connect(this.#master);
    // Eco curto para a melodia ganhar espaço (como o "delay" dos chiptunes).
    const delay = ctx.createDelay(1); delay.delayTime.value = 0.19;
    const feedback = ctx.createGain(); feedback.gain.value = 0.28;
    const tone = ctx.createBiquadFilter(); tone.type = "lowpass"; tone.frequency.value = 3200;
    this.#echo = ctx.createGain(); this.#echo.gain.value = 0.35;
    this.#echo.connect(delay); delay.connect(tone); tone.connect(feedback); feedback.connect(delay); tone.connect(this.#music);
    this.#applyVolumes(true);
    return true;
  }

  #applyVolumes(immediate = false) {
    if (!this.context) return;
    // Curva quadrática: o meio do controle soa como "metade" do volume.
    const curve = (value) => Math.pow(Math.max(0, Math.min(100, Number(value) || 0)) / 100, 2);
    const time = this.context.currentTime;
    const set = (node, value) => {
      if (immediate) node.gain.value = value;
      else node.gain.setTargetAtTime(value, time, 0.04);
    };
    set(this.#master, curve(settings.get("masterVolume")) * 0.9);
    set(this.#music, curve(settings.get("musicVolume")) * 0.55 * (this.#ducked ? 0.35 : 1));
    set(this.#effects, curve(settings.get("effectsVolume")) * 0.75);
  }

  // Onda de pulso com ciclo de trabalho (12,5 %, 25 % ou 50 %), o timbre do NES.
  pulseWave(duty = 0.5) {
    const key = PULSE_DUTIES.reduce((best, value) => Math.abs(value - duty) < Math.abs(best - duty) ? value : best, 0.5);
    if (!this.#waves.has(key)) {
      const harmonics = 48;
      const real = new Float32Array(harmonics); const imag = new Float32Array(harmonics);
      for (let n = 1; n < harmonics; n += 1) {
        real[n] = Math.sin(2 * Math.PI * n * key) / (n * Math.PI);
        imag[n] = (1 - Math.cos(2 * Math.PI * n * key)) / (n * Math.PI);
      }
      this.#waves.set(key, this.context.createPeriodicWave(real, imag));
    }
    return this.#waves.get(key);
  }

  // Triângulo em degraus (4 bits), mais "8 bits" que o triângulo liso.
  steppedTriangle() {
    if (!this.#waves.has("tri")) {
      const harmonics = 32;
      const real = new Float32Array(harmonics); const imag = new Float32Array(harmonics);
      for (let n = 1; n < harmonics; n += 2) imag[n] = (8 / (Math.PI * Math.PI)) * (((n - 1) / 2) % 2 ? -1 : 1) / (n * n);
      // Leve "degrau": um pouco de harmônicos pares agudos.
      for (let n = 16; n < harmonics; n += 2) imag[n] = 0.004;
      this.#waves.set("tri", this.context.createPeriodicWave(real, imag));
    }
    return this.#waves.get("tri");
  }

  noiseBuffer(metallic = false) {
    if (metallic && this.#metalNoise) return this.#metalNoise;
    if (!metallic && this.#noise) return this.#noise;
    const ctx = this.context;
    const length = metallic ? 93 * 64 : ctx.sampleRate;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Ruído metálico: sequência curta que se repete (modo "curto" do NES).
    let register = 1;
    for (let i = 0; i < length; i += 1) {
      if (metallic) {
        if (i % 64 === 0) {
          const bit = (register ^ (register >> 6)) & 1;
          register = (register >> 1) | (bit << 14);
        }
        data[i] = register & 1 ? 0.8 : -0.8;
      } else data[i] = Math.random() * 2 - 1;
    }
    if (metallic) this.#metalNoise = buffer; else this.#noise = buffer;
    return buffer;
  }
}

export const audio = new AudioEngine();
