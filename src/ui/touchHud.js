// Ponte entre o Renderer e os controles de toque: quando o toque está ativo,
// o Renderer entrega aqui o estado das habilidades em vez de desenhá-lo no Canvas.
export const touchHud = { active: false, slots: null };
