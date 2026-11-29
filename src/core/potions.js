// Poções Estelares: aparecem raramente em pontos aleatórios do mapa (no máximo
// duas de cada vez) e somem depois de 45 s. Quem pega recebe um efeito
// sorteado por 30 s. O frasco não diz qual é: o efeito só aparece ao beber.
import { additive, glow, rgba, TAU } from "./fx.js";

export const POTION_DURATION = 30;
export const POTION_LIFE = 45;

// icon: caminho SVG 24 × 24 (mesmo formato dos ícones de aprimoramento).
export const POTIONS = Object.freeze([
  { id: "furia", name: "FÚRIA", text: "2× dano", rgb: "255,86,96", icon: "M12 2c1 4 5 5 5 10a5 5 0 0 1-10 0c0-3 2-4 2-6 1 1 1 3 3 3 0-3-1-5 0-7z" },
  { id: "sabedoria", name: "SABEDORIA", text: "1,5× experiência", rgb: "110,220,255", icon: "M4 5h7v14H4zM13 5h7v14h-7M7 9h1M7 13h1M16 9h1M16 13h1" },
  { id: "pressa", name: "PRESSA", text: "+40% de velocidade e +30% de cadência", rgb: "125,255,176", icon: "M13 2L5 13h6l-1 9 8-11h-6z" },
  { id: "blindagem", name: "BLINDAGEM", text: "Recebe 50% menos dano", rgb: "232,196,120", icon: "M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z" },
  { id: "sede", name: "SEDE DE SANGUE", text: "Cada abate cura 4% da vida", rgb: "230,60,120", icon: "M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11zM9 14a3 3 0 0 0 3 3" },
  { id: "foco", name: "FOCO", text: "Habilidades recarregam 2× mais rápido", rgb: "188,165,255", icon: "M12 4a8 8 0 1 0 8 8M12 12l5-5M17 3v4h4" },
  { id: "aguia", name: "OLHO DE ÁGUIA", text: "+40% de chance de crítico", rgb: "255,214,110", icon: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM15 12a3 3 0 1 1-6 0a3 3 0 1 1 6 0" },
  { id: "gravidade", name: "GRAVIDADE", text: "Ímã 4× maior e +25% de experiência", rgb: "150,235,95", icon: "M6 3v8a6 6 0 0 0 12 0V3h-4v8a2 2 0 0 1-4 0V3z" },
]);

export function potionById(id) { return POTIONS.find((potion) => potion.id === id) ?? null; }
export function randomPotion() { return POTIONS[Math.floor(Math.random() * POTIONS.length)]; }

// Cor do líquido muda devagar: dá para ver de longe que é algo especial.
function shimmer(time, seed) {
  const index = Math.floor((time * 0.8 + seed) % POTIONS.length);
  return POTIONS[(index + POTIONS.length) % POTIONS.length].rgb;
}

// Frasco no chão: base redonda, gargalo, rolha e líquido brilhando.
export function drawPotion(ctx, potion, time) {
  const fading = potion.life < 8 && Math.floor(time * 6) % 2 === 0;
  const bob = Math.sin(time * 2.4 + potion.seed) * 3;
  const x = Math.round(potion.x); const y = Math.round(potion.y - 14 + bob);
  const rgb = shimmer(time, potion.seed);
  ctx.save();
  // Desenhado 35% maior que o tamanho base, para ser fácil de ver.
  ctx.translate(potion.x, potion.y); ctx.scale(1.35, 1.35); ctx.translate(-potion.x, -potion.y);
  ctx.globalAlpha = fading ? 0.45 : 1;
  ctx.fillStyle = "rgba(0, 0, 0, .32)";
  ctx.beginPath(); ctx.ellipse(potion.x, potion.y + 4, 11, 4, 0, 0, TAU); ctx.fill();
  additive(ctx, () => glow(ctx, x, y + 3, 30, rgb, 0.55 + 0.2 * Math.sin(time * 4 + potion.seed)));
  // Vidro.
  ctx.fillStyle = "rgba(220, 240, 255, .28)";
  ctx.beginPath(); ctx.arc(x, y + 4, 9, 0, TAU); ctx.fill();
  ctx.fillRect(x - 3, y - 9, 6, 7);
  // Líquido: metade de baixo do vidro, com a superfície balançando.
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y + 4, 8, 0, TAU); ctx.clip();
  ctx.fillStyle = `rgb(${rgb})`;
  ctx.fillRect(x - 9, y + 1 + Math.round(Math.sin(time * 5 + potion.seed)), 18, 12);
  ctx.fillStyle = "rgba(255, 255, 255, .35)";
  ctx.fillRect(x - 9, y + 1 + Math.round(Math.sin(time * 5 + potion.seed)), 18, 1);
  ctx.restore();
  // Rolha e brilho do vidro.
  ctx.fillStyle = "#b07a46";
  ctx.fillRect(x - 3, y - 12, 6, 4);
  ctx.fillStyle = "rgba(255, 255, 255, .75)";
  ctx.fillRect(x - 5, y, 2, 4);
  ctx.strokeStyle = "rgba(235, 248, 255, .8)";
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(x, y + 4, 9, 0, TAU); ctx.stroke();
  // Faíscas subindo.
  for (let i = 0; i < 3; i += 1) {
    const phase = (time * 0.7 + i / 3 + potion.seed) % 1;
    ctx.fillStyle = rgba("255,255,255", 0.8 * (1 - phase));
    ctx.fillRect(Math.round(x + Math.sin(i * 2.3 + time) * 10), Math.round(y - 10 - phase * 22), 2, 2);
  }
  ctx.restore();
}

// Facho de luz subindo da poção (ajuda a achar no meio da multidão).
export function drawPotionBeam(ctx, potion, time) {
  const rgb = shimmer(time, potion.seed);
  const pulse = 0.5 + 0.5 * Math.sin(time * 3 + potion.seed);
  additive(ctx, () => {
    const gradient = ctx.createLinearGradient(0, potion.y - 160, 0, potion.y);
    gradient.addColorStop(0, rgba(rgb, 0));
    gradient.addColorStop(1, rgba(rgb, 0.22 + 0.12 * pulse));
    ctx.fillStyle = gradient;
    ctx.fillRect(potion.x - 7, potion.y - 160, 14, 160);
  });
}

// Ícone do efeito (HUD e placar).
const iconCache = new Map();
export function potionIconPath(id) {
  if (!iconCache.has(id)) iconCache.set(id, typeof Path2D === "function" ? new Path2D(potionById(id)?.icon ?? "") : null);
  return iconCache.get(id);
}
