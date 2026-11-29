// Mostra na barra inferior da partida o mapa e o tamanho realmente em jogo.
export function showMapInfo(map, size) {
  const element = document.querySelector("#game-map-info");
  if (!element || !map || !size) return;
  element.textContent = `${map.name.toLocaleUpperCase("pt-BR")} · ${size.width} × ${size.height}`;
}
