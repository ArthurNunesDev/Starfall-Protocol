export const MAPS = Object.freeze([
  { id: "containment", name: "Setor de Contenção", subtitle: "Instalação orbital abandonada", theme: "station", colors: { floor: "#071321", grid: "rgba(75,151,183,.10)", edge: "rgba(105,229,245,.55)", accent: "#69e5f5" } },
  { id: "lunar-wastes", name: "Ermos Lunares", subtitle: "Crateras e destroços sob céu morto", theme: "lunar", colors: { floor: "#171b29", grid: "rgba(166,178,205,.10)", edge: "rgba(179,196,226,.55)", accent: "#b3c4e2" } },
  { id: "bioforest", name: "Floresta Bioluminescente", subtitle: "Vegetação alienígena de luz viva", theme: "forest", colors: { floor: "#071a19", grid: "rgba(75,205,155,.09)", edge: "rgba(91,235,174,.55)", accent: "#5be8ad" } },
  { id: "magma-forge", name: "Forja Magmática", subtitle: "Complexo industrial sobre rios de magma", theme: "magma", colors: { floor: "#21100f", grid: "rgba(255,116,75,.09)", edge: "rgba(255,126,80,.58)", accent: "#ff8054" } },
  { id: "cryo-lab", name: "Laboratório Criogênico", subtitle: "Setor congelado tomado pelo gelo", theme: "cryo", colors: { floor: "#0b1b2b", grid: "rgba(111,210,255,.11)", edge: "rgba(133,224,255,.6)", accent: "#85e0ff" } },
  { id: "orbital-graveyard", name: "Cemitério Orbital", subtitle: "Naves destruídas e campos de sucata", theme: "wreck", colors: { floor: "#15151f", grid: "rgba(179,156,212,.09)", edge: "rgba(191,164,231,.55)", accent: "#bfa4e7" } },
]);

export const MAP_SIZES = Object.freeze([
  { id: "small", name: "Pequeno", width: 2200, height: 1600, multiplier: 1 },
  { id: "medium", name: "Médio", width: 2800, height: 2000, multiplier: 1.25 },
  { id: "large", name: "Grande", width: 3600, height: 2600, multiplier: 1.5 },
  { id: "huge", name: "Enorme", width: 4400, height: 3200, multiplier: 2 },
]);

export const DEFAULT_MAP = MAPS[0];
export const DEFAULT_MAP_SIZE = MAP_SIZES[1];

export function resolveMap(id) {
  return MAPS.find((map) => map.id === id) ?? DEFAULT_MAP;
}

export function resolveMapSize(id) {
  return MAP_SIZES.find((size) => size.id === id) ?? DEFAULT_MAP_SIZE;
}

export function createWorld(size) {
  return Object.freeze({ width: size.width, height: size.height });
}
