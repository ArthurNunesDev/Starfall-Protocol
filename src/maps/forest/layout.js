// Planta da Floresta Bioluminescente: clareira com altar antigo no centro e
// quatro locais ligados por trilhas de terra batida.
//
//   ACAMPAMENTO (NO) ── trilha ──╮         ╭── trilha ── BOSQUE GIGANTE (NE)
//                             ALTAR (centro)
//   RUÍNAS (SO) ── trilha ──────╯         ╰── trilha ── LAGO LUMINOSO (SE)

import { buildSiteLayout } from "../siteLayout.js";

const CYAN = "69,214,230";
const PINK = "224,79,193";
const MINT = "91,232,173";
const GOLD = "242,194,90";

export const PROP_LIGHTS = Object.freeze({
  "giant-tree": [{ dx: 0, dy: -170, radius: 150, color: CYAN, intensity: 0.22, mode: "pulse" }, { dx: -8, dy: -60, radius: 50, color: CYAN, intensity: 0.3, mode: "pulse" }],
  "giant-tree-pink": [{ dx: 0, dy: -170, radius: 150, color: PINK, intensity: 0.2, mode: "pulse" }, { dx: -8, dy: -60, radius: 50, color: PINK, intensity: 0.3, mode: "pulse" }],
  "small-tree": [{ dx: 0, dy: -90, radius: 70, color: MINT, intensity: 0.16, mode: "pulse" }],
  "small-tree-b": [{ dx: 0, dy: -90, radius: 70, color: MINT, intensity: 0.16, mode: "pulse" }],
  "mushroom-cyan": [{ dx: 0, dy: -90, radius: 130, color: CYAN, intensity: 0.42, mode: "pulse" }],
  "mushroom-pink": [{ dx: 0, dy: -90, radius: 130, color: PINK, intensity: 0.4, mode: "pulse" }],
  "mushroom-cluster": [{ dx: 0, dy: -24, radius: 60, color: CYAN, intensity: 0.4, mode: "pulse" }],
  "bulb-cyan": [{ dx: 0, dy: -76, radius: 70, color: CYAN, intensity: 0.5, mode: "pulse" }],
  "bulb-pink": [{ dx: 0, dy: -76, radius: 70, color: PINK, intensity: 0.5, mode: "pulse" }],
  "glow-bush": [{ dx: 0, dy: -24, radius: 50, color: MINT, intensity: 0.24, mode: "pulse" }],
  "glow-bush-b": [{ dx: 0, dy: -24, radius: 50, color: CYAN, intensity: 0.24, mode: "pulse" }],
  shrine: [{ dx: 0, dy: -100, radius: 170, color: CYAN, intensity: 0.5, mode: "pulse" }, { dx: 0, dy: -10, radius: 90, color: CYAN, intensity: 0.35, mode: "steady" }],
  "spire-cyan": [{ dx: 0, dy: -50, radius: 100, color: CYAN, intensity: 0.45, mode: "pulse" }],
  "spire-pink": [{ dx: 0, dy: -50, radius: 100, color: PINK, intensity: 0.45, mode: "pulse" }],
  "ruin-pillar": [{ dx: 0, dy: -60, radius: 50, color: CYAN, intensity: 0.3, mode: "flicker" }],
  "ruin-arch": [{ dx: 0, dy: -140, radius: 60, color: CYAN, intensity: 0.4, mode: "pulse" }],
  tent: [{ dx: 0, dy: -10, radius: 80, color: GOLD, intensity: 0.4, mode: "flicker" }],
  "tent-b": [{ dx: 0, dy: -10, radius: 80, color: GOLD, intensity: 0.4, mode: "flicker" }],
  generator: [{ dx: 20, dy: -20, radius: 50, color: MINT, intensity: 0.35, mode: "blink" }],
  "lantern-post": [{ dx: 0, dy: -84, radius: 120, color: GOLD, intensity: 0.5, mode: "flicker" }],
  scanner: [{ dx: 0, dy: -104, radius: 40, color: PINK, intensity: 0.7, mode: "blink" }],
  "seed-pod": [{ dx: 0, dy: -34, radius: 70, color: PINK, intensity: 0.45, mode: "pulse" }],
  "vine-stalk": [{ dx: 0, dy: -110, radius: 60, color: MINT, intensity: 0.3, mode: "pulse" }],
});

// Árvores e cogumelos só bloqueiam no tronco; copas ficam por cima.
export const PROP_COLLIDERS = Object.freeze({
  "giant-tree": { w: 44, h: 30 },
  "giant-tree-pink": { w: 44, h: 30 },
  "small-tree": { w: 20, h: 16 },
  "small-tree-b": { w: 20, h: 16 },
  "mushroom-cyan": { w: 26, h: 18 },
  "mushroom-pink": { w: 26, h: 18 },
  "fallen-log": { w: 150, h: 30 },
  "moss-rock-l": { w: 86, h: 48 },
  "moss-rock-m": { w: 52, h: 30 },
  "ruin-pillar": { w: 40, h: 22 },
  "ruin-pillar-broken": { w: 40, h: 22 },
  "ruin-arch": { parts: [{ dx: -66, w: 40, h: 22 }, { dx: 66, w: 40, h: 22 }] },
  "ruin-wall": { w: 166, h: 30 },
  shrine: { w: 76, h: 40 },
  "spire-cyan": { w: 54, h: 20 },
  "spire-pink": { w: 54, h: 20 },
  tent: { w: 116, h: 44 },
  "tent-b": { w: 116, h: 44 },
  generator: { w: 76, h: 40 },
  "cargo-crate": { w: 48, h: 30 },
  "lantern-post": { w: 12, h: 8 },
  scanner: { w: 20, h: 10 },
  "seed-pod": { w: 56, h: 34 },
});

export const DECAL_COLLIDERS = Object.freeze({
  "decal-pond-l": { w: 262, h: 160 },
  "decal-pond-s": { w: 54, h: 30 },
});

const SITES = Object.freeze({
  camp: {
    floor: ["tile-soil-a", "tile-soil-b"], radius: 5.0,
    props: [
      ["tent", -2.2, 0.2], ["tent-b", 1.8, -0.6], ["generator", 0.2, 2.4], ["cargo-crate", -0.9, 3.4], ["cargo-crate", -0.3, 3.7],
      ["lantern-post", -3.9, 1.6], ["lantern-post", 3.6, 1.9], ["scanner", 3.9, -2.2], ["cargo-crate", 2.6, 2.9],
    ],
    decals: [["decal-steps", 0.2, 1.1, 0], ["decal-steps", -1.6, 2.0, 90], ["decal-leaves", 2.4, 4.0, 0]],
  },
  grove: {
    floor: ["tile-moss-dense", "tile-moss-dense-b"], radius: 5.4,
    props: [
      ["giant-tree", -1.8, 0.8], ["giant-tree-pink", 2.2, -0.6], ["giant-tree", 0.6, 3.8],
      ["mushroom-cyan", -3.9, 3.2], ["mushroom-pink", 4.2, 2.6], ["mushroom-cluster", 2.1, 1.6], ["mushroom-cluster", -2.9, -2.4],
      ["bulb-cyan", -0.2, -2.6], ["bulb-pink", 3.8, -2.6],
    ],
    decals: [["decal-fungus-ring", 0.4, 1.5, 0], ["decal-flowers-pink", -3.0, 1.2, 0], ["decal-roots", -1.2, 1.4, 0], ["decal-spores", 1.8, -1.6, 0]],
  },
  ruins: {
    floor: ["tile-plate", "tile-plate"], radius: 4.8,
    props: [
      ["ruin-arch", 0, 0.2], ["ruin-wall", -2.9, 2.6], ["ruin-pillar", 2.8, -1.6], ["ruin-pillar-broken", 3.4, 1.8],
      ["ruin-pillar-broken", -3.4, -1.4], ["spire-cyan", 2.0, 3.4], ["moss-rock-m", -1.0, 3.8], ["vine-stalk", -3.9, 0.4],
    ],
    decals: [["decal-roots", 0.8, 2.2, 0], ["decal-leaves-b", -1.8, -2.4, 0]],
  },
  lake: {
    floor: ["tile-marsh-a", "tile-marsh-b"], radius: 5.0,
    props: [
      ["bulb-cyan", -3.4, -1.0], ["bulb-pink", 3.6, 1.2], ["seed-pod", -3.2, 2.8], ["glow-bush", 3.0, -2.6], ["vine-stalk", 0.6, -3.4],
      ["mushroom-cluster", -0.4, 3.6], ["small-tree", 4.0, 3.6],
    ],
    decals: [["decal-pond-l", 0, 0.2, 0], ["decal-flowers-cyan", -2.6, 3.4, 0], ["decal-flowers-mint", 2.6, -3.6, 0]],
  },
});

const OUTPOSTS = Object.freeze([
  { props: [["giant-tree", 0, 0.4], ["mushroom-cluster", 1.4, 0.9], ["bulb-cyan", -1.4, 0.8]], decals: [["decal-fungus-ring", 0, 1.4, 0]] },
  { props: [["ruin-pillar-broken", -0.8, 0], ["ruin-pillar", 0.9, 0.3], ["moss-rock-m", 0, 1.2]], decals: [["decal-roots", 0, 0.8, 0]] },
  { props: [["tent-b", 0, 0], ["lantern-post", 1.6, 0.6], ["cargo-crate", -1.5, 0.7]], decals: [["decal-steps", 0, 1.2, 0]] },
  { props: [["spire-pink", 0, 0.2], ["spire-cyan", 1.2, 0.8], ["seed-pod", -1.3, 0.6]], decals: [["decal-spores", 0, 1.0, 0]] },
]);

const CONFIG = Object.freeze({
  seed: 0xf0e57,
  baseTiles: ["tile-moss-a", "tile-moss-b", "tile-moss-c"],
  edgeTiles: ["tile-thicket-a", "tile-thicket-b"],
  edgeDepth: 1.1,
  noiseLayers: [
    { tiles: ["tile-marsh-a", "tile-marsh-b"], below: 0.33 },
    { tiles: ["tile-roots-a", "tile-roots-b"], above: 0.68 },
  ],
  trail: { tiles: ["tile-soil-a", "tile-soil-b"], width: 0.8, decals: ["decal-leaves", "decal-leaves-b", "decal-steps"] },
  center: {
    tiles: { plain: "tile-plate", ring: "tile-plate-rune", corner: "tile-plate-glow" },
    lightColor: CYAN,
    props: [["shrine", 5.4, -1.4], ["lantern-post", -4.3, 1.8], ["ruin-pillar-broken", -4.4, -3.6], ["bulb-cyan", 4.4, 4.2]],
  },
  sites: SITES,
  outposts: OUTPOSTS,
  decalScatter: [
    { pool: ["decal-flowers-cyan", "decal-flowers-pink", "decal-flowers-mint", "decal-flowers-cyan"], count: 34 },
    { pool: ["decal-leaves", "decal-leaves-b", "decal-roots", "decal-spores", "decal-fungus-ring"], count: 26, rotate: true },
    { pool: ["decal-pond-s", "decal-pond-s", "decal-pond-l"], count: 5, margin: 120 },
  ],
  propScatter: [
    { pool: ["giant-tree", "giant-tree-pink", "small-tree", "small-tree-b", "small-tree"], count: 22, spacing: 170 },
    { pool: ["mushroom-cyan", "mushroom-pink", "mushroom-cluster", "glow-bush", "glow-bush-b", "bulb-cyan", "bulb-pink"], count: 22, spacing: 130 },
    { pool: ["moss-rock-l", "moss-rock-m", "moss-rock-s", "fallen-log"], count: 14, spacing: 150, companion: "moss-rock-s" },
    { pool: ["spire-cyan", "spire-pink", "seed-pod", "vine-stalk"], count: 6, spacing: 160 },
  ],
  perimeterProps: { pool: ["small-tree", "small-tree-b", "glow-bush", "giant-tree", "moss-rock-m"], count: 22 },
  propLights: PROP_LIGHTS,
  propColliders: PROP_COLLIDERS,
  decalColliders: DECAL_COLLIDERS,
  decalLights: [
    { decal: "decal-pond-l", radius: 200, color: CYAN, intensity: 0.16, mode: "pulse" },
    { decal: "decal-fungus-ring", radius: 60, color: CYAN, intensity: 0.28, mode: "pulse" },
  ],
});

const cache = new Map();

export function getForestLayout(world) {
  const key = `${world.width}x${world.height}`;
  if (!cache.has(key)) cache.set(key, buildSiteLayout(world, CONFIG));
  return cache.get(key);
}
