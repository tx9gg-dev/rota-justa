// Ícones do Rush Corridas: traço fino e uniforme, desenhados em SVG (sem emoji, sem dependência).
// Uso: ic('casa') ou ic('carro', { tam: 22, rot: 45 }). Herdam a cor do texto (currentColor).
const P = {
  casa: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
  maleta: '<rect x="3" y="7" width="18" height="13" rx="2.5"/><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7M3 13h18"/>',
  capelo: '<path d="M22 9L12 4 2 9l10 5 10-5z"/><path d="M6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5M22 9v6"/>',
  estrela: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  pino: '<path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  mapa: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
  carro: '<path d="M5 15.5l1.6-5A2 2 0 0 1 8.5 9h7a2 2 0 0 1 1.9 1.5l1.6 5"/><rect x="3" y="15.5" width="18" height="4" rx="1.8"/><path d="M6.5 19.5V21M17.5 19.5V21M7 17.5h.01M17 17.5h.01"/>',
  cadeado: '<rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
  escudo: '<path d="M12 3l8 3v5.5c0 4.7-3.3 8.3-8 9.5-4.7-1.2-8-4.8-8-9.5V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  pessoa: '<circle cx="12" cy="8" r="4"/><path d="M4 21c.8-4 4-6 8-6s7.2 2 8 6"/>',
  ajustes: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.5"/><circle cx="8" cy="17" r="2.5"/>',
  lua: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8"/>',
  frasco: '<path d="M9 3h6M10 3v6l-5.5 9.5A2 2 0 0 0 6.2 21h11.6a2 2 0 0 0 1.7-2.5L14 9V3"/><path d="M7.5 15h9"/>',
  sair: '<path d="M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3M16 8l4 4-4 4M20 12H9"/>',
  relogio: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  sino: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 21h4"/>',
  sinomudo: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 21h4M3.5 3.5l17 17"/>',
  compartilhar: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  ok: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.3A8 8 0 1 1 21 12z"/>',
  enviar: '<path d="M21 3L10 14M21 3l-7 18-4-7-7-4z"/>',
  grafico: '<path d="M5 20V11M12 20V4M19 20v-6"/>',
  trofeu: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H4v1a3 3 0 0 0 4 2.8M16 6h4v1a3 3 0 0 1-4 2.8M12 13v4M8 20h8M10 17h4"/>',
  chama: '<path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2 1-3.2 2-4 .3 1.4 1 2 2 2 0-3-.3-5 1-8z"/>',
  voz: '<path d="M4 9.5v5h3.5L12 18V6L7.5 9.5z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>',
  bandeira: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  seta: '<path d="M12 20V5M6 11l6-6 6 6"/>',
  retorno: '<path d="M7 20V9a5 5 0 0 1 10 0v9M13 14l4 4 4-4"/>',
  alerta: '<path d="M12 3.5l9.5 16.5h-19z"/><path d="M12 10v4.5M12 17.5h.01"/>',
  cartao: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3 10h18M7 15h3"/>',
  alvo: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="1.8"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  rotatoria: '<path d="M20 12a8 8 0 1 1-3-6.2M20 4v4h-4"/>',
  lupa: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  carteira: '<path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H19v4"/><rect x="3" y="7.5" width="18" height="12" rx="2.5"/><path d="M16 13.5h2"/>',
};

/** Direção da instrução de navegação (nav.js) -> ângulo da seta. */
export const ANGULO = { reto: 0, 'direita-leve': 45, direita: 90, 'direita-forte': 135, 'esquerda-leve': -45, esquerda: -90, 'esquerda-forte': -135 };

export function ic(nome, { tam, rot, cheio } = {}) {
  const corpo = P[nome];
  if (!corpo) return '';
  const st = [tam ? `width:${tam}px;height:${tam}px` : '', rot ? `transform:rotate(${rot}deg)` : ''].filter(Boolean).join(';');
  return `<svg class="i${cheio ? ' cheio' : ''}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"${st ? ` style="${st}"` : ''}>${corpo}</svg>`;
}
export const nomesIcones = () => Object.keys(P);

const NAV = { '⬆': ['seta', 0], '⬅': ['seta', -90], '➡': ['seta', 90], '↖': ['seta', -45], '↗': ['seta', 45], '↙': ['seta', -135], '↘': ['seta', 135], '↩': ['retorno', 0], '⟳': ['rotatoria', 0], '🏁': ['bandeira', 0] };
/** Seta de uma instrução de navegação (nav.js devolve um caractere) -> ícone grande. */
export function setaNav(ch) {
  const [nome, rot] = NAV[ch] || NAV['⬆'];
  return ic(nome, { tam: 34, rot });
}
