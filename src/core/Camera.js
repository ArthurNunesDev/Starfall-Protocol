// Câmera que segue o operador com um leve atraso, adianta-se na direção do
// movimento (para ver o que vem pela frente) e treme de leve em impactos.
import { settings } from "./Settings.js";

export class Camera {
  x = 0;
  y = 0;
  #baseX = 0;
  #baseY = 0;
  #leadX = 0;
  #leadY = 0;
  #shake = 0;
  #shakeTime = 0;
  #shakeDuration = 0;
  #initialized = false;

  snapTo(target, width, height, world) {
    this.#baseX = this.#clamp(target.x - width / 2, 0, world.width - width);
    this.#baseY = this.#clamp(target.y - height / 2, 0, world.height - height);
    this.#leadX = 0; this.#leadY = 0;
    this.x = this.#baseX; this.y = this.#baseY;
    this.#initialized = true;
  }

  restore(x, y, width, height, world) {
    this.#baseX = this.#clamp(x, 0, world.width - width);
    this.#baseY = this.#clamp(y, 0, world.height - height);
    this.x = this.#baseX; this.y = this.#baseY;
    this.#initialized = true;
  }

  // Tremor curto (px, s). O mais forte em andamento prevalece.
  shake(strength, duration = 0.2) {
    if (settings.get("reducedMotion") || !settings.get("screenShake")) return;
    const current = this.#shakeTime > 0 ? this.#shake * (this.#shakeTime / this.#shakeDuration) : 0;
    if (strength < current) return;
    this.#shake = strength;
    this.#shakeDuration = duration;
    this.#shakeTime = duration;
  }

  follow(target, width, height, world, deltaTime) {
    // Antecipação suavizada: evita pular quando o operador para ou vira.
    const lead = target.cameraLead ?? { x: 0, y: 0 };
    const leadBlend = 1 - Math.exp(-3.5 * deltaTime);
    this.#leadX += (lead.x - this.#leadX) * leadBlend;
    this.#leadY += (lead.y - this.#leadY) * leadBlend;
    const targetX = this.#clamp(target.x + this.#leadX - width / 2, 0, world.width - width);
    const targetY = this.#clamp(target.y + this.#leadY - height / 2, 0, world.height - height);
    if (!this.#initialized) {
      this.#baseX = targetX;
      this.#baseY = targetY;
      this.#initialized = true;
    } else {
      const factor = 1 - Math.exp(-9 * deltaTime);
      this.#baseX += (targetX - this.#baseX) * factor;
      this.#baseY += (targetY - this.#baseY) * factor;
    }
    let offsetX = 0; let offsetY = 0;
    if (this.#shakeTime > 0) {
      this.#shakeTime = Math.max(0, this.#shakeTime - deltaTime);
      const power = this.#shake * (this.#shakeTime / this.#shakeDuration);
      offsetX = (Math.random() * 2 - 1) * power;
      offsetY = (Math.random() * 2 - 1) * power;
    }
    this.x = this.#baseX + offsetX;
    this.y = this.#baseY + offsetY;
  }

  #clamp(value, min, max) {
    return max < min ? min : Math.max(min, Math.min(max, value));
  }
}
