// Ícones do app (SVG de traço, herdam a cor do texto). Um conjunto só, para tudo ficar com a mesma mão.
const svg = (d, w = 1.9) => `<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const IC = {
  lupa: svg('<circle cx="11" cy="11" r="6.5"/><path d="m20 20-3.6-3.6"/>'),
  pino: svg('<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z"/><circle cx="12" cy="10" r="2.3"/>'),
  alvo: svg('<circle cx="12" cy="12" r="3.2"/><circle cx="12" cy="12" r="7.5"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5"/>'),
  mapa: svg('<path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6 9 4Z"/><path d="M9 4v14M15 6v14"/>'),
  casa: svg('<path d="M4 11 12 4l8 7"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/>'),
  maleta: svg('<rect x="3.5" y="7.5" width="17" height="12" rx="2.5"/><path d="M9 7.5V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.5M3.5 13h17"/>'),
  estrela: svg('<path d="m12 4 2.4 5 5.5.7-4 3.8 1 5.5-4.9-2.7-4.9 2.7 1-5.5-4-3.8 5.5-.7L12 4Z"/>'),
  relogio: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'),
  cadeado: svg('<rect x="5" y="10.5" width="14" height="9.5" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>'),
  voltar: svg('<path d="m14.5 5.5-6.5 6.5 6.5 6.5"/>', 2.2),
  mais: svg('<path d="M12 5.5v13M5.5 12h13"/>', 2.2),
  fechar: svg('<path d="m6.5 6.5 11 11M17.5 6.5l-11 11"/>', 2.2),
  seta: svg('<path d="M5 12h14M13 6l6 6-6 6"/>', 2),
  pix: svg('<path d="m12 3.5 8.5 8.5-8.5 8.5L3.5 12 12 3.5Z"/><path d="m9 12 3-3 3 3-3 3-3-3Z"/>'),
  cartao: svg('<rect x="3" y="6" width="18" height="12.5" rx="2.5"/><path d="M3 10.5h18M7 15h3"/>'),
  dinheiro: svg('<rect x="3" y="7" width="18" height="10.5" rx="2.5"/><circle cx="12" cy="12.2" r="2.4"/>'),
};
