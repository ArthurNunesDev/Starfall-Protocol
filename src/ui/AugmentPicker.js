import { weaponIconCanvas } from "../core/weaponSprites.js";
import { AUGMENT_ICONS } from "../core/augmentIcons.js";
import { RARITIES } from "../core/Augments.js";
import { sfx } from "../audio/sfx.js";

const SVG_NS = "http://www.w3.org/2000/svg";

function icon(name) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute("d", AUGMENT_ICONS[name] ?? AUGMENT_ICONS.star);
  svg.append(path);
  return svg;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Tela de escolha de aprimoramento: 3 cartas sobre a partida pausada (5 na
// escolha de arma depois de um chefe). Clique, toque ou teclas 1 a 5 escolhem;
// R rerrola as cartas.
const DIGITS = ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5"];
const NUMPAD = ["Numpad1", "Numpad2", "Numpad3", "Numpad4", "Numpad5"];
class AugmentPicker {
  #root = null;
  #waiting = null;
  #handlers = null;
  #locked = false;
  #signature = "";
  #timer = null;
  #timerShown = -1;

  #handleKey = (event) => {
    // Com o menu de pausa aberto por cima, as teclas são dele.
    if (!this.#handlers || this.#root?.hidden || document.body.classList.contains("game-paused")) return;
    const index = DIGITS.includes(event.code) ? DIGITS.indexOf(event.code) : NUMPAD.indexOf(event.code);
    if (index >= 0) {
      event.preventDefault();
      this.#pick(index);
    } else if (event.code === "KeyR") {
      event.preventDefault();
      this.#reroll();
    }
  };

  #mount() {
    if (this.#root) return;
    const viewport = document.querySelector(".game-viewport");
    if (!viewport) return;
    this.#root = element("div", "augment-overlay");
    this.#root.hidden = true;
    this.#root.setAttribute("role", "dialog");
    this.#root.setAttribute("aria-modal", "true");
    this.#root.setAttribute("aria-label", "Escolha um aprimoramento");
    this.#waiting = element("div", "augment-waiting", "ALIADO ESCOLHENDO UM APRIMORAMENTO…");
    this.#waiting.hidden = true;
    viewport.append(this.#root, this.#waiting);
    window.addEventListener("keydown", this.#handleKey);
  }

  get isOpen() { return Boolean(this.#root && !this.#root.hidden); }

  // data: { level, cards, rerolls, owned, synergies }  handlers: { onPick(index), onReroll() }
  open(data, handlers) {
    this.#mount();
    if (!this.#root) return;
    this.#handlers = handlers;
    // Mesma oferta de antes (o convidado recebe a oferta a cada snapshot): não redesenha.
    const signature = JSON.stringify([data.level, data.bonus ?? false, data.cards.map((card) => card.id), data.rerolls, data.owned.map((item) => `${item.id}${item.rank}`)]);
    if (this.isOpen && signature === this.#signature) return;
    const rerolled = this.isOpen && this.#signature && signature !== this.#signature;
    this.#signature = signature;
    this.#locked = false;
    this.#render(data, rerolled);
    this.#root.hidden = false;
    this.#waiting.hidden = true;
  }

  close() {
    if (!this.#root) return;
    this.#root.hidden = true;
    this.#handlers = null;
    this.#signature = "";
  }

  // Tempo que falta para escolher (remaining em segundos, de um total).
  setTimer(remaining, total) {
    const timer = this.#timer;
    if (!timer || !this.isOpen || !Number.isFinite(remaining)) return;
    timer.root.hidden = false;
    const ratio = Math.max(0, Math.min(1, remaining / Math.max(1, total)));
    timer.bar.style.setProperty("--left", ratio.toFixed(3));
    const seconds = Math.max(0, Math.ceil(remaining));
    if (seconds === this.#timerShown) return;
    this.#timerShown = seconds;
    timer.label.textContent = seconds > 0 ? `${seconds} s para escolher · depois sai uma carta aleatória` : "Escolhendo uma carta aleatória…";
    timer.root.classList.toggle("is-urgent", seconds <= 5);
    if (seconds > 0 && seconds <= 5 && !this.#locked) sfx.play("tick");
  }

  // Partida pausada porque o aliado está escolhendo.
  setWaiting(visible) {
    this.#mount();
    if (this.#waiting) this.#waiting.hidden = !visible || this.isOpen;
  }

  #pick(index) {
    if (this.#locked || !this.#handlers) return;
    const card = this.#root.querySelectorAll(".augment-card")[index];
    if (!card) return;
    this.#locked = true;
    card.classList.add("is-chosen");
    sfx.play("augmentPick");
    const handlers = this.#handlers;
    // Pequena pausa para a carta escolhida aparecer antes de fechar.
    setTimeout(() => handlers.onPick(index), document.body.classList.contains("reduce-motion") ? 0 : 220);
  }

  #reroll() {
    if (this.#locked || !this.#handlers) return;
    sfx.play("reroll");
    this.#handlers.onReroll?.();
  }

  #render({ level, cards, rerolls, owned, synergies = [], bonus = false }, rerolled) {
    const weaponPick = bonus === "weapon";
    const panel = element("div", `augment-panel${weaponPick ? " augment-panel--weapon" : ""}`);
    const header = element("div", "augment-header");
    // Escolha de nível; depois de um chefe, a escolha é da arma (sem nível).
    const eyebrow = weaponPick ? "CHEFE DERROTADO · EVOLUA SUA ARMA OU TROQUE POR UMA NOVA"
      : `NÍVEL ${level} ALCANÇADO · +10 DE VIDA MÁXIMA`;
    this.#root.setAttribute("aria-label", weaponPick ? "Escolha sua arma" : "Escolha um aprimoramento");
    header.append(element("p", `augment-eyebrow${weaponPick ? " augment-eyebrow--core" : ""}`, eyebrow), element("h3", "augment-title", weaponPick ? "ESCOLHA SUA ARMA" : "ESCOLHA UM APRIMORAMENTO"));
    // Relógio da escolha: quando zera, uma das cartas sai sozinha.
    const timer = element("div", "augment-timer");
    const bar = element("span", "augment-timer__bar");
    const label = element("span", "augment-timer__text");
    timer.append(bar, label);
    timer.hidden = true;
    header.append(timer);
    this.#timer = { root: timer, bar, label };
    this.#timerShown = -1;
    const list = element("div", `augment-cards${cards.length > 3 ? " augment-cards--wide" : ""}`);
    cards.forEach((card, index) => {
      const rarity = RARITIES[card.rarity] ?? RARITIES.silver;
      const button = element("button", `augment-card augment-card--${card.rarity}${card.evolve ? " augment-card--evolve" : ""}${rerolled ? " is-rerolled" : ""}`);
      button.type = "button";
      button.style.setProperty("--rarity", rarity.rgb);
      button.style.animationDelay = `${index * 70}ms`;
      // Arma nova: o desenho da própria arma no lugar do ícone.
      const weaponArt = card.weaponId ? weaponIconCanvas(card.weaponId) : null;
      const art = element("span", `augment-card__icon${weaponArt ? " augment-card__icon--weapon" : ""}`);
      art.append(weaponArt ?? icon(card.icon));
      const rank = card.rarity === "weapon" ? "TROCAR DE ARMA"
        : card.id === "evolucao"
        ? `NÍVEL ${card.nextRank} DE ${card.max}`
        : card.max > 1
          ? (card.nextRank === 1 ? `NOVO · ATÉ ${card.max}×` : `NÍVEL ${card.nextRank} DE ${card.max}`)
          : "ÚNICO";
      const tags = element("span", "augment-card__tags");
      tags.append(element("span", `augment-card__tag${card.tag === "COMBO" ? " augment-card__tag--combo" : ""}`, card.tag));
      if (card.combo && card.tag !== "COMBO") tags.append(element("span", "augment-card__tag augment-card__tag--combo", "COMBO"));
      button.append(
        element("span", "augment-card__key", String(index + 1)),
        element("span", "augment-card__rarity", card.evolve ? "EVOLUÇÃO!" : rarity.label),
        art,
        element("strong", "augment-card__name", card.name),
        tags,
        element("p", "augment-card__text", card.text),
      );
      if (card.combo && card.requiresText) button.append(element("span", "augment-card__requires", `✓ Combina com ${card.requiresText}`));
      if (card.note) button.append(element("span", "augment-card__note", card.note));
      // Sinergias que esta carta ajuda a completar.
      if (card.traitChips?.length) {
        const chips = element("span", "augment-card__traits");
        for (const chip of card.traitChips) {
          const node = element("span", `augment-trait${chip.unlocks ? " augment-trait--unlock" : ""}`, `${chip.name} ${chip.count}/${chip.goal}`);
          node.style.setProperty("--trait", chip.rgb);
          if (chip.unlocks) node.title = `Ativa: ${chip.unlocks}`;
          chips.append(node);
        }
        button.append(chips);
        const unlock = card.traitChips.find((chip) => chip.unlocks);
        if (unlock) {
          const note = element("span", "augment-card__unlock", `Ativa ${unlock.name}: ${unlock.unlocks}`);
          note.style.setProperty("--trait", unlock.rgb);
          button.append(note);
        }
      }
      button.append(
        element("span", "augment-card__rank", rank),
        element("span", "augment-card__total", card.nextRank > 1 && card.id !== "evolucao" && card.rarity !== "weapon" ? `Total: ${card.totalText}` : card.totalText),
      );
      button.addEventListener("click", () => this.#pick(index));
      list.append(button);
    });
    const footer = element("div", "augment-footer");
    const reroll = element("button", "augment-reroll");
    reroll.type = "button";
    reroll.disabled = rerolls <= 0;
    reroll.append(element("span", "", "⟳ REROLAR"), element("b", "", String(rerolls)));
    reroll.addEventListener("click", () => this.#reroll());
    footer.append(reroll, element("span", "augment-hint", `${cards.map((card, index) => index + 1).join(" · ")} escolhem  /  R rerrola`));
    panel.append(header, list, footer);
    if (synergies.length) {
      const strip = element("div", "augment-synergies");
      strip.append(element("span", "augment-owned__label", "SINERGIAS"));
      for (const synergy of synergies) {
        const active = synergy.tiers.filter((tier) => tier.active).length;
        const next = synergy.tiers.find((tier) => !tier.active);
        const node = element("span", `augment-synergy${active ? " is-active" : ""}`);
        node.style.setProperty("--trait", synergy.rgb);
        node.append(element("b", "", synergy.name), element("span", "", next ? `${synergy.count}/${next.count}` : "MÁX"));
        node.title = synergy.tiers.map((tier) => `${tier.active ? "✔" : "○"} ${tier.count}: ${tier.text}`).join("\n");
        strip.append(node);
      }
      panel.append(strip);
    }
    if (owned.length) {
      const strip = element("div", "augment-owned");
      strip.append(element("span", "augment-owned__label", "SEUS APRIMORAMENTOS"));
      for (const item of owned) {
        const chip = element("span", "augment-chip");
        chip.style.setProperty("--rarity", (RARITIES[item.rarity] ?? RARITIES.silver).rgb);
        chip.title = `${item.name}${item.rank > 1 ? ` (${item.rank}×)` : ""}`;
        chip.append(icon(item.icon));
        if (item.rank > 1) chip.append(element("b", "", String(item.rank)));
        strip.append(chip);
      }
      panel.append(strip);
    }
    this.#root.replaceChildren(panel);
  }
}

export const augmentPicker = new AugmentPicker();
