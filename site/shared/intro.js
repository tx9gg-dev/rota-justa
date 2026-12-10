import { ic } from './icones.js';
// Introdução de 3 telas, só na primeira vez (guarda "rj-intro" neste aparelho). Fica por cima do app.
const PASSOS = [
  { ic: 'cadeado', t: 'Preço fechado', d: 'Você vê quanto vai pagar antes de chamar. O valor não muda no caminho, nem com trânsito.' },
  { ic: 'carro', t: 'Acompanhe o carro', d: 'Veja o motorista chegando no mapa, com a placa, a foto e o tempo até ele chegar.' },
  { ic: 'carteira', t: 'Pague direto ao motorista', d: 'Pix, cartão ou dinheiro, no fim da corrida. O aplicativo não cobra nada de você.' },
];
export const introVista = () => { try { return localStorage.getItem('rj-intro') === '1'; } catch (e) { return true; } };
const marcar = () => { try { localStorage.setItem('rj-intro', '1'); } catch (e) { /* ignora */ } };

/** Mostra a introdução (se ainda não foi vista) e chama `aoFim` quando termina ou é pulada. */
export function mostrarIntro(aoFim = () => {}) {
  if (introVista() || typeof document === 'undefined') return;
  const el = document.createElement('div');
  el.id = 'intro'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Como funciona');
  let i = 0;
  const fechar = () => { marcar(); el.classList.add('sai'); setTimeout(() => el.remove(), 250); aoFim(); };
  const pintar = () => {
    const p = PASSOS[i], ultimo = i === PASSOS.length - 1;
    el.innerHTML = `<button class="intro-pular" type="button">${ultimo ? '' : 'Pular'}</button>
      <div class="intro-arte"><span>${ic(p.ic, { tam: 56 })}</span></div>
      <h1>${p.t}</h1><p>${p.d}</p>
      <div class="intro-pontos">${PASSOS.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>
      <button class="intro-prox" type="button">${ultimo ? 'Começar' : 'Próximo'}</button>`;
    el.querySelector('.intro-pular').onclick = fechar;
    el.querySelector('.intro-prox').onclick = () => { if (ultimo) fechar(); else { i++; pintar(); } };
  };
  pintar();
  document.body.appendChild(el);
}
