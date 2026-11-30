import { slotKeyLabel } from "../core/keybinds.js";
import { SLOT_KEYS, normalizeLoadout, operatorWithLoadout, variantsFor } from "../data/loadouts.js";

const CATEGORY_LABELS = Object.freeze({
  ofensiva: "Ofensiva",
  defensiva: "Defensiva",
  mobilidade: "Mobilidade",
  passiva: "Passiva",
  controle: "Controle",
  ultimate: "Ultimate",
});

function createElement(tag, className = "", text = null) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== null) element.textContent = String(text);
  return element;
}

function renderStats(stats) {
  const list = createElement("dl", "operator-sheet__stats");
  for (const item of stats) {
    list.append(
      createElement("dt", "", item.label),
      createElement("dd", "", item.value),
    );
  }
  return list;
}

function renderSection(title, ...children) {
  const section = createElement("section", "operator-sheet__section");
  section.append(createElement("h3", "operator-sheet__section-title", title), ...children);
  return section;
}

// Tecla escolhida pelo jogador para o slot (Configurações → Teclas).
function keyText(key) {
  return /^[QZXCV]$/.test(key) ? slotKeyLabel(key) : key;
}

function renderCard(ability) {
  const card = createElement("article", `operator-ability operator-ability--${ability.category}`);
  const header = createElement("header", "operator-ability__header");
  header.append(
    createElement("h4", "operator-ability__name", ability.name),
    createElement("span", "operator-ability__category", CATEGORY_LABELS[ability.category] ?? "Habilidade"),
  );
  if (ability.key) header.append(createElement("kbd", "operator-ability__key", keyText(ability.key)));
  card.append(header, createElement("p", "operator-ability__description", ability.description), renderStats(ability.stats));
  return card;
}

function renderUltimate(ultimate) {
  const section = createElement("section", "operator-sheet__section operator-sheet__section--ultimate");
  section.append(createElement("h3", "operator-sheet__section-title", "Ultimate"));
  const card = createElement("article", "operator-ability operator-ability--ultimate");
  const header = createElement("header", "operator-ability__header");
  header.append(
    createElement("h4", "operator-ability__name", ultimate.name),
    createElement("kbd", "operator-ability__key", keyText(ultimate.key ?? "V")),
  );
  card.append(header, createElement("p", "operator-ability__description", ultimate.description));
  if (Array.isArray(ultimate.phases) && ultimate.phases.length) {
    const charge = createElement("div", "operator-charge");
    charge.setAttribute("role", "img");
    charge.setAttribute("aria-label", "Escala de carga do Laser Gigante: normal, vermelho e verde.");
    const track = createElement("div", "operator-charge__track");
    for (const phase of ultimate.phases) {
      const segment = createElement("div", `operator-charge__phase operator-charge__phase--${phase.color}`, phase.label);
      segment.style.flex = String(phase.to - phase.from);
      track.append(segment);
    }
    const scale = createElement("div", "operator-charge__scale");
    scale.append(createElement("span", "", "0 s"), createElement("span", "", "5 s"), createElement("span", "", "10 s"));
    charge.append(track, scale);
    card.append(charge);
  }
  if (Array.isArray(ultimate.stats)) card.append(renderStats(ultimate.stats));
  if (ultimate.buff) {
    const buff = createElement("section", "operator-buff");
    buff.append(
      createElement("h5", "operator-buff__title", `Aprimoramento por ${ultimate.buff.duration} segundos`),
      createElement("p", "operator-buff__trigger", `Ativação: ${ultimate.buff.trigger}.`),
      renderStats(ultimate.buff.effects),
      createElement("p", "operator-buff__end", ultimate.buff.end),
    );
    card.append(buff);
  }
  section.append(card);
  return section;
}

function renderOperator(operator) {
  const article = createElement("article", `operator-sheet operator-sheet--${operator.id}`);
  article.setAttribute("aria-label", `Ficha de ${operator.name}`);

  const header = createElement("header", "operator-sheet__header");
  const portrait = createElement("span", "operator-sheet__portrait");
  portrait.setAttribute("aria-hidden", "true");
  portrait.append(createElement("span", `op-sprite op-sprite--bust op-sprite--${operator.id}`));
  const identity = createElement("div", "operator-sheet__identity");
  identity.append(
    createElement("h2", "operator-sheet__name", operator.name),
    createElement("p", "operator-sheet__class", operator.className),
    createElement("p", "operator-sheet__summary", operator.summary),
  );
  header.append(portrait, identity);

  const body = createElement("div", "operator-sheet__body");
  const left = createElement("div", "operator-sheet__column");
  const right = createElement("div", "operator-sheet__column");

  left.append(
    renderSection("Atributos", renderStats(operator.attributes)),
    renderSection("Arma", createElement("h4", "operator-sheet__weapon-name", operator.weapon.name),
      createElement("p", "operator-sheet__description", operator.weapon.description),
      renderStats([
        { label: "Dano por disparo", value: `${String(operator.weapon.damage).replace(".", ",")} (${Math.round(operator.weapon.damage * 10)}% do Dano)` },
        { label: "Intervalo entre disparos", value: `${operator.weapon.interval} s` },
        { label: "Alcance de aquisição", value: `${operator.weapon.targetRange} unidades` },
        { label: "Alcance do projétil", value: `${operator.weapon.projectileRange} unidades` },
        { label: "Dano teórico por segundo", value: (operator.weapon.damage / operator.weapon.interval).toFixed(2).replace(".", ",") },
      ])),
    renderSection("Habilidades passivas", ...operator.passives.map(renderCard)),
  );

  right.append(
    renderUltimate(operator.ultimate),
    renderSection("Habilidades ativas", ...operator.abilities.map(renderCard)),
  );
  body.append(left, right);
  article.append(header, body);
  return article;
}


// Linhas de números de uma habilidade (dano no formato "base (+X% Dano)").
function renderAbilityStats(ability) {
  return renderStats(ability.stats ?? []);
}

// Escolha das habilidades: uma linha por tecla (Q Z X C V) com as variações.
// Passar o mouse ou focar uma opção mostra os detalhes; clicar escolhe.
// detailHost: onde mostrar os detalhes (padrão: logo abaixo das opções).
export function renderLoadoutPicker(operator, loadout = null, onChange = null, { detailHost = null } = {}) {
  let current = normalizeLoadout(operator.id, loadout);
  const section = createElement("section", "loadout");
  section.setAttribute("aria-label", `Habilidades de ${operator.name}`);
  const head = createElement("div", "loadout__head");
  head.append(createElement("h4", "operator-showcase__label", "Habilidades"));
  const choosable = SLOT_KEYS.some((key) => variantsFor(operator.id, key).length > 1);
  if (choosable) head.append(createElement("p", "loadout__hint", "Escolha uma variação por tecla"));
  section.append(head);

  const rows = createElement("div", "loadout__rows");
  const detail = createElement("div", "loadout__detail");
  detail.setAttribute("aria-live", "polite");
  const showDetail = (ability) => {
    const title = createElement("p", "loadout__detail-title");
    title.append(createElement("strong", "", ability.name), createElement("span", `loadout__detail-kind loadout__detail-kind--${ability.category}`, CATEGORY_LABELS[ability.category] ?? "Habilidade"));
    detail.replaceChildren(title, createElement("p", "loadout__detail-text", ability.description), renderAbilityStats(ability));
  };

  // Detalhe que volta ao sair com o mouse: a última opção escolhida (ou a do Q).
  let resting = variantsFor(operator.id, "Q").find((variant) => variant.id === current.Q) ?? null;
  for (const key of SLOT_KEYS) {
    const variants = variantsFor(operator.id, key);
    const row = createElement("div", `loadout__row${key === "V" ? " loadout__row--ultimate" : ""}`);
    row.setAttribute("role", "radiogroup");
    row.setAttribute("aria-label", `Tecla ${key}`);
    row.append(createElement("kbd", "loadout__key", keyText(key)));
    const options = createElement("div", "loadout__options");
    options.style.setProperty("--count", String(variants.length));
    for (const variant of variants) {
      const button = createElement("button", `loadout__option loadout__option--${variant.category}`, variant.name);
      button.type = "button";
      button.dataset.key = key;
      button.dataset.variant = variant.id;
      button.setAttribute("role", "radio");
      const selected = current[key] === variant.id;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-checked", String(selected));
      button.addEventListener("pointerenter", () => showDetail(variant));
      button.addEventListener("focus", () => showDetail(variant));
      button.addEventListener("click", () => {
        if (current[key] === variant.id) return;
        current = normalizeLoadout(operator.id, { ...current, [key]: variant.id });
        for (const other of options.querySelectorAll(".loadout__option")) {
          const on = other.dataset.variant === variant.id;
          other.classList.toggle("is-selected", on);
          other.setAttribute("aria-checked", String(on));
        }
        resting = variant;
        showDetail(variant);
        onChange?.(current);
      });
      options.append(button);
    }
    row.append(options);
    rows.append(row);
  }
  section.append(rows);
  (detailHost ?? section).append(detail);
  if (resting) showDetail(resting);
  section.addEventListener("pointerleave", () => { if (resting) showDetail(resting); });
  return section;
}

// Vitrine do operador na seleção: sprite grande animado sobre uma plataforma,
// identidade, atributos, arma e o mapa de teclas das habilidades.
function renderPreview(operator, loadout = null, onLoadoutChange = null) {
  const preview = createElement("section", `operator-showcase operator-showcase--${operator.id}`);
  preview.setAttribute("aria-label", `Resumo de ${operator.name}`);

  const stage = createElement("div", "operator-showcase__stage");
  stage.setAttribute("aria-hidden", "true");
  stage.append(createElement("span", `operator-showcase__sprite op-sprite op-sprite--${operator.id} op-sprite--idle`));

  const info = createElement("div", "operator-showcase__info");
  info.append(
    createElement("h3", "operator-showcase__name", operator.name),
    createElement("p", "operator-showcase__class", operator.className),
    createElement("p", "operator-showcase__summary", operator.summary),
  );

  const stats = createElement("dl", "operator-showcase__stats");
  for (const item of operator.previewStats.filter((entry) => entry.label !== "Arma")) {
    const stat = createElement("div", "operator-showcase__stat");
    stat.append(createElement("dt", "", item.label), createElement("dd", "", item.value));
    stats.append(stat);
  }

  const weapon = createElement("div", "operator-showcase__weapon");
  weapon.append(
    createElement("h4", "operator-showcase__label", "Arma"),
    createElement("strong", "", operator.weapon.name),
    createElement("p", "", operator.weapon.description),
  );

  // Na tela larga, os detalhes da habilidade ficam embaixo do operador (coluna da esquerda).
  const detailHost = createElement("div", "operator-showcase__detail");
  const keys = renderLoadoutPicker(operator, loadout, onLoadoutChange, { detailHost });

  const button = createElement("button", "operator-sheet-preview__button operator-showcase__more", "Ver ficha completa");
  button.type = "button";
  button.setAttribute("aria-haspopup", "dialog");
  info.append(stats, weapon, keys, button);
  preview.append(stage, info, detailHost);
  return { preview, button };
}

function buildDialog(operator) {
  const dialog = createElement("dialog", "operator-sheet-dialog");
  dialog.setAttribute("aria-label", `Ficha completa de ${operator.name}`);
  const dialogHeader = createElement("header", "operator-sheet-dialog__header");
  const title = createElement("span", "operator-sheet-dialog__eyebrow", "Ficha completa");
  const closeButton = createElement("button", "operator-sheet-dialog__close", "Fechar");
  closeButton.type = "button";
  closeButton.setAttribute("aria-label", "Fechar ficha do operador");
  closeButton.addEventListener("click", () => dialog.close());
  dialogHeader.append(title, closeButton);
  dialog.append(dialogHeader, renderOperator(operator));
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
  return dialog;
}

// Abre a ficha completa de um operador em qualquer tela (usado no lobby online).
export function openOperatorDialog(operator) {
  const dialog = buildDialog(operator);
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

export class OperatorSheet {
  #container;

  constructor(container) {
    if (!(container instanceof HTMLElement)) {
      throw new TypeError("OperatorSheet exige um elemento HTML válido.");
    }
    this.#container = container;
  }

  // loadout: variação escolhida por tecla; onLoadoutChange recebe a nova escolha.
  show(operator, { loadout = null, onLoadoutChange = null } = {}) {
    if (!operator || typeof operator.name !== "string"
      || !Array.isArray(operator.abilities) || !Array.isArray(operator.previewStats)) {
      throw new TypeError("Dados inválidos para renderizar a ficha do operador.");
    }

    let chosen = normalizeLoadout(operator.id, loadout);
    const { preview, button } = renderPreview(operator, chosen, (next) => {
      chosen = next;
      onLoadoutChange?.(next);
    });

    // A ficha completa mostra as habilidades escolhidas no momento em que abre.
    button.addEventListener("click", () => {
      const dialog = buildDialog(operatorWithLoadout(operator, chosen));
      dialog.addEventListener("close", () => dialog.remove());
      this.#container.append(dialog);
      dialog.showModal();
    });

    this.#container.replaceChildren(preview);
  }

  clear() {
    this.#container.replaceChildren();
  }
}
