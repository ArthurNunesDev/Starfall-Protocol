// Placar da partida (segure Tab, como no LoL): cada operador com nível, abates,
// mortes, dano causado, vida, aprimoramentos e poções ativas. No co-op mostra
// todo o esquadrão (até 5); no solo, só você. Atualiza 4 vezes por segundo enquanto aberto.
import { AUGMENT_ICONS } from "../core/augmentIcons.js";
import { RARITIES } from "../core/Augments.js";
import { OPERATORS } from "../data/operators.js";
import { potionById } from "../core/potions.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const REFRESH = 250;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function icon(path) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const node = document.createElementNS(SVG_NS, "path");
  node.setAttribute("d", path);
  svg.append(node);
  return svg;
}

function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds || 0));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

// 2400 → "2,4 mil"
function formatDamage(value) {
  const amount = Math.round(value || 0);
  if (amount >= 1_000_000) return `${(amount / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`;
  if (amount >= 10_000) return `${Math.round(amount / 1000).toLocaleString("pt-BR")} mil`;
  if (amount >= 1000) return `${(amount / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`;
  return amount.toLocaleString("pt-BR");
}

const RARITY_ORDER = ["stellar", "prismatic", "evolution", "gold", "silver"];

class Scoreboard {
  #root = null;
  #provider = null;
  #timer = 0;
  #signature = "";

  // provider(): dados do placar ({ mapName, wave, elapsed, level, kills, players }) ou null.
  bind(provider) { this.#provider = provider; }

  get isOpen() { return Boolean(this.#root && !this.#root.hidden); }

  open() {
    const root = this.#build();
    if (!root.hidden) return;
    root.hidden = false;
    this.#signature = "";
    this.#refresh();
    this.#timer = window.setInterval(() => this.#refresh(), REFRESH);
  }

  close() {
    if (!this.#root || this.#root.hidden) return;
    this.#root.hidden = true;
    window.clearInterval(this.#timer);
    this.#timer = 0;
  }

  toggle() { if (this.isOpen) this.close(); else this.open(); }

  #build() {
    if (this.#root) return this.#root;
    const host = document.querySelector(".game-viewport") ?? document.body;
    const root = element("section", "scoreboard");
    root.hidden = true;
    root.setAttribute("aria-label", "Placar da partida");
    host.append(root);
    this.#root = root;
    return root;
  }

  #refresh() {
    const data = this.#provider?.();
    const root = this.#root;
    if (!root) return;
    // Só redesenha quando algo mudou (as dicas dos ícones continuam aparecendo).
    const signature = JSON.stringify(data, (key, value) => (typeof value === "number" ? Math.round(value) : value));
    if (signature === this.#signature) return;
    this.#signature = signature;
    root.replaceChildren();
    if (!data) return;
    const panel = element("div", "scoreboard__panel");

    const header = element("header", "scoreboard__header");
    header.append(element("h2", "scoreboard__title", "Placar"));
    const meta = element("dl", "scoreboard__meta");
    const squad = data.players.length > 1;
    const metaItems = [["Mapa", data.mapName], ["Wave", String(data.wave).padStart(2, "0")], ["Tempo", formatTime(data.elapsed)]];
    if (squad) metaItems.push(["Jogadores", String(data.players.length)]);
    for (const [label, value] of metaItems) {
      const item = element("div", "scoreboard__meta-item");
      item.append(element("dt", "", label), element("dd", "", value));
      meta.append(item);
    }
    header.append(meta);

    const table = element("div", "scoreboard__table");
    table.setAttribute("role", "table");
    const head = element("div", "scoreboard__row scoreboard__row--head");
    head.setAttribute("role", "row");
    for (const label of ["Operador", "Nível", "Abates", "Mortes", "Dano", "Aprimoramentos e poções"]) {
      const cell = element("span", "scoreboard__cell", label);
      cell.setAttribute("role", "columnheader");
      head.append(cell);
    }
    table.append(head);
    for (const player of data.players) table.append(this.#row(player, squad));

    const footer = element("footer", "scoreboard__footer");
    const total = data.players.reduce((sum, player) => sum + player.kills, 0);
    const kills = `${total} ${total === 1 ? "abate" : "abates"}`;
    footer.append(element("span", "", squad ? `Esquadrão: ${kills}` : kills), element("span", "scoreboard__hint", "Solte Tab para fechar"));
    panel.append(header, table, footer);
    root.append(panel);
  }

  #row(player, squad) {
    const operator = OPERATORS.find((entry) => entry.id === player.characterId) ?? OPERATORS[0];
    const row = element("div", `scoreboard__row ${player.self ? "is-self" : "is-ally"}${player.alive ? "" : " is-down"}`);
    row.setAttribute("role", "row");
    // Cada aliado na cor da vaga dele (a mesma da etiqueta na arena).
    if (!player.self && player.color) row.style.setProperty("--ally", player.color);

    const cellWho = element("div", "scoreboard__cell scoreboard__who");
    const sprite = element("span", `scoreboard__sprite op-sprite op-sprite--bust op-sprite--${operator.id}`);
    sprite.setAttribute("aria-hidden", "true");
    const name = element("div", "scoreboard__name");
    const title = element("strong", "", operator.name);
    const who = player.self ? (player.label && squad ? `VOCÊ · ${player.label}` : "VOCÊ") : player.label ?? "ALIADO";
    const tag = element("span", "scoreboard__tag", player.alive ? who : `${who} · CAÍDO`);
    title.append(" ", tag);
    const ratio = Math.max(0, Math.min(1, player.health / Math.max(1, player.maxHealth)));
    const bar = element("span", "scoreboard__health");
    bar.style.setProperty("--hp", ratio.toFixed(3));
    bar.setAttribute("aria-label", `Vida ${Math.ceil(player.health)} de ${Math.round(player.maxHealth)}`);
    const vitals = element("span", "scoreboard__vitals");
    vitals.append(bar, element("span", "", `${Math.max(0, Math.ceil(player.health))}/${Math.round(player.maxHealth)}`));
    // Escolhendo aprimoramento (co-op): aparece no lugar da classe.
    name.append(title, vitals, player.choosing && player.alive
      ? element("small", "scoreboard__choosing", "Escolhendo aprimoramento…")
      : element("small", "", operator.className));
    cellWho.append(sprite, name);

    const number = (value, className = "") => {
      const cell = element("span", `scoreboard__cell scoreboard__number ${className}`.trim(), value);
      cell.setAttribute("role", "cell");
      return cell;
    };

    const loadout = element("div", "scoreboard__cell scoreboard__loadout");
    const augments = [...player.augments].sort((a, b) => RARITY_ORDER.indexOf(a.rarity) - RARITY_ORDER.indexOf(b.rarity));
    for (const augment of augments) {
      const rgb = RARITIES[augment.rarity]?.rgb ?? "200,210,220";
      const chip = element("span", "scoreboard__chip");
      chip.style.setProperty("--rgb", rgb);
      chip.title = `${augment.name}${augment.rank > 1 ? ` · nível ${augment.rank}` : ""}`;
      chip.append(icon(AUGMENT_ICONS[augment.icon] ?? AUGMENT_ICONS.star));
      if (augment.rank > 1) chip.append(element("b", "", String(augment.rank)));
      loadout.append(chip);
    }
    if (!augments.length) loadout.append(element("span", "scoreboard__empty", "Nenhum aprimoramento ainda"));
    for (const buff of player.buffs ?? []) {
      const potion = potionById(buff.id);
      if (!potion) continue;
      const pill = element("span", "scoreboard__buff");
      pill.style.setProperty("--rgb", potion.rgb);
      pill.title = potion.text;
      pill.append(icon(potion.icon), element("span", "", `${potion.name} ${Math.ceil(buff.remaining)} s`));
      loadout.append(pill);
    }

    row.append(cellWho, number(String(player.level ?? 1), "is-level"), number(String(player.kills), "is-kills"), number(String(player.deaths), player.deaths > 0 ? "is-deaths" : ""), number(formatDamage(player.damage)), loadout);
    return row;
  }
}

export const scoreboard = new Scoreboard();
