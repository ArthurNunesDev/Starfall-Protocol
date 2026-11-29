// Barras de ação que grudam no rodapé da janela (position: sticky) recebem a
// classe "is-stuck" só enquanto estão por cima do conteúdo, para ganharem fundo
// escuro apenas quando precisam dele.
export function watchStickyBars(selector = ".flow__actions") {
  if (!("IntersectionObserver" in window)) return;
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) entry.target.classList.toggle("is-stuck", entry.intersectionRatio < 1 && entry.boundingClientRect.top > 0);
  }, { threshold: [0, 1], rootMargin: "0px 0px -1px 0px" });
  for (const bar of document.querySelectorAll(selector)) observer.observe(bar);
}
