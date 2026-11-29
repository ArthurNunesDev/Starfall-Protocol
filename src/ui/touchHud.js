// Ponte entre o Renderer e os controles de toque: quando o toque está ativo,
// o Renderer entrega aqui o estado das habilidades em vez de desenhá-lo no Canvas.
// "vehicle": botão contextual do Bradley ("enter", "exit" ou null).
export const touchHud = { active: false, slots: null, vehicle: null };
