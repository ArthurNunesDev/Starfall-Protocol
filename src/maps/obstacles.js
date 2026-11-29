import { Obstacles } from "../core/Obstacles.js";
import { getContainmentLayout } from "./containment/layout.js";
import { getLunarLayout } from "./lunar/layout.js";
import { getForestLayout } from "./forest/layout.js";
import { getMagmaLayout } from "./magma/layout.js";
import { getCryoLayout } from "./cryo/layout.js";
import { getWreckLayout } from "./wreck/layout.js";

// Obstáculos sólidos de cada mapa com cenário próprio. Num mapa sem
// cenário em pixel art, nada bloqueia o movimento.
const LAYOUTS = Object.freeze({
  containment: getContainmentLayout,
  "lunar-wastes": getLunarLayout,
  bioforest: getForestLayout,
  "magma-forge": getMagmaLayout,
  "cryo-lab": getCryoLayout,
  "orbital-graveyard": getWreckLayout,
});

export function createObstacles(mapId, world) {
  const getLayout = LAYOUTS[mapId];
  return getLayout ? new Obstacles(getLayout(world).colliders, world) : null;
}
