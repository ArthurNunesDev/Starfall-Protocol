import { Obstacles } from "../core/Obstacles.js";
import { getContainmentLayout } from "./containment/layout.js";

// Obstáculos sólidos de cada mapa. Por enquanto só o Setor de Contenção tem
// estruturas com colisão; nos demais mapas o cenário é apenas decorativo.
export function createObstacles(mapId, world) {
  if (mapId === "containment") return new Obstacles(getContainmentLayout(world).colliders, world);
  return null;
}
