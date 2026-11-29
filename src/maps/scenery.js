import { MapScenery } from "./MapScenery.js";
import { getContainmentLayout } from "./containment/layout.js";
import { getLunarLayout } from "./lunar/layout.js";

// Cenários em pixel art já prontos. Mapas fora desta lista usam o desenho original.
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
});

export function getScenery(mapId) {
  return SCENERIES[mapId] ?? null;
}

export function loadSceneries() {
  return Promise.all(Object.values(SCENERIES).map((scenery) => scenery.load()));
}
