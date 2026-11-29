// Imita a interface de Input (isPressed, consumePressed, consumeReleased) com
// as teclas que o convidado envia pela rede. Assim os sistemas de habilidade
// funcionam para o segundo jogador sem nenhuma alteração.

const ALLOWED_KEYS = new Set([
  "KeyW", "KeyA", "KeyS", "KeyD",
  "ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight",
  "KeyQ", "KeyZ", "KeyX", "KeyC", "KeyV", "KeyF",
]);

function validKeys(list) {
  return Array.isArray(list) ? list.filter((code) => ALLOWED_KEYS.has(code)) : [];
}

export class RemoteInput {
  #pressed = new Set();
  #justPressed = new Set();
  #justReleased = new Set();
  #mouseWorld = null;
  #report = null;

  apply(message) {
    const held = new Set(validKeys(message.keys));
    for (const code of validKeys(message.down)) this.#justPressed.add(code);
    for (const code of validKeys(message.up)) this.#justReleased.add(code);
    this.#pressed = held;
    this.#mouseWorld = Number.isFinite(message.mx) && Number.isFinite(message.my) ? { x: message.mx, y: message.my } : null;
    // Preferência de mira do convidado (cursor ou automática).
    this.aimMode = message.am === 0 ? "mouse" : "auto";
    if (Number.isFinite(message.x) && Number.isFinite(message.y)) {
      this.#report = { x: message.x, y: message.y, epoch: Number(message.epoch) || 0, moving: message.mv === true };
    }
  }

  // Última posição informada pelo convidado; é lida uma única vez por quadro.
  takeReport() {
    const report = this.#report;
    this.#report = null;
    return report;
  }

  isPressed(code) { return this.#pressed.has(code); }

  consumePressed(code) {
    const pressed = this.#justPressed.has(code);
    this.#justPressed.delete(code);
    return pressed;
  }

  // Sem consumir: só verifica se a tecla foi apertada (buffer de habilidades).
  peekPressed(code) { return this.#justPressed.has(code); }

  // Reinsere um aperto guardado no buffer, para a habilidade usar agora.
  pushPressed(code) { this.#justPressed.add(code); }

  consumeReleased(code) {
    const released = this.#justReleased.has(code);
    this.#justReleased.delete(code);
    return released;
  }

  get mouseWorldPosition() { return this.#mouseWorld; }

  clear() {
    this.#pressed.clear();
    this.#justPressed.clear();
    this.#justReleased.clear();
    this.#mouseWorld = null;
    this.#report = null;
  }
}
