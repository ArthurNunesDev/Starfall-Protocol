// Teclas das ações (habilidades e Bradley), trocáveis em Configurações → Teclas.
// O jogo inteiro continua falando das ações pelo código padrão ("KeyQ" é sempre
// a habilidade Q); só o Input traduz a tecla física apertada para a ação.
import { settings } from "./Settings.js";

export const BINDABLE_ACTIONS = Object.freeze([
  { code: "KeyQ", slot: "Q", label: "Habilidade Q", hint: "Mobilidade: dash, salto ou investida" },
  { code: "KeyZ", slot: "Z", label: "Habilidade Z", hint: "Primeira habilidade de combate" },
  { code: "KeyX", slot: "X", label: "Habilidade X", hint: "Segunda habilidade de combate" },
  { code: "KeyC", slot: "C", label: "Habilidade C", hint: "Terceira habilidade de combate" },
  { code: "KeyV", slot: "V", label: "Ultimate (V)", hint: "Segure ou aperte, conforme a ultimate" },
  { code: "KeyF", slot: "F", label: "Dirigir o Bradley", hint: "Entrar e sair do tanque" },
]);

export const DEFAULT_KEYBINDS = Object.freeze(Object.fromEntries(BINDABLE_ACTIONS.map((action) => [action.code, action.code])));

// Teclas que já têm função fixa: movimento, pausa, placar e as do navegador.
const RESERVED = new Set([
  "KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
  "Escape", "KeyP", "Tab", "MetaLeft", "MetaRight", "OSLeft", "OSRight", "ContextMenu",
  "F1", "F3", "F5", "F11", "F12", "PrintScreen",
]);

// Mouse: 0 é o botão principal (fica livre para a interface).
const MOUSE_BUTTONS = Object.freeze({ Mouse1: "Mouse (meio)", Mouse2: "Mouse (direito)", Mouse3: "Mouse 4", Mouse4: "Mouse 5" });
const MOUSE_SHORT = Object.freeze({ Mouse1: "M3", Mouse2: "M2", Mouse3: "M4", Mouse4: "M5" });

const NAMED = Object.freeze({
  Space: ["Espaço", "ESP"], Enter: ["Enter", "ENT"], NumpadEnter: ["Enter (num.)", "ENT"], Backspace: ["Backspace", "BKSP"],
  ShiftLeft: ["Shift esquerdo", "SHIFT"], ShiftRight: ["Shift direito", "SHIFT"],
  ControlLeft: ["Ctrl esquerdo", "CTRL"], ControlRight: ["Ctrl direito", "CTRL"],
  AltLeft: ["Alt", "ALT"], AltRight: ["Alt Gr", "ALTGR"], CapsLock: ["Caps Lock", "CAPS"],
  Insert: ["Insert", "INS"], Delete: ["Delete", "DEL"], Home: ["Home", "HOME"], End: ["End", "END"],
  PageUp: ["Page Up", "PGUP"], PageDown: ["Page Down", "PGDN"],
  Backquote: ["'", "'"], Minus: ["-", "-"], Equal: ["=", "="], BracketLeft: ["´", "´"], BracketRight: ["[", "["],
  Backslash: ["]", "]"], Semicolon: ["Ç", "Ç"], Quote: ["~", "~"], Comma: [",", ","], Period: [".", "."], Slash: [";", ";"],
  IntlBackslash: ["\\", "\\"], IntlRo: ["/", "/"],
});

// Nomes reais das teclas no layout do teclado do jogador (Chrome e Edge).
let layoutMap = null;
try {
  navigator.keyboard?.getLayoutMap?.().then((map) => { layoutMap = map; notify(); }).catch(() => {});
} catch (error) { /* sem API de layout */ }

export function isBindable(code) {
  if (typeof code !== "string" || RESERVED.has(code)) return false;
  return /^(Key[A-Z]|Digit\d|Numpad[\w]+|F\d{1,2}|Mouse[1-4])$/.test(code) || code in NAMED;
}

// Nome da tecla: completo ("Shift esquerdo") ou curto para o HUD ("SHIFT").
export function keyLabel(code, short = false) {
  if (!code) return "—";
  if (MOUSE_BUTTONS[code]) return short ? MOUSE_SHORT[code] : MOUSE_BUTTONS[code];
  if (/^Key[A-Z]$/.test(code) || /^Digit\d$/.test(code)) {
    const real = layoutMap?.get(code);
    return (real && real.length === 1 ? real : code.slice(-1)).toUpperCase();
  }
  if (/^Numpad\d$/.test(code)) return short ? `N${code.slice(-1)}` : `Num ${code.slice(-1)}`;
  if (code.startsWith("Numpad")) return short ? `N${code.slice(6, 9).toUpperCase()}` : `Num ${code.slice(6)}`;
  if (/^F\d{1,2}$/.test(code)) return code;
  const real = layoutMap?.get(code);
  if (real && real.trim()) return real.toUpperCase();
  const named = NAMED[code];
  if (named) return short ? named[1] : named[0];
  return code;
}

// Tecla física ligada a uma ação ("KeyQ" → "KeyE", por exemplo).
export function bindingFor(action) {
  return settings.get("keybinds")?.[action] ?? DEFAULT_KEYBINDS[action] ?? action;
}

// Nome da tecla de uma ação pelo slot ("Q", "Z"... ou "F").
export function slotKeyLabel(slot, short = true) {
  return keyLabel(bindingFor(`Key${slot}`), short);
}

// Tecla física → ação. Teclas de movimento passam direto.
let reverse = null;
function reverseMap() {
  if (reverse) return reverse;
  reverse = new Map();
  for (const action of BINDABLE_ACTIONS) reverse.set(bindingFor(action.code), action.code);
  return reverse;
}
export function actionForCode(code) { return reverseMap().get(code) ?? null; }

// Liga uma ação a uma tecla. Se a tecla já era de outra ação, as duas trocam.
export function setBinding(action, code) {
  if (!DEFAULT_KEYBINDS[action] || !isBindable(code)) return false;
  const current = { ...DEFAULT_KEYBINDS, ...(settings.get("keybinds") ?? {}) };
  const other = Object.keys(current).find((key) => key !== action && current[key] === code);
  if (other) current[other] = current[action];
  current[action] = code;
  settings.set("keybinds", current);
  return true;
}

export function resetBindings() { settings.set("keybinds", { ...DEFAULT_KEYBINDS }); }

// Quem mostra as teclas (HUD, rodapé, fichas) é avisado quando elas mudam.
const listeners = new Set();
function notify() { reverse = null; for (const listener of listeners) listener(); }
export function onBindingsChange(listener) { listeners.add(listener); return () => listeners.delete(listener); }
settings.subscribe((key) => { if (key === "keybinds" || key === null) notify(); });
