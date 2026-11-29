// Sequenciador da trilha: transforma as músicas de tracks.js em notas e as
// agenda um pouco à frente do tempo do áudio (sem engasgar com o jogo).
import { audio } from "./AudioEngine.js";
import { midiFrequency, playDrum, playVoice } from "./synth.js";
import { TRACKS } from "./tracks.js";

const STEPS_PER_BAR = 16;
const LOOKAHEAD = 0.3;
const PITCH = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function noteMidi(name) {
  const match = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!match) return null;
  return (Number(match[3]) + 1) * 12 + PITCH[match[1]] + (match[2] === "#" ? 1 : match[2] === "b" ? -1 : 0);
}

// "Am", "F#", "Bb", "Gm", "Bdim", "E7" → intervalos a partir da tônica.
function parseChord(symbol) {
  const match = /^([A-G])([#b]?)(.*)$/.exec(symbol.trim());
  if (!match) return { root: 0, intervals: [0, 4, 7] };
  const root = (PITCH[match[1]] + (match[2] === "#" ? 1 : match[2] === "b" ? -1 : 0) + 12) % 12;
  const quality = match[3];
  const intervals = quality.startsWith("dim") ? [0, 3, 6]
    : quality.startsWith("m") && !quality.startsWith("maj") ? [0, 3, 7]
      : quality.startsWith("sus4") ? [0, 5, 7]
        : [0, 4, 7];
  if (quality.includes("7")) intervals.push(quality.includes("maj7") ? 11 : 10);
  return { root, intervals };
}

// Um compasso de acordes: "Am" ou "Am:8 D:8".
function barChords(text) {
  const parts = text.trim().split(/\s+/);
  let start = 0;
  return parts.map((part) => {
    const [symbol, length] = part.split(":");
    const len = length ? Number(length) : STEPS_PER_BAR - start;
    const segment = { chord: parseChord(symbol), start, len };
    start += len;
    return segment;
  });
}

function bassLine(style, segments) {
  const notes = [];
  for (const { chord, start, len } of segments) {
    const root = 36 + chord.root; // C2..B2
    const fifth = root + chord.intervals[2];
    for (let step = 0; step < len; step += 1) {
      const at = start + step;
      if (style === "root8" && step % 2 === 0) notes.push({ step: at, midi: (step / 2) % 2 ? root + 12 : root, len: 2 });
      else if (style === "walk" && step % 4 === 0) notes.push({ step: at, midi: [root, fifth, root + 12, fifth][(step / 4) % 4], len: 4 });
      else if (style === "drone" && step % 8 === 0) notes.push({ step: at, midi: step % 16 === 0 ? root : fifth, len: Math.min(8, len - step) });
      else if (style === "gallop") {
        const phase = step % 4;
        if (phase === 0 || phase === 1) notes.push({ step: at, midi: step >= 12 ? root + 12 : root, len: 1 });
        else if (phase === 2) notes.push({ step: at, midi: root, len: 2 });
      } else if (style === "bounce" && step % 4 === 0) notes.push({ step: at, midi: [root, fifth, root + 12, fifth][(step / 4) % 4], len: 2 });
    }
  }
  return notes;
}

function harmonyLine(style, segments) {
  const notes = [];
  for (const { chord, start, len } of segments) {
    const base = 60 + chord.root;
    const tones = [base, base + chord.intervals[1], base + chord.intervals[2], base + 12];
    for (let step = 0; step < len; step += 1) {
      const at = start + step;
      if (style === "up16") notes.push({ step: at, midi: tones[step % 4], len: 1 });
      else if (style === "updown8" && step % 2 === 0) notes.push({ step: at, midi: tones[[0, 1, 2, 3, 2, 1, 0, 1][(step / 2) % 8]], len: 2 });
      else if (style === "power8" && step % 2 === 0) notes.push({ step: at, midi: (step / 2) % 2 ? base - 12 + chord.intervals[2] : base - 12, len: 2 });
      else if (style === "pad" && step === 0) notes.push({ step: at, midi: base + chord.intervals[1], len });
    }
  }
  return notes;
}

// Bateria: duas trilhas de 16 passos (bumbo/caixa e chimbal) e uma de pratos.
const DRUMS = Object.freeze({
  rock: ["k...s...k.k.s...", "h.h.h.h.h.h.h.h."],
  drive: ["k.k.s.k.k.k.s.k.", "h.h.h.h.h.h.h.h."],
  metal: ["k.kks.k.k.kks.kk", "h.h.h.h.h.h.h.h."],
  half: ["k.......s.......", "h...h...h...h..."],
  soft: ["k.......s.......", "....h.......h..."],
  space: ["k.........k.....", "....o.......o..."],
  four: ["k...x...k...x...", "..h...h...h...h."],
  fill: ["k...s...t.t.ssss", "h.h.h.h........."],
  crash: ["k...s...k.k.s...", "..h.h.h.h.h.h.h.", "c..............."],
  end: ["k...............", "................", "c..............."],
  none: ["................"],
});

function drumBar(style) {
  const lanes = DRUMS[style] ?? DRUMS.none;
  const hits = [];
  for (const lane of lanes) {
    for (let step = 0; step < Math.min(STEPS_PER_BAR, lane.length); step += 1) {
      const char = lane[step];
      if (char === ".") continue;
      if (char === "x") { hits.push({ step, kind: "k" }); hits.push({ step, kind: "s" }); } else hits.push({ step, kind: char });
    }
  }
  return hits;
}

function melodyBars(text, trackId, sectionId) {
  return text.split("|").map((bar, index) => {
    const notes = [];
    let step = 0;
    for (const token of bar.trim().split(/\s+/).filter(Boolean)) {
      const [name, length] = token.split("/");
      const len = Number(length) || 1;
      if (name !== "r") {
        const midi = noteMidi(name);
        if (midi !== null) notes.push({ step, midi, len });
      }
      step += len;
    }
    if (step !== STEPS_PER_BAR && typeof console !== "undefined") console.warn(`Trilha ${trackId}/${sectionId}: compasso ${index + 1} com ${step} passos.`);
    return notes;
  });
}

// Converte uma música em eventos por passo.
// Na ordem da música, "A^" repete a seção com a melodia uma oitava acima e
// "A_" é uma pausa de respiro (sem melodia, bateria leve).
export function compileTrack(id) {
  const track = TRACKS[id];
  if (!track) return null;
  const events = [];
  let offset = 0;
  for (const reference of track.order) {
    const sectionId = reference.replace(/[\^_]$/, "");
    const variant = reference.endsWith("^") ? "up" : reference.endsWith("_") ? "break" : null;
    const section = track.sections[sectionId];
    const chordBars = section.chords.split("|").map(barChords);
    const leadBars = section.lead && variant !== "break" ? melodyBars(section.lead, id, sectionId) : [];
    const lift = variant === "up" && leadBars.flat().every((note) => note.midi + 12 <= 96) ? 12 : 0;
    chordBars.forEach((segments, bar) => {
      const base = offset + bar * STEPS_PER_BAR;
      for (const note of leadBars[bar] ?? []) events.push({ step: base + note.step, voice: "lead", midi: note.midi + lift, len: note.len });
      for (const note of harmonyLine(section.harm, segments)) events.push({ step: base + note.step, voice: "harm", midi: note.midi, len: note.len });
      for (const note of bassLine(section.bass, segments)) events.push({ step: base + note.step, voice: "bass", midi: note.midi, len: note.len });
      const planned = Array.isArray(section.drums) ? section.drums[bar] : section.drums;
      const style = variant === "break" ? (bar === chordBars.length - 1 ? "fill" : "half") : planned;
      for (const hit of drumBar(style)) events.push({ step: base + hit.step, voice: "drums", kind: hit.kind });
    });
    offset += chordBars.length * STEPS_PER_BAR;
  }
  const byStep = Array.from({ length: offset }, () => []);
  for (const event of events) if (event.step < offset) byStep[event.step].push(event);
  return { id, track, length: offset, byStep, stepDuration: 60 / track.bpm / 4 };
}

const GATE = { lead: 0.92, harm: 0.6, bass: 0.88 };

class TrackInstance {
  constructor(compiled, startTime) {
    const ctx = audio.context;
    this.compiled = compiled;
    this.id = compiled.id;
    this.step = 0;
    this.nextTime = startTime;
    this.finished = false;
    this.output = ctx.createGain();
    this.output.gain.value = 0.0001;
    this.output.connect(audio.musicBus);
  }

  fadeIn(seconds) {
    const time = audio.now;
    this.output.gain.cancelScheduledValues(time);
    this.output.gain.setValueAtTime(Math.max(0.0001, this.output.gain.value), time);
    this.output.gain.linearRampToValueAtTime(1, time + Math.max(0.02, seconds));
  }

  fadeOut(seconds) {
    const time = audio.now;
    this.output.gain.cancelScheduledValues(time);
    this.output.gain.setValueAtTime(Math.max(0.0001, this.output.gain.value), time);
    this.output.gain.linearRampToValueAtTime(0.0001, time + Math.max(0.02, seconds));
    this.finished = true;
    setTimeout(() => this.output.disconnect(), (seconds + 1.2) * 1000);
  }

  // Agenda as notas até "until" (tempo do áudio).
  schedule(until) {
    const { track, byStep, length, stepDuration } = this.compiled;
    while (!this.finished && this.nextTime < until) {
      if (this.step >= length) {
        if (track.loop) this.step = 0;
        else { this.finished = true; this.endTime = this.nextTime; break; }
      }
      for (const event of byStep[this.step]) this.#play(event, this.nextTime, stepDuration, track.voices);
      this.step += 1;
      this.nextTime += stepDuration;
    }
  }

  #play(event, time, stepDuration, voices) {
    if (event.voice === "drums") {
      playDrum(event.kind, { bus: this.output, time, volume: voices.drums?.volume ?? 0.24 });
      return;
    }
    const voice = voices[event.voice];
    if (!voice) return;
    const duration = event.len * stepDuration * (GATE[event.voice] ?? 0.9);
    playVoice({
      bus: this.output, wave: voice.wave, freq: midiFrequency(event.midi), time, duration,
      volume: voice.volume, vibrato: voice.vibrato ?? 0, echo: voice.echo ?? 0,
      attack: 0.004, decay: event.voice === "bass" ? 0.1 : 0.08, sustain: event.voice === "harm" ? 0.55 : 0.75,
      release: event.voice === "lead" ? 0.06 : 0.03,
    });
  }
}

class MusicPlayer {
  #compiled = new Map();
  #current = null;
  #queued = null;
  #wanted = null;
  #timer = null;

  constructor() {
    audio.onReady(() => { if (this.#wanted) this.play(this.#wanted.id, this.#wanted.options); });
  }

  get currentId() { return this.#current && !this.#current.finished ? this.#current.id : null; }
  get wantedId() { return this.#wanted?.id ?? null; }

  // Toca uma música. "afterCurrent": espera a atual (se não repetir) terminar.
  play(id, options = {}) {
    if (!TRACKS[id]) return;
    this.#wanted = { id, options };
    if (!audio.unlocked) return;
    if (this.#current && !this.#current.finished && this.#current.id === id) return;
    if (options.afterCurrent && this.#current && !this.#current.finished && !this.#current.compiled.track.loop) {
      this.#queued = id;
      this.#ensureTimer();
      return;
    }
    this.#queued = null;
    this.#start(id, options.fadeIn ?? 0.4, options.fadeOut ?? 0.8);
  }

  stop(fadeOut = 0.8) {
    this.#wanted = null;
    this.#queued = null;
    this.#current?.fadeOut(fadeOut);
    this.#current = null;
  }

  #start(id, fadeIn, fadeOut) {
    if (!this.#compiled.has(id)) this.#compiled.set(id, compileTrack(id));
    const compiled = this.#compiled.get(id);
    if (!compiled) return;
    this.#current?.fadeOut(fadeOut);
    const instance = new TrackInstance(compiled, audio.now + 0.06);
    instance.fadeIn(fadeIn);
    this.#current = instance;
    this.#ensureTimer();
    this.#tick();
  }

  #ensureTimer() {
    if (this.#timer) return;
    this.#timer = setInterval(() => this.#tick(), 50);
  }

  #tick() {
    const current = this.#current;
    if (!current) { clearInterval(this.#timer); this.#timer = null; return; }
    current.schedule(audio.now + LOOKAHEAD);
    // Música sem repetição terminou: começa a da fila (se houver).
    if (current.finished && current.endTime !== undefined && audio.now >= current.endTime - 0.05) {
      const next = this.#queued;
      this.#queued = null;
      this.#current = null;
      if (next) this.#start(next, 0.5, 0.3);
    }
  }
}

export const music = new MusicPlayer();
