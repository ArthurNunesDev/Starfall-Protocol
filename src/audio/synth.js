// Vozes do sintetizador: uma nota = um oscilador (ou ruído) com envelope.
import { audio } from "./AudioEngine.js";

const NOTE_INDEX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

// "C#4", "Eb3", "A5" → frequência em Hz.
export function noteFrequency(name) {
  const match = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!match) return 0;
  let semitone = NOTE_INDEX[match[1]] + (match[2] === "#" ? 1 : match[2] === "b" ? -1 : 0);
  const octave = Number(match[3]);
  const midi = (octave + 1) * 12 + semitone;
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function midiFrequency(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }

// Toca uma voz. "wave": pulse12/pulse25/pulse50/triangle/sine/saw/noise/metal.
export function playVoice({
  bus = audio.effectsBus, wave = "pulse50", freq = 440, endFreq = null, slideTime = null,
  time = audio.now, duration = 0.1, volume = 0.2, attack = 0.003, decay = 0.06, sustain = 0.7, release = 0.05,
  vibrato = 0, vibratoDelay = 0.14, vibratoRate = 5.5, echo = 0, filter = null, filterFrequency = 0,
} = {}) {
  const ctx = audio.context;
  if (!ctx || !bus) return;
  const start = Math.max(time, ctx.currentTime);
  const end = start + Math.max(0.01, duration);
  let source;
  if (wave === "noise" || wave === "metal") {
    source = ctx.createBufferSource();
    source.buffer = audio.noiseBuffer(wave === "metal");
    source.loop = true;
    source.playbackRate.setValueAtTime(Math.max(0.05, freq / 440), start);
    if (endFreq) source.playbackRate.exponentialRampToValueAtTime(Math.max(0.05, endFreq / 440), start + (slideTime ?? duration));
  } else {
    source = ctx.createOscillator();
    if (wave.startsWith("pulse")) source.setPeriodicWave(audio.pulseWave(wave === "pulse12" ? 0.125 : wave === "pulse25" ? 0.25 : 0.5));
    else if (wave === "triangle") source.setPeriodicWave(audio.steppedTriangle());
    else source.type = wave === "saw" ? "sawtooth" : wave === "sine" ? "sine" : "square";
    source.frequency.setValueAtTime(Math.max(1, freq), start);
    if (endFreq) source.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), start + (slideTime ?? duration));
    if (vibrato > 0 && duration > vibratoDelay + 0.05) {
      const lfo = ctx.createOscillator(); const depth = ctx.createGain();
      lfo.frequency.value = vibratoRate;
      depth.gain.setValueAtTime(0, start);
      depth.gain.setValueAtTime(0, start + vibratoDelay);
      depth.gain.linearRampToValueAtTime(vibrato, start + vibratoDelay + 0.12);
      lfo.connect(depth); depth.connect(source.detune);
      lfo.start(start); lfo.stop(end + release + 0.05);
    }
  }
  const gain = ctx.createGain();
  const peak = Math.max(0.0001, volume);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.linearRampToValueAtTime(peak, start + attack);
  gain.gain.setTargetAtTime(peak * sustain, start + attack, Math.max(0.005, decay / 3));
  gain.gain.setValueAtTime(peak * sustain, end);
  gain.gain.linearRampToValueAtTime(0.0001, end + release);
  let node = source;
  if (filter) {
    const biquad = ctx.createBiquadFilter();
    biquad.type = filter; biquad.frequency.value = filterFrequency || 1000;
    source.connect(biquad); node = biquad;
  }
  node.connect(gain);
  gain.connect(bus);
  if (echo > 0 && audio.echoBus) {
    const send = ctx.createGain(); send.gain.value = echo;
    gain.connect(send); send.connect(audio.echoBus);
  }
  source.start(start);
  source.stop(end + release + 0.05);
}

// Bateria sintetizada.
export function playDrum(kind, { bus = audio.musicBus, time = audio.now, volume = 0.3 } = {}) {
  switch (kind) {
    case "k": // bumbo: senoide caindo rápido
      playVoice({ bus, wave: "sine", freq: 150, endFreq: 42, slideTime: 0.11, time, duration: 0.12, volume: volume * 1.3, decay: 0.08, sustain: 0.4, release: 0.05 });
      playVoice({ bus, wave: "noise", freq: 900, time, duration: 0.012, volume: volume * 0.35, release: 0.01, filter: "lowpass", filterFrequency: 1800 });
      break;
    case "s": // caixa: ruído + corpo
      playVoice({ bus, wave: "noise", freq: 520, time, duration: 0.11, volume: volume * 0.8, decay: 0.07, sustain: 0.3, release: 0.06, filter: "bandpass", filterFrequency: 2200 });
      playVoice({ bus, wave: "triangle", freq: 210, endFreq: 140, time, duration: 0.06, volume: volume * 0.7, release: 0.03 });
      break;
    case "h": // chimbal fechado
      playVoice({ bus, wave: "noise", freq: 880, time, duration: 0.02, volume: volume * 0.32, release: 0.02, filter: "highpass", filterFrequency: 7000 });
      break;
    case "o": // chimbal aberto
      playVoice({ bus, wave: "noise", freq: 880, time, duration: 0.12, volume: volume * 0.26, decay: 0.1, sustain: 0.4, release: 0.08, filter: "highpass", filterFrequency: 6500 });
      break;
    case "c": // prato
      playVoice({ bus, wave: "metal", freq: 700, time, duration: 0.5, volume: volume * 0.22, decay: 0.4, sustain: 0.3, release: 0.4, filter: "highpass", filterFrequency: 4000 });
      playVoice({ bus, wave: "noise", freq: 880, time, duration: 0.45, volume: volume * 0.2, decay: 0.35, sustain: 0.25, release: 0.3, filter: "highpass", filterFrequency: 5000 });
      break;
    case "t": // tom
      playVoice({ bus, wave: "triangle", freq: 180, endFreq: 90, time, duration: 0.14, volume: volume * 0.9, release: 0.05 });
      break;
    default: break;
  }
}
