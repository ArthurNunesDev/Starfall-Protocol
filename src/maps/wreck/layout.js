// Planta do Cemitério Orbital: plataforma de resgate no centro de um asteroide
// onde naves destruídas foram largadas, com quatro áreas ligadas por vias de arrasto.
//
//   PÁTIO DE SUCATA (NO) ── via ──╮         ╭── via ── FRAGATA (NE)
//                          PLATAFORMA DE RESGATE
//   REATOR EXPOSTO (SO) ── via ──╯         ╰── via ── CAMPO DE SATÉLITES (SE)

import { buildSiteLayout } from "../siteLayout.js";

const VIOLET = "160,110,240";
const SOFT = "191,164,231";
const ORANGE = "255,154,60";
const RED = "255,90,106";
const WHITE = "220,228,240";

export const PROP_LIGHTS = Object.freeze({
  frigate: [{ dx: 132, dy: -60, radius: 90, color: VIOLET, intensity: 0.45, mode: "pulse" }, { dx: 60, dy: -110, radius: 70, color: ORANGE, intensity: 0.4, mode: "flicker" }],
  cockpit: [{ dx: -24, dy: -60, radius: 50, color: WHITE, intensity: 0.2, mode: "flicker" }],
  thruster: [{ dx: 48, dy: -50, radius: 90, color: VIOLET, intensity: 0.5, mode: "pulse" }],
  satellite: [{ dx: 0, dy: -106, radius: 30, color: RED, intensity: 0.7, mode: "blink" }],
  "satellite-b": [{ dx: 0, dy: -106, radius: 30, color: RED, intensity: 0.7, mode: "blink" }],
  "magnet-crane": [{ dx: 62, dy: -80, radius: 70, color: VIOLET, intensity: 0.45, mode: "pulse" }],
  compactor: [{ dx: 18, dy: -62, radius: 50, color: VIOLET, intensity: 0.35, mode: "blink" }],
  "loader-husk": [{ dx: 0, dy: -90, radius: 50, color: VIOLET, intensity: 0.4, mode: "flicker" }],
  "relay-tower": [{ dx: 0, dy: -206, radius: 40, color: VIOLET, intensity: 0.7, mode: "blink" }],
  "reactor-core": [{ dx: 0, dy: -80, radius: 190, color: VIOLET, intensity: 0.55, mode: "pulse" }],
  "fuel-cell": [{ dx: 0, dy: -36, radius: 50, color: VIOLET, intensity: 0.4, mode: "pulse" }],
  "void-crystal": [{ dx: 0, dy: -40, radius: 90, color: SOFT, intensity: 0.4, mode: "pulse" }],
  "violet-beacon": [{ dx: 0, dy: -60, radius: 80, color: VIOLET, intensity: 0.55, mode: "blink" }],
  "container-blue": [{ dx: -28, dy: -50, radius: 30, color: WHITE, intensity: 0.2, mode: "steady" }],
});

export const PROP_COLLIDERS = Object.freeze({
  frigate: { parts: [{ dx: -52, w: 212, h: 72 }, { dx: 84, w: 40, h: 30 }, { dx: 132, w: 60, h: 64 }] },
  cockpit: { w: 120, h: 50 },
  thruster: { w: 104, h: 44 },
  satellite: { w: 60, h: 16 },
  "satellite-b": { w: 60, h: 16 },
  "container-rust": { w: 124, h: 44 },
  "container-blue": { w: 124, h: 44 },
  "container-green": { w: 124, h: 44 },
  "container-stack": { w: 130, h: 44 },
  "magnet-crane": { w: 68, h: 26, dx: -24 },
  "scrap-pile-l": { w: 120, h: 36 },
  "scrap-pile-m": { w: 70, h: 22 },
  compactor: { w: 144, h: 50 },
  "loader-husk": { w: 100, h: 34 },
  "relay-tower": { w: 36, h: 14 },
  "reactor-core": { w: 120, h: 30 },
  "fuel-cell": { w: 28, h: 14 },
  "asteroid-l": { w: 88, h: 50 },
  "asteroid-m": { w: 52, h: 30 },
  "void-crystal": { w: 50, h: 18 },
  "violet-beacon": { w: 10, h: 8 },
  drum: { w: 30, h: 18 },
  "drum-violet": { w: 30, h: 18 },
});

const SITES = Object.freeze({
  yard: {
    floor: ["tile-gravel-a", "tile-gravel-b"], radius: 5.2,
    props: [
      ["container-stack", -2.6, -0.2], ["container-blue", -0.2, -1.4], ["container-green", -2.4, 3.2], ["magnet-crane", 1.8, 1.6],
      ["compactor", 2.8, -1.2], ["scrap-pile-l", 0.2, 3.6], ["scrap-pile-m", 3.6, 3.4], ["drum", -4.2, 1.6], ["drum-violet", -3.9, 1.9],
    ],
    decals: [["decal-drag", 0.4, 0.4, 0], ["decal-bolts", 2.6, 2.8, 0], ["decal-oil", -0.6, 2.0, 0]],
  },
  frigate: {
    floor: ["tile-deck-a", "tile-deck-b"], radius: 5.6,
    props: [
      ["frigate", -0.6, 0.6], ["cockpit", -2.4, 3.6], ["thruster", 3.2, 3.4], ["scrap-pile-m", 0.8, 3.8], ["scrap-pile-m", 4.2, -1.8],
      ["violet-beacon", -4.4, -1.6], ["drum", 4.6, 1.2],
    ],
    decals: [["decal-impact-l", -0.4, 1.4, 0], ["decal-hull", 2.6, 1.8, 0], ["decal-hull", -3.6, 1.6, 0], ["decal-cables", 1.2, 2.4, 0]],
  },
  reactor: {
    floor: ["tile-deck-a", "tile-deck-b"], radius: 5.0,
    props: [
      ["reactor-core", 0, 0.4], ["fuel-cell", -2.0, 1.6], ["fuel-cell", -2.5, 2.0], ["fuel-cell", 2.2, 1.8], ["loader-husk", 2.8, -1.4],
      ["violet-beacon", -3.6, -1.4], ["violet-beacon", 3.8, 3.2], ["container-rust", -2.4, 3.8], ["drum-violet", 1.0, 3.6],
    ],
    decals: [["decal-leak", -0.4, 1.6, 0], ["decal-leak", 1.6, 2.6, 0], ["decal-cables", -1.8, -0.4, 0], ["decal-impact-m", 2.8, 0.6, 0]],
  },
  relay: {
    floor: ["tile-pad", "tile-pad"], radius: 5.2,
    props: [
      ["relay-tower", 0.2, 0.2], ["satellite", -2.6, -0.8], ["satellite-b", 2.8, -1.2], ["satellite", -2.2, 3.0], ["void-crystal", 3.0, 2.6],
      ["void-crystal", -4.2, 1.2], ["asteroid-m", 1.4, 3.8], ["cockpit", 4.0, 0.8],
    ],
    decals: [["decal-impact-m", -0.8, 2.0, 0], ["decal-cables", 1.2, 1.0, 0], ["decal-hull", -1.0, -2.4, 0]],
  },
});

const OUTPOSTS = Object.freeze([
  { props: [["container-rust", 0, 0.2], ["drum", 1.4, 0.7], ["violet-beacon", -1.5, 0.3]], decals: [["decal-drag", 0, 1.1, 0]] },
  { props: [["thruster", 0, 0.4], ["scrap-pile-m", 1.5, 0.9]], decals: [["decal-impact-m", -0.6, 1.0, 0]] },
  { props: [["satellite", 0, 0.3], ["asteroid-m", 1.4, 0.7]], decals: [["decal-bolts", 0, 1.1, 0]] },
  { props: [["void-crystal", -0.6, 0.2], ["void-crystal", 0.8, 0.6], ["asteroid-l", 0, -0.9]], decals: [["decal-leak", 0, 1.2, 0]] },
]);

const CONFIG = Object.freeze({
  seed: 0x0bb17,
  baseTiles: ["tile-rock-a", "tile-rock-b", "tile-rock-c"],
  edgeTiles: ["tile-scrapwall-a", "tile-scrapwall-b"],
  edgeDepth: 1.0,
  noiseLayers: [
    { tiles: ["tile-gravel-a", "tile-gravel-b"], below: 0.34 },
    { tiles: ["tile-plating-a", "tile-plating-b"], above: 0.73 },
  ],
  trail: { tiles: ["tile-road-a", "tile-road-b"], width: 0.8, decals: ["decal-drag", "decal-drag-b", "decal-bolts"] },
  center: {
    tiles: { plain: "tile-pad", ring: "tile-pad-strip", corner: "tile-pad-light" },
    lightColor: VIOLET,
    props: [["container-blue", 5.6, -1.6], ["violet-beacon", -4.3, 1.6], ["violet-beacon", 4.3, 3.8], ["drum", -4.5, -3.4], ["drum-violet", -4.1, -3.1]],
  },
  sites: SITES,
  outposts: OUTPOSTS,
  decalScatter: [
    { pool: ["decal-impact-s", "decal-impact-s", "decal-impact-m", "decal-impact-m", "decal-impact-l"], count: 26, satellites: { "decal-impact-l": "decal-impact-s" } },
    { pool: ["decal-hull", "decal-bolts", "decal-oil", "decal-cables", "decal-leak"], count: 28, rotate: true },
  ],
  propScatter: [
    { pool: ["asteroid-l", "asteroid-m", "asteroid-m", "asteroid-s"], count: 26, spacing: 140, companion: "asteroid-s" },
    { pool: ["scrap-pile-l", "scrap-pile-m", "scrap-pile-m", "drum", "container-rust", "container-green"], count: 14, spacing: 160 },
    { pool: ["void-crystal", "thruster", "satellite-b", "cockpit"], count: 6, spacing: 180 },
  ],
  perimeterProps: { pool: ["scrap-pile-l", "scrap-pile-m", "asteroid-m", "asteroid-l"], count: 22 },
  propLights: PROP_LIGHTS,
  propColliders: PROP_COLLIDERS,
  decalLights: [
    { decal: "decal-leak", radius: 80, color: VIOLET, intensity: 0.4, mode: "pulse" },
  ],
});

const cache = new Map();

export function getWreckLayout(world) {
  const key = `${world.width}x${world.height}`;
  if (!cache.has(key)) cache.set(key, buildSiteLayout(world, CONFIG));
  return cache.get(key);
}
