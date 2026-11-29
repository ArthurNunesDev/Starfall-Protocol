// Planta da Forja Magmática: plataforma de aço no centro e quatro setores do
// complexo industrial ligados por caminhos de escória, sobre rocha vulcânica.
//
//   FUNDIÇÃO (NO) ── caminho ──╮         ╭── caminho ── REFINARIA (NE)
//                       PLATAFORMA CENTRAL
//   PEDREIRA (SO) ── caminho ──╯         ╰── caminho ── CALDEIRA (SE)

import { buildSiteLayout } from "../siteLayout.js";

const LAVA = "255,122,40";
const HOT = "255,170,70";
const SODIUM = "255,205,110";
const RED = "255,70,50";

export const PROP_LIGHTS = Object.freeze({
  smelter: [{ dx: 0, dy: -30, radius: 170, color: LAVA, intensity: 0.6, mode: "flicker" }, { dx: -68, dy: -204, radius: 40, color: RED, intensity: 0.5, mode: "blink" }],
  crucible: [{ dx: 26, dy: -20, radius: 110, color: HOT, intensity: 0.55, mode: "flicker" }, { dx: -4, dy: -100, radius: 60, color: HOT, intensity: 0.4, mode: "pulse" }],
  smokestack: [{ dx: 0, dy: -228, radius: 50, color: RED, intensity: 0.6, mode: "blink" }],
  "forge-press": [{ dx: 0, dy: -44, radius: 100, color: HOT, intensity: 0.5, mode: "pulse" }],
  "ingot-stack": [{ dx: 6, dy: -18, radius: 60, color: HOT, intensity: 0.4, mode: "pulse" }],
  "cooling-tower": [{ dx: 0, dy: -24, radius: 60, color: LAVA, intensity: 0.4, mode: "flicker" }],
  "tank-steel": [{ dx: 20, dy: -60, radius: 30, color: HOT, intensity: 0.5, mode: "blink" }],
  "tank-rust": [{ dx: 20, dy: -60, radius: 30, color: HOT, intensity: 0.5, mode: "blink" }],
  "ore-cart": [{ dx: 0, dy: -50, radius: 50, color: LAVA, intensity: 0.35, mode: "pulse" }],
  "rock-m": [{ dx: 0, dy: -20, radius: 44, color: LAVA, intensity: 0.3, mode: "pulse" }],
  "lava-pump": [{ dx: 56, dy: -20, radius: 60, color: LAVA, intensity: 0.45, mode: "pulse" }],
  "sodium-lamp": [{ dx: 22, dy: -116, radius: 140, color: SODIUM, intensity: 0.42, mode: "flicker" }],
  "control-booth": [{ dx: -10, dy: -60, radius: 70, color: LAVA, intensity: 0.35, mode: "steady" }, { dx: 34, dy: -116, radius: 26, color: RED, intensity: 0.6, mode: "blink" }],
  obsidian: [{ dx: 0, dy: -30, radius: 40, color: LAVA, intensity: 0.2, mode: "pulse" }],
  "pipe-h": [{ dx: 32, dy: -24, radius: 30, color: HOT, intensity: 0.4, mode: "pulse" }],
});

export const PROP_COLLIDERS = Object.freeze({
  smelter: { w: 196, h: 70 },
  crucible: { parts: [{ dx: -48, w: 14, h: 12 }, { dx: 48, w: 14, h: 12 }, { dx: 26, w: 60, h: 18 }] },
  smokestack: { w: 56, h: 28 },
  "cooling-tower": { w: 128, h: 50 },
  "tank-steel": { w: 84, h: 40 },
  "tank-rust": { w: 84, h: 40 },
  "pipe-h": { w: 190, h: 24 },
  "pipe-v": { w: 26, h: 186 },
  "steam-vent": { w: 40, h: 16 },
  "ore-cart": { w: 80, h: 28 },
  "ore-cart-empty": { w: 80, h: 28 },
  "forge-press": { w: 128, h: 36 },
  "ingot-stack": { w: 76, h: 28 },
  gantry: { parts: [{ dx: -96, w: 26, h: 16 }, { dx: 96, w: 26, h: 16 }] },
  "rock-l": { w: 88, h: 50 },
  "rock-m": { w: 54, h: 32 },
  obsidian: { w: 60, h: 24 },
  "lava-pump": { w: 128, h: 22 },
  barrel: { w: 30, h: 18 },
  "barrel-steel": { w: 30, h: 18 },
  "sodium-lamp": { w: 12, h: 8, dx: 0 },
  "control-booth": { w: 120, h: 50 },
  "warning-sign": { w: 8, h: 6 },
  "scrap-heap": { w: 84, h: 30 },
});

// Magma não se atravessa.
export const DECAL_COLLIDERS = Object.freeze({
  "decal-lava-l": { w: 250, h: 150 },
  "decal-lava-m": { w: 104, h: 64 },
  "decal-lava-s": { w: 54, h: 36 },
});

const SITES = Object.freeze({
  foundry: {
    floor: ["tile-steel", "tile-steel"], radius: 5.2,
    props: [
      ["smelter", -1.2, 0.6], ["crucible", 2.8, 0.4], ["forge-press", 2.6, 3.6], ["ingot-stack", -0.6, 2.6], ["ingot-stack", 0.6, 3.2],
      ["control-booth", -3.4, 3.6], ["sodium-lamp", -4.4, -1.2], ["sodium-lamp", 4.4, -1.8], ["barrel", 4.1, 1.8], ["barrel-steel", 4.5, 2.2],
    ],
    decals: [["decal-scorch", -1.0, 1.4, 0], ["decal-embers", 1.6, 1.4, 0], ["decal-scorch", 2.4, 4.0, 0]],
  },
  refinery: {
    floor: ["tile-steel", "tile-steel"], radius: 5.4,
    props: [
      ["cooling-tower", 1.6, 0.4], ["tank-steel", -2.4, -0.4], ["tank-rust", -1.0, -0.8], ["tank-steel", -2.2, 2.8], ["pipe-h", -1.6, 1.5],
      ["pipe-v", 3.8, 3.4], ["steam-vent", 0.2, 3.4], ["steam-vent", 3.6, -1.9], ["barrel", -4.2, 1.2], ["sodium-lamp", 4.6, 1.4], ["warning-sign", -0.2, -2.4],
    ],
    decals: [["decal-sulfur", 0.8, 2.4, 0], ["decal-scorch", -3.6, 3.6, 0]],
  },
  quarry: {
    floor: ["tile-ash-a", "tile-ash-b"], radius: 5.2,
    props: [
      ["gantry", 0, 0.6], ["ore-cart", -0.4, 2.0], ["ore-cart-empty", 2.6, 2.0], ["rock-l", -3.4, -0.6], ["rock-m", 3.6, -1.4],
      ["scrap-heap", -2.8, 3.2], ["rock-m", 3.8, 3.4], ["barrel", -4.4, 1.8], ["sodium-lamp", 1.4, -2.6],
    ],
    decals: [["decal-rails", -0.6, 2.2, 0], ["decal-rails", 2.4, 2.2, 0], ["decal-ash", -1.2, -1.6, 0], ["decal-ash", 2.2, 4.0, 0]],
  },
  caldera: {
    floor: ["tile-cracked-a", "tile-cracked-b"], radius: 5.0,
    props: [
      ["lava-pump", -2.6, -1.4], ["lava-pump", 2.8, 2.9], ["obsidian", 3.6, -2.0], ["obsidian", -3.8, 2.6], ["warning-sign", -1.0, -2.8],
      ["warning-sign", 1.4, 3.6], ["rock-m", 4.2, 0.6], ["steam-vent", -4.2, 0.2],
    ],
    decals: [["decal-lava-l", 0.2, 0.4, 0], ["decal-vein", -2.8, 3.8, 0], ["decal-embers", 2.2, -2.4, 0]],
  },
});

const OUTPOSTS = Object.freeze([
  { props: [["smokestack", 0, 0.2], ["barrel", 1.2, 0.6], ["barrel-steel", 1.5, 0.9], ["sodium-lamp", -1.4, 0.4]], decals: [["decal-scorch", 0, 1.0, 0]] },
  { props: [["ore-cart", 0, 0.4], ["rock-m", 1.5, -0.2], ["scrap-heap", -1.4, 0.8]], decals: [["decal-rails", 0, 0.5, 0]] },
  { props: [["tank-rust", 0, 0.2], ["steam-vent", 1.4, 0.9], ["warning-sign", -1.2, 0.6]], decals: [["decal-sulfur", 0, 1.2, 0]] },
  { props: [["obsidian", -1.2, 0.1], ["rock-l", 1.0, 0.4]], decals: [["decal-lava-m", 0, 1.6, 0], ["decal-embers", 1.4, 1.6, 0]] },
]);

const CONFIG = Object.freeze({
  seed: 0x3a63a,
  baseTiles: ["tile-basalt-a", "tile-basalt-b", "tile-basalt-c"],
  edgeTiles: ["tile-cliff-a", "tile-cliff-b"],
  edgeDepth: 1.0,
  noiseLayers: [
    { tiles: ["tile-ash-a", "tile-ash-b"], below: 0.34 },
    { tiles: ["tile-cracked-a", "tile-cracked-b"], above: 0.66 },
  ],
  trail: { tiles: ["tile-slag-a", "tile-slag-b"], width: 0.85, decals: ["decal-rails", "decal-embers", "decal-scorch"] },
  center: {
    tiles: { plain: "tile-steel", ring: "tile-steel-stripe", corner: "tile-steel-core" },
    lightColor: LAVA,
    props: [["smokestack", 5.4, -1.6], ["sodium-lamp", -4.4, 1.6], ["sodium-lamp", 4.2, 3.8], ["barrel", -4.6, -3.4], ["barrel-steel", -4.2, -3.1]],
  },
  sites: SITES,
  outposts: OUTPOSTS,
  decalScatter: [
    { pool: ["decal-lava-s", "decal-lava-s", "decal-lava-m"], count: 10, margin: 110 },
    { pool: ["decal-vein", "decal-vein-b", "decal-scorch", "decal-ash", "decal-embers", "decal-sulfur"], count: 34, rotate: true },
  ],
  propScatter: [
    { pool: ["rock-l", "rock-m", "rock-m", "rock-s", "obsidian"], count: 30, spacing: 140, companion: "rock-s" },
    { pool: ["scrap-heap", "barrel", "ore-cart-empty", "steam-vent", "warning-sign"], count: 10, spacing: 150 },
  ],
  perimeterProps: { pool: ["rock-l", "rock-m", "obsidian", "rock-s"], count: 22 },
  propLights: PROP_LIGHTS,
  propColliders: PROP_COLLIDERS,
  decalColliders: DECAL_COLLIDERS,
  decalLights: [
    { decal: "decal-lava-l", radius: 230, color: LAVA, intensity: 0.5, mode: "flicker" },
    { decal: "decal-lava-m", radius: 120, color: LAVA, intensity: 0.45, mode: "flicker" },
    { decal: "decal-lava-s", radius: 70, color: LAVA, intensity: 0.4, mode: "pulse" },
    { decal: "decal-vein", radius: 60, color: LAVA, intensity: 0.22, mode: "pulse" },
    { decal: "decal-vein-b", radius: 60, color: LAVA, intensity: 0.22, mode: "pulse" },
    { decal: "decal-embers", radius: 40, color: HOT, intensity: 0.25, mode: "flicker" },
  ],
});

const cache = new Map();

export function getMagmaLayout(world) {
  const key = `${world.width}x${world.height}`;
  if (!cache.has(key)) cache.set(key, buildSiteLayout(world, CONFIG));
  return cache.get(key);
}
