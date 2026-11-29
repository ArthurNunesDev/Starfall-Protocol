// Trilha sonora em 8 bits (composições originais).
// Cada música: andamento, vozes e seções. Em cada seção há um acorde por
// compasso ("Am" ou dois na mesma barra: "Am:8 D:8") e a melodia em notas
// "Nota/duração" (duração em semicolcheias; 16 = um compasso; "r" = pausa).
// Baixo, arpejo e bateria saem de estilos prontos (ver MusicPlayer.js).

const LEAD = { wave: "pulse25", volume: 0.14, vibrato: 14, echo: 0.45 };
const SOFT_LEAD = { wave: "pulse12", volume: 0.13, vibrato: 12, echo: 0.5 };
const ARP = { wave: "pulse12", volume: 0.055 };
const BASS = { wave: "triangle", volume: 0.3 };

export const TRACKS = Object.freeze({
  // 1. Abertura: tema principal, toca uma vez no carregamento.
  intro: {
    title: "Queda Estelar", bpm: 132, loop: false,
    voices: { lead: { ...LEAD, volume: 0.15 }, harm: ARP, bass: BASS, drums: { volume: 0.24 } },
    order: ["A"],
    sections: {
      A: {
        chords: "Dm | Bb | C | A | Dm | Bb | Gm:8 A:8 | Dm",
        lead: "D4/2 F4/2 A4/2 D5/2 F5/4 E5/2 D5/2 | D5/4 F5/2 D5/2 Bb4/4 F4/4 | E5/4 G5/2 E5/2 C5/4 G4/4 | C#5/6 E5/2 A5/8"
          + " | F5/4 E5/2 D5/2 A4/4 D5/4 | D5/2 F5/2 Bb5/4 A5/2 G5/2 F5/4 | G5/4 Bb5/4 A5/4 C#6/4 | D6/12 r/4",
        harm: "up16", bass: "root8",
        drums: ["half", "half", "half", "fill", "rock", "rock", "rock", "end"],
      },
    },
  },

  // 2. Menu: calmo, para escolher operador e mapa.
  menu: {
    title: "Estação Orbital", bpm: 100, loop: true,
    voices: { lead: SOFT_LEAD, harm: { ...ARP, volume: 0.05 }, bass: { ...BASS, volume: 0.26 }, drums: { volume: 0.16 } },
    order: ["A", "B", "A^", "B"],
    sections: {
      A: {
        chords: "Am | F | C | G | Am | F | Dm | E",
        lead: "E5/6 D5/2 C5/4 B4/4 | A4/6 C5/2 F5/8 | E5/6 D5/2 C5/4 G4/4 | B4/6 D5/2 G5/8"
          + " | A5/4 G5/2 E5/2 C5/4 E5/4 | F5/4 E5/2 C5/2 A4/8 | D5/4 F5/4 A5/4 G5/4 | G#5/8 B5/4 E5/4",
        harm: "updown8", bass: "walk", drums: "soft",
      },
      B: {
        chords: "F | G | Em | Am | F | G | E | E",
        lead: "C5/2 F5/2 A5/4 G5/2 F5/2 E5/4 | D5/2 G5/2 B5/4 A5/2 G5/2 D5/4 | E5/4 G5/4 B5/4 G5/4 | A5/8 E5/4 C5/4"
          + " | F5/4 A5/4 C6/4 A5/4 | G5/4 B5/4 D6/4 B5/4 | G#5/4 B5/4 E6/4 D6/4 | B5/8 G#5/4 E5/4",
        harm: "updown8", bass: "walk", drums: ["half", "half", "half", "half", "half", "half", "half", "fill"],
      },
    },
  },

  // 3. Setor de Contenção: ação direta.
  containment: {
    title: "Protocolo de Contenção", bpm: 148, loop: true,
    voices: { lead: LEAD, harm: ARP, bass: BASS, drums: { volume: 0.26 } },
    order: ["A", "B", "A^", "B", "A_"],
    sections: {
      A: {
        chords: "Em | C | D | Bm | Em | C | D | Bm",
        lead: "E5/2 E5/2 G5/2 E5/2 B5/4 A5/2 G5/2 | E5/2 E5/2 G5/2 E5/2 C6/4 B5/2 G5/2 | F#5/2 F#5/2 A5/2 F#5/2 D6/4 C6/2 A5/2 | B5/6 A5/2 F#5/4 D5/4"
          + " | E5/2 E5/2 G5/2 E5/2 B5/4 A5/2 G5/2 | E5/2 E5/2 G5/2 E5/2 C6/4 B5/2 G5/2 | A5/2 B5/2 A5/2 F#5/2 D5/4 F#5/4 | F#5/4 D5/4 B4/8",
        harm: "up16", bass: "root8", drums: ["crash", "drive", "drive", "drive", "drive", "drive", "drive", "fill"],
      },
      B: {
        chords: "C | D | Em | Em | C | D | B | B",
        lead: "G5/4 C6/4 B5/2 A5/2 G5/4 | F#5/4 A5/4 D6/4 A5/4 | G5/2 F#5/2 E5/4 B4/4 E5/4 | E5/12 r/4"
          + " | E5/2 G5/2 C6/2 E6/2 D6/4 C6/4 | D6/2 C6/2 B5/2 A5/2 F#5/4 D5/4 | D#5/4 F#5/4 B5/4 A5/4 | B5/8 F#5/4 D#5/4",
        harm: "up16", bass: "gallop", drums: ["crash", "drive", "drive", "drive", "drive", "drive", "drive", "fill"],
      },
    },
  },

  // 4. Ermos Lunares: espacial, com notas longas e eco.
  lunar: {
    title: "Mar da Tranquilidade", bpm: 116, loop: true,
    voices: { lead: { ...SOFT_LEAD, volume: 0.14, vibrato: 18, echo: 0.6 }, harm: { ...ARP, volume: 0.05 }, bass: BASS, drums: { volume: 0.2 } },
    order: ["A", "B", "A_", "B"],
    sections: {
      A: {
        chords: "Dm | G | Dm | G | Am | C | G | A",
        lead: "A5/8 F5/4 D5/4 | B5/8 G5/4 D5/4 | A5/4 C6/4 A5/4 F5/4 | G5/12 r/4"
          + " | E5/8 C5/4 A4/4 | G5/8 E5/4 C5/4 | D5/4 G5/4 B5/4 D6/4 | C#6/12 r/4",
        harm: "updown8", bass: "drone", drums: "space",
      },
      B: {
        chords: "Bb | C | Dm | Dm | Bb | C | A | A",
        lead: "D6/8 Bb5/4 F5/4 | E6/8 C6/4 G5/4 | F6/4 E6/4 D6/4 A5/4 | D6/16"
          + " | F5/4 Bb5/4 D6/4 C6/4 | E5/4 G5/4 C6/4 Bb5/4 | A5/8 C#6/4 E6/4 | E6/8 C#6/4 A5/4",
        harm: "updown8", bass: "drone", drums: ["space", "space", "half", "half", "half", "half", "half", "fill"],
      },
    },
  },

  // 5. Floresta Bioluminescente: saltitante e luminosa.
  forest: {
    title: "Bosque de Luz", bpm: 132, loop: true,
    voices: { lead: { ...LEAD, wave: "pulse50", volume: 0.12 }, harm: { ...ARP, volume: 0.05 }, bass: BASS, drums: { volume: 0.22 } },
    order: ["A", "B", "A^", "B"],
    sections: {
      A: {
        chords: "G | C | Em | D | G | C | Am:8 D:8 | G",
        lead: "D5/2 G5/2 B5/2 G5/2 D6/4 B5/4 | E5/2 G5/2 C6/2 G5/2 E6/4 C6/4 | B5/2 G5/2 E5/2 G5/2 B5/4 G5/4 | A5/2 F#5/2 D5/2 F#5/2 A5/8"
          + " | B5/4 A5/2 G5/2 D5/4 G5/4 | C6/4 B5/2 A5/2 G5/4 E5/4 | A5/4 C6/4 D6/4 F#5/4 | G5/12 r/4",
        harm: "up16", bass: "bounce", drums: "four",
      },
      B: {
        chords: "C | D | Bm | Em | C | D | G | G",
        lead: "E6/4 D6/2 C6/2 G5/8 | F#6/4 E6/2 D6/2 A5/8 | D6/4 C#6/2 B5/2 F#5/8 | G5/2 A5/2 B5/2 D6/2 E6/8"
          + " | C6/2 E6/2 G6/4 E6/2 C6/2 G5/4 | D6/2 F#6/2 A6/4 F#6/2 D6/2 A5/4 | B5/4 D6/4 G6/8 | G6/4 D6/4 B5/4 G5/4",
        harm: "up16", bass: "bounce", drums: ["four", "four", "four", "four", "four", "four", "four", "fill"],
      },
    },
  },

  // 6. Forja Magmática: pesada e rápida.
  magma: {
    title: "Coração da Forja", bpm: 156, loop: true,
    voices: { lead: { ...LEAD, volume: 0.13 }, harm: { wave: "pulse25", volume: 0.05 }, bass: { ...BASS, volume: 0.32 }, drums: { volume: 0.27 } },
    order: ["A", "B", "A_", "A", "B"],
    sections: {
      A: {
        chords: "Cm | Cm | Ab | Bb | Cm | Cm | Ab:8 G:8 | G",
        lead: "C5/2 C5/2 Eb5/2 C5/2 G5/2 F5/2 Eb5/2 D5/2 | C5/2 C5/2 Eb5/2 C5/2 Bb5/4 G5/4 | Ab5/2 G5/2 Eb5/2 C5/2 Ab5/4 C6/4 | Bb5/4 D6/4 F6/4 D6/4"
          + " | C5/2 C5/2 Eb5/2 C5/2 G5/2 F5/2 Eb5/2 D5/2 | C6/4 Bb5/2 G5/2 Eb5/4 G5/4 | Ab5/4 C6/4 B5/4 D6/4 | G5/8 B5/4 D6/4",
        harm: "power8", bass: "gallop", drums: ["crash", "metal", "metal", "metal", "metal", "metal", "metal", "fill"],
      },
      B: {
        chords: "Ab | Bb | Gm | Cm | Ab | Bb | G | G",
        lead: "C6/4 Eb6/4 Ab6/8 | D6/4 F6/4 Bb6/8 | Bb5/4 D6/4 G6/4 F6/4 | Eb6/8 D6/4 C6/4"
          + " | Ab5/2 C6/2 Eb6/2 C6/2 Ab5/2 C6/2 Eb6/4 | Bb5/2 D6/2 F6/2 D6/2 Bb5/2 D6/2 F6/4 | B5/4 D6/4 G6/4 F6/4 | G6/8 D6/4 B5/4",
        harm: "power8", bass: "gallop", drums: ["crash", "metal", "metal", "metal", "metal", "metal", "metal", "fill"],
      },
    },
  },

  // 7. Laboratório Criogênico: fria, com "sinos" de pulso fino.
  cryo: {
    title: "Zero Absoluto", bpm: 124, loop: true,
    voices: { lead: { ...SOFT_LEAD, volume: 0.13, echo: 0.6 }, harm: { ...ARP, volume: 0.05 }, bass: BASS, drums: { volume: 0.2 } },
    order: ["A", "B", "A_", "B"],
    sections: {
      A: {
        chords: "F#m | D | A | E | F#m | D | Bm | C#",
        lead: "C#6/4 A5/4 F#5/4 A5/4 | D6/4 A5/4 F#5/4 A5/4 | E6/4 C#6/4 A5/4 C#6/4 | B5/8 G#5/8"
          + " | F#6/4 E6/2 C#6/2 A5/8 | F#6/4 E6/2 D6/2 A5/8 | D6/4 C#6/2 B5/2 F#5/4 B5/4 | C#6/8 G#5/4 F5/4",
        harm: "updown8", bass: "walk", drums: "half",
      },
      B: {
        chords: "D | E | C#m | F#m | D | E | C# | C#",
        lead: "A5/2 D6/2 F#6/4 E6/4 D6/4 | B5/2 E6/2 G#6/4 F#6/4 E6/4 | E6/4 C#6/4 G#5/4 C#6/4 | A5/4 C#6/4 F#6/8"
          + " | F#6/4 A6/4 F#6/4 D6/4 | G#6/4 B6/4 G#6/4 E6/4 | F6/4 G#6/4 C#7/8 | C#7/8 G#6/4 F6/4",
        harm: "updown8", bass: "walk", drums: ["half", "half", "half", "half", "rock", "rock", "rock", "fill"],
      },
    },
  },

  // 8. Cemitério Orbital: melancólica, mas com pressa.
  wreck: {
    title: "Sucata Estelar", bpm: 140, loop: true,
    voices: { lead: LEAD, harm: ARP, bass: BASS, drums: { volume: 0.24 } },
    order: ["A", "B", "A^", "B"],
    sections: {
      A: {
        chords: "Bm | G | D | A | Bm | G | Em | F#",
        lead: "F#5/4 D5/4 B4/4 D5/4 | G5/4 D5/4 B4/4 G5/4 | A5/6 F#5/2 D5/8 | E5/4 C#5/4 A4/4 C#5/4"
          + " | B5/4 A5/2 F#5/2 D5/4 F#5/4 | G5/4 F#5/2 D5/2 B4/8 | E5/4 G5/4 B5/4 G5/4 | A#5/8 F#5/8",
        harm: "up16", bass: "root8", drums: ["crash", "rock", "rock", "rock", "rock", "rock", "rock", "fill"],
      },
      B: {
        chords: "G | A | F#m | Bm | G | A | F# | F#",
        lead: "B5/4 D6/4 G6/4 F#6/4 | E6/4 C#6/4 A5/8 | C#6/4 A5/4 F#5/4 A5/4 | B5/8 D6/4 F#6/4"
          + " | G6/4 F#6/4 D6/4 B5/4 | A5/4 C#6/4 E6/4 C#6/4 | A#5/4 C#6/4 F#6/8 | F#6/8 C#6/4 A#5/4",
        harm: "up16", bass: "root8", drums: ["crash", "rock", "rock", "rock", "rock", "rock", "rock", "fill"],
      },
    },
  },

  // 9. Chefe (Colosso): rápida e tensa.
  boss: {
    title: "Colosso", bpm: 172, loop: true,
    voices: { lead: { ...LEAD, volume: 0.13 }, harm: { wave: "pulse25", volume: 0.05 }, bass: { ...BASS, volume: 0.32 }, drums: { volume: 0.28 } },
    order: ["A", "B", "A^", "B"],
    sections: {
      A: {
        chords: "Em | F | Em | F | Em | F | G:8 F:8 | E",
        lead: "E5/2 F5/2 E5/2 B4/2 E5/2 G5/2 F5/2 E5/2 | F5/2 A5/2 F5/2 C5/2 F5/2 A5/2 C6/4 | B5/2 A5/2 G5/2 F5/2 E5/4 B4/4 | C6/2 B5/2 A5/2 G5/2 F5/8"
          + " | E6/4 B5/2 G5/2 E5/4 G5/4 | F6/4 C6/2 A5/2 F5/4 A5/4 | G5/2 B5/2 D6/4 F5/2 A5/2 C6/4 | G#5/4 B5/4 E6/8",
        harm: "up16", bass: "gallop", drums: ["crash", "metal", "metal", "metal", "metal", "metal", "metal", "fill"],
      },
      B: {
        chords: "Am | Bb | Am | Bb | F | G | E | E",
        lead: "A5/2 C6/2 E6/2 C6/2 A5/2 C6/2 E6/4 | Bb5/2 D6/2 F6/2 D6/2 Bb5/2 D6/2 F6/4 | E6/4 D6/2 C6/2 A5/8 | F6/4 E6/2 D6/2 Bb5/8"
          + " | A5/4 C6/4 F6/4 C6/4 | B5/4 D6/4 G6/4 D6/4 | G#6/4 F6/4 E6/4 D6/4 | E6/8 B5/4 G#5/4",
        harm: "up16", bass: "gallop", drums: ["crash", "metal", "metal", "metal", "metal", "metal", "metal", "fill"],
      },
    },
  },

  // 10. Derrota: curta e triste, toca uma vez.
  gameover: {
    title: "Sinal Perdido", bpm: 72, loop: false,
    voices: { lead: { ...SOFT_LEAD, volume: 0.14, vibrato: 20 }, harm: { wave: "pulse12", volume: 0.06 }, bass: { ...BASS, volume: 0.26 }, drums: { volume: 0.1 } },
    order: ["A"],
    sections: {
      A: {
        chords: "Am | F | Dm | E:8 Am:8",
        lead: "E5/4 C5/4 A4/8 | F5/4 C5/4 A4/8 | D5/4 F5/4 A5/4 G5/4 | G#4/8 A4/8",
        harm: "pad", bass: "drone", drums: "none",
      },
    },
  },
});

// Música de cada mapa.
export const MAP_TRACKS = Object.freeze({
  containment: "containment",
  "lunar-wastes": "lunar",
  bioforest: "forest",
  "magma-forge": "magma",
  "cryo-lab": "cryo",
  "orbital-graveyard": "wreck",
});
