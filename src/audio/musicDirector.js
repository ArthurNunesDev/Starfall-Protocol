// Escolhe a música pela tela aberta e pelo estado da partida:
// abertura no carregamento, tema do menu nas telas de menu, uma música por
// mapa, a do chefe enquanto um Colosso estiver vivo e a de derrota.
import { audio } from "./AudioEngine.js";
import { music } from "./MusicPlayer.js";
import { MAP_TRACKS } from "./tracks.js";

// Atualizado pela partida (anfitrião ou convidado) a cada quadro desenhado.
export const gameAudioState = { mapId: null, boss: false };

let requested = null;

function target() {
  const screen = document.body.dataset.activeScreen;
  if (!screen) return null;
  if (screen === "startup-screen") return document.body.classList.contains("startup-pressed") ? "intro" : null;
  if (screen === "game-screen") return gameAudioState.boss ? "boss" : MAP_TRACKS[gameAudioState.mapId] ?? "containment";
  if (screen === "death-screen") return "gameover";
  return "menu";
}

export function updateMusic() {
  audio.setDucked(document.body.classList.contains("game-paused") && document.body.dataset.activeScreen === "game-screen");
  const id = target();
  if (!id || id === requested) return;
  requested = id;
  // O tema de abertura termina antes do menu começar (sem corte no meio).
  music.play(id, { afterCurrent: id === "menu" && music.currentId === "intro", fadeIn: id === "boss" ? 0.15 : 0.5 });
}

export function startMusicDirector() {
  new MutationObserver(updateMusic).observe(document.body, { attributes: true, attributeFilter: ["data-active-screen", "class"] });
  setInterval(updateMusic, 300);
  audio.onReady(() => { requested = null; updateMusic(); });
  updateMusic();
}
