// Planta do Laboratório Criogênico: plataforma de pouso no centro e quatro
// setores do laboratório ligados por passarelas aquecidas, no meio da neve.
//
//   CÁPSULAS (NO) ── passarela ──╮         ╭── passarela ── NÚCLEO (NE)
//                          PLATAFORMA CENTRAL
//   COMUNICAÇÕES (SO) ── passarela ──╯    ╰── passarela ── GELEIRA (SE)

import { buildSiteLayout } from "../siteLayout.js";

const CYAN = "95,227,255";
const ICE = "166,226,246";
const AMBER = "255,179,71";
const RED = "255,90,100";

export const PROP_LIGHTS = Object.freeze({
  "cryo-pod": [{ dx: 0, dy: -60, radius: 70, color: CYAN, intensity: 0.4, mode: "pulse" }],
  "cryo-pod-broken": [{ dx: 0, dy: -60, radius: 50, color: RED, intensity: 0.4, mode: "blink" }],
  "lab-module": [{ dx: 0, dy: -76, radius: 120, color: CYAN, intensity: 0.22, mode: "steady" }, { dx: 30, dy: -60, radius: 40, color: AMBER, intensity: 0.5, mode: "steady" }],
  "lab-module-wide": [{ dx: 0, dy: -76, radius: 150, color: CYAN, intensity: 0.22, mode: "steady" }, { dx: 48, dy: -60, radius: 40, color: AMBER, intensity: 0.5, mode: "steady" }],
  "server-rack": [{ dx: 0, dy: -50, radius: 50, color: CYAN, intensity: 0.3, mode: "flicker" }],
  "cryo-reactor": [{ dx: 0, dy: -180, radius: 90, color: CYAN, intensity: 0.6, mode: "pulse" }, { dx: 0, dy: -90, radius: 170, color: CYAN, intensity: 0.3, mode: "pulse" }],
  "coolant-tank": [{ dx: 0, dy: -40, radius: 60, color: CYAN, intensity: 0.35, mode: "pulse" }],
  "ice-crystal-l": [{ dx: 0, dy: -60, radius: 110, color: ICE, intensity: 0.26, mode: "pulse" }],
  "ice-crystal-m": [{ dx: 0, dy: -40, radius: 70, color: ICE, intensity: 0.22, mode: "pulse" }],
  "icicle-spire": [{ dx: 0, dy: -50, radius: 60, color: ICE, intensity: 0.2, mode: "pulse" }],
  heater: [{ dx: 0, dy: -64, radius: 130, color: AMBER, intensity: 0.5, mode: "flicker" }],
  "radar-mast": [{ dx: 0, dy: -198, radius: 36, color: RED, intensity: 0.7, mode: "blink" }],
  "snow-dish": [{ dx: 30, dy: -120, radius: 30, color: AMBER, intensity: 0.6, mode: "blink" }],
  snowcat: [{ dx: 74, dy: -50, radius: 70, color: AMBER, intensity: 0.4, mode: "flicker" }],
  specimen: [{ dx: 0, dy: -28, radius: 50, color: "214,115,192", intensity: 0.4, mode: "pulse" }],
});

export const PROP_COLLIDERS = Object.freeze({
  "cryo-pod": { w: 44, h: 18 },
  "cryo-pod-broken": { w: 44, h: 18 },
  "lab-module": { w: 160, h: 60 },
  "lab-module-wide": { w: 232, h: 60 },
  "server-rack": { w: 44, h: 18 },
  "cryo-reactor": { w: 150, h: 40 },
  "coolant-tank": { w: 68, h: 30 },
  "ice-crystal-l": { w: 90, h: 30 },
  "ice-crystal-m": { w: 56, h: 20 },
  "icicle-spire": { w: 46, h: 18 },
  "ice-boulder-l": { w: 88, h: 50 },
  "ice-boulder-m": { w: 54, h: 30 },
  "snow-crate": { w: 50, h: 30 },
  heater: { w: 12, h: 8 },
  "radar-mast": { w: 30, h: 14 },
  "snow-dish": { w: 48, h: 14 },
  snowcat: { w: 176, h: 40 },
  barrier: { w: 116, h: 20 },
  specimen: { w: 52, h: 22 },
});

// Fendas no gelo não se atravessam.
export const DECAL_COLLIDERS = Object.freeze({
  "decal-crevasse": { w: 280, h: 30 },
  "decal-crevasse-s": { w: 136, h: 26 },
});

const SITES = Object.freeze({
  vault: {
    floor: ["tile-deck", "tile-deck"], radius: 5.2,
    props: [
      ["lab-module-wide", -0.6, -1.4], ["cryo-pod", -3.0, 1.6], ["cryo-pod", -1.9, 1.6], ["cryo-pod-broken", -0.8, 1.6], ["cryo-pod", 0.3, 1.6],
      ["cryo-pod", -3.0, 3.6], ["cryo-pod-broken", -1.9, 3.6], ["cryo-pod", -0.8, 3.6], ["cryo-pod", 0.3, 3.6],
      ["server-rack", 2.6, 1.2], ["server-rack", 3.1, 1.2], ["specimen", 3.0, 3.2], ["heater", 4.2, -1.6],
    ],
    decals: [["decal-cables", 1.6, 2.4, 0], ["decal-boots", -1.2, 2.6, 0]],
  },
  reactor: {
    floor: ["tile-deck", "tile-deck"], radius: 5.2,
    props: [
      ["cryo-reactor", 0.2, 0.8], ["coolant-tank", -2.6, -0.4], ["coolant-tank", 2.9, -0.2], ["coolant-tank", -2.8, 2.6],
      ["barrier", 0.2, 3.4], ["server-rack", 3.2, 2.6], ["heater", -4.2, 1.2], ["snow-crate", 3.8, 3.8],
    ],
    decals: [["decal-cables", -1.4, 1.4, 0], ["decal-cables", 1.8, 1.2, 0], ["decal-coolant", -1.6, 3.6, 0], ["decal-coolant", 2.0, 4.0, 0]],
  },
  comms: {
    floor: ["tile-walk-a", "tile-walk-b"], radius: 5.0,
    props: [
      ["snow-dish", -1.8, 0.6], ["radar-mast", 2.4, -0.8], ["lab-module", 1.6, 2.8], ["heater", -3.4, 2.8], ["snow-crate", -1.6, 3.4],
      ["snow-crate", -1.0, 3.7], ["barrier", -2.6, -2.4], ["server-rack", 4.0, 1.2],
    ],
    decals: [["decal-cables", 0.4, 0.8, 0], ["decal-boots", -0.2, 2.2, 90], ["decal-sled", 2.0, 4.4, 0]],
  },
  glacier: {
    floor: ["tile-blackice-a", "tile-blackice-b"], radius: 5.2,
    props: [
      ["ice-crystal-l", -1.4, -0.6], ["ice-crystal-m", 2.4, -1.8], ["icicle-spire", 3.6, 0.4], ["snowcat", 2.4, 4.1], ["ice-boulder-l", -3.2, 2.4],
      ["ice-crystal-m", -3.6, -2.2], ["specimen", 0.4, 0.8], ["ice-boulder-m", 4.4, 1.8],
    ],
    decals: [["decal-crevasse", 0.4, 1.9, 0], ["decal-puddle", 2.6, 0.8, 0], ["decal-frost", -2.6, 0.6, 0], ["decal-sled-b", 0.8, 4.6, 0]],
  },
});

const OUTPOSTS = Object.freeze([
  { props: [["heater", -0.8, 0], ["snow-crate", 0.8, 0.4], ["snow-crate", 1.2, 0.8]], decals: [["decal-boots", 0, 1.0, 0]] },
  { props: [["ice-crystal-l", 0, 0.2], ["ice-boulder-m", 1.4, 0.6]], decals: [["decal-frost", -1.2, 1.0, 0]] },
  { props: [["radar-mast", 0, 0], ["barrier", 1.4, 0.8]], decals: [["decal-cables", 0, 0.8, 0]] },
  { props: [["cryo-pod-broken", -0.6, 0], ["coolant-tank", 0.8, 0.2]], decals: [["decal-coolant", 0, 1.0, 0]] },
]);

const CONFIG = Object.freeze({
  seed: 0xc4a0,
  baseTiles: ["tile-snow-a", "tile-snow-b", "tile-snow-c"],
  edgeTiles: ["tile-glacier-a", "tile-glacier-b"],
  edgeDepth: 1.0,
  noiseLayers: [
    { tiles: ["tile-blackice-a", "tile-blackice-b"], below: 0.33 },
    { tiles: ["tile-drift-a", "tile-drift-b"], above: 0.67 },
  ],
  trail: { tiles: ["tile-walk-a", "tile-walk-b"], width: 0.75, decals: ["decal-sled", "decal-sled-b", "decal-boots", "decal-cables"] },
  center: {
    tiles: { plain: "tile-deck", ring: "tile-deck-strip", corner: "tile-deck-light" },
    lightColor: CYAN,
    props: [["heater", -4.3, 1.4], ["heater", 4.3, -1.8], ["snow-crate", -4.4, -3.4], ["snow-crate", -3.9, -3.2], ["barrier", 5.0, 3.8]],
  },
  sites: SITES,
  outposts: OUTPOSTS,
  decalScatter: [
    { pool: ["decal-crevasse", "decal-crevasse-s", "decal-crevasse-s"], count: 8, margin: 110, rotate: false },
    { pool: ["decal-frost", "decal-frost-b", "decal-puddle", "decal-sled", "decal-boots"], count: 30 },
  ],
  propScatter: [
    { pool: ["ice-boulder-l", "ice-boulder-m", "ice-boulder-m", "ice-boulder-s"], count: 24, spacing: 140, companion: "ice-boulder-s" },
    { pool: ["ice-crystal-l", "ice-crystal-m", "icicle-spire"], count: 14, spacing: 160 },
    { pool: ["snow-crate", "barrier", "heater", "cryo-pod-broken"], count: 6, spacing: 160 },
  ],
  perimeterProps: { pool: ["ice-boulder-l", "ice-boulder-m", "ice-crystal-m", "icicle-spire"], count: 22 },
  propLights: PROP_LIGHTS,
  propColliders: PROP_COLLIDERS,
  decalColliders: DECAL_COLLIDERS,
  decalLights: [
    { decal: "decal-coolant", radius: 50, color: CYAN, intensity: 0.3, mode: "pulse" },
  ],
});

const cache = new Map();

export function getCryoLayout(world) {
  const key = `${world.width}x${world.height}`;
  if (!cache.has(key)) cache.set(key, buildSiteLayout(world, CONFIG));
  return cache.get(key);
}
