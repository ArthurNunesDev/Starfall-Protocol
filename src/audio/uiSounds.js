// Sons da interface em todas as telas: passar o mouse, clicar, voltar,
// escolher, ligar/desligar opções, mexer nos volumes e item bloqueado.
import { sfx } from "./sfx.js";

const HOVERABLE = "button, [role='button'], summary, a[href], label.setting-row, input[type='range']";
const BACK = "[data-screen='main-menu'], .flow-back, .back-button, [data-mp-action='leave'], .operator-sheet-dialog__close, [data-skip-startup]";
const START = "[data-action='launch-selected-game'], [data-mp-action='launch'], [data-action='restart-game']";
const CONFIRM = ".flow-cta, [data-action='enter-game'], [data-action='start-selected-game'], [data-mp-action='host'], [data-mp-action='join'], [data-mp-action='join-room']";
const SELECT = "[data-character-id], [data-map-id], [data-map-size-id], [data-mp-pick], [data-mp-map], [data-mp-size], [data-setting-choice], [data-action='choose-random-map']";

let lastHover = null;
let lastKey = 0;

export function startUiSounds() {
  document.addEventListener("pointerover", (event) => {
    if (event.pointerType === "touch") return;
    const element = event.target.closest?.(HOVERABLE);
    if (!element || element === lastHover) return;
    lastHover = element;
    if (element.disabled || element.closest(".augment-card.is-chosen")) return;
    sfx.play("hover");
  });
  document.addEventListener("pointerout", (event) => {
    if (lastHover && !lastHover.contains(event.relatedTarget)) lastHover = null;
  });
  // Navegação pelo teclado (setas no menu, Tab): mesmo som do mouse.
  document.addEventListener("keydown", () => { lastKey = performance.now(); }, true);
  document.addEventListener("focusin", (event) => {
    if (performance.now() - lastKey > 150) return;
    if (event.target.matches?.(HOVERABLE)) sfx.play("hover");
  });
  // Botão desabilitado não recebe clique; o "pointerdown" na área dele avisa.
  document.addEventListener("pointerdown", (event) => {
    const element = document.elementFromPoint(event.clientX, event.clientY)?.closest?.("button");
    if (element?.disabled) sfx.play("locked");
  }, true);
  document.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.matches("input[type='checkbox']")) { sfx.play(target.checked ? "toggleOn" : "toggleOff"); return; }
    const element = target.closest("button, [role='button'], summary, a[href]");
    if (!element || element.disabled) return;
    if (element.closest(".augment-card")) return; // o aprimoramento tem som próprio
    if (element.matches(BACK)) sfx.play("back");
    else if (element.matches(START)) sfx.play("start");
    else if (element.matches(CONFIRM)) sfx.play("confirm");
    else if (element.matches(SELECT)) sfx.play("select");
    else sfx.play("click");
  });
  document.addEventListener("input", (event) => {
    if (event.target.matches?.("input[type='range']")) sfx.play("tick");
  });
  // Soltar o controle de efeitos toca um som de amostra no volume novo.
  document.addEventListener("change", (event) => {
    if (event.target.matches?.("[data-setting-range='effectsVolume'], [data-setting-range='masterVolume']")) sfx.play("confirm");
  });
}
