import { MapScenery } from "./MapScenery.js";
import { getContainmentLayout } from "./containment/layout.js";
import { getLunarLayout } from "./lunar/layout.js";
import { getForestLayout } from "./forest/layout.js";
import { getMagmaLayout } from "./magma/layout.js";
import { getCryoLayout } from "./cryo/layout.js";
import { getWreckLayout } from "./wreck/layout.js";

// Cenários em pixel art dos seis mapas (um mapa fora desta lista usaria o desenho original).
// Uma instância por mapa: o atlas é carregado uma vez para os dois modos de jogo.
const SCENERIES = Object.freeze({
  containment: new MapScenery({
    atlasUrl: new URL("../../assets/sprites/maps/containment/atlas.json", import.meta.url),
    getLayout: getContainmentLayout,
  }),
  // Sol baixo e sem atmosfera: sombras mais longas e mais escuras.
  "lunar-wastes": new MapScenery({
    atlasUrl: new URL("../../assets/sprites/maps/lunar/atlas.json", import.meta.url),
    getLayout: getLunarLayout,
    shadow: { alpha: 0.42, skew: -0.85, squash: -0.42 },
    vignette: "3, 5, 14",
    dust: true,
  }),
  // Noite na mata: luz difusa, sombras curtas e fracas, bordas esverdeadas.
  bioforest: new MapScenery({
    atlasUrl: new URL("../../assets/sprites/maps/forest/atlas.json", import.meta.url),
    getLayout: getForestLayout,
    shadow: { alpha: 0.3, skew: -0.35, squash: -0.22 },
    vignette: "1, 10, 9",
  }),
  // Calor do magma: sombras curtas, ar avermelhado nas bordas e brasas no ar.
  "magma-forge": new MapScenery({
    atlasUrl: new URL("../../assets/sprites/maps/magma/atlas.json", import.meta.url),
    getLayout: getMagmaLayout,
    shadow: { alpha: 0.36, skew: -0.45, squash: -0.26 },
    vignette: "20, 4, 2",
  }),
  // Frio: sombras azuladas e suaves, bordas escuras e neve caindo devagar.
  "cryo-lab": new MapScenery({
    atlasUrl: new URL("../../assets/sprites/maps/cryo/atlas.json", import.meta.url),
    getLayout: getCryoLayout,
    shadow: { alpha: 0.3, skew: -0.55, squash: -0.3 },
    vignette: "2, 8, 20",
    dust: true,
  }),
  // Asteroide sem ar: sombras longas e duras e brilho violeta da nebulosa nas bordas.
  "orbital-graveyard": new MapScenery({
    atlasUrl: new URL("../../assets/sprites/maps/wreck/atlas.json", import.meta.url),
    getLayout: getWreckLayout,
    shadow: { alpha: 0.4, skew: -0.8, squash: -0.4 },
    vignette: "12, 4, 24",
    dust: true,
  }),
});

export function getScenery(mapId) {
  return SCENERIES[mapId] ?? null;
}

export function loadSceneries() {
  return Promise.all(Object.values(SCENERIES).map((scenery) => scenery.load()));
}
