// Painel de baixo arrastável (a "barrinha"): puxe para baixo para ver mais mapa, para cima ou toque para abrir.
// `alvo()` devolve o elemento até onde o painel deve continuar aparecendo quando está recolhido.
export function criarFolha(sheet, { alvo, aoMudar } = {}) {
  const st = { min: false };
  const altVisivel = () => {
    const a = alvo ? alvo() : null;
    const y = a ? a.offsetTop + a.offsetHeight + 16 : 90;
    return Math.max(84, Math.min(y, sheet.offsetHeight - 40));
  };
  const descida = () => Math.max(0, sheet.offsetHeight - altVisivel());
  function aplicar(min) {
    st.min = min;
    sheet.classList.toggle('min', min);
    sheet.style.transform = min ? `translateY(${descida()}px)` : '';
  }
  function mudar(min) { aplicar(min); if (aoMudar) aoMudar(min); }
  /** Altura (em px, a partir do topo da tela) em que a borda de cima do painel fica quando ele para de mexer. */
  const topoFinal = () => sheet.offsetTop + (st.min ? descida() : 0);

  let ini = null;
  sheet.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.alca') || sheet.classList.contains('full')) return;
    ini = { y: e.clientY, ult: e.clientY, tUlt: performance.now(), v: 0, mov: false, base: st.min ? descida() : 0 };
    sheet.classList.add('arrastando');
    try { e.target.setPointerCapture(e.pointerId); } catch (x) { /* ignora */ }
  });
  sheet.addEventListener('pointermove', (e) => {
    if (!ini) return;
    const agora = performance.now();
    ini.v = (e.clientY - ini.ult) / Math.max(1, agora - ini.tUlt);
    ini.ult = e.clientY; ini.tUlt = agora;
    if (Math.abs(e.clientY - ini.y) > 5) ini.mov = true;
    const dy = Math.max(0, Math.min(descida(), ini.base + (e.clientY - ini.y)));
    sheet.style.transform = `translateY(${dy}px)`;
  });
  const fim = (e) => {
    if (!ini) return;
    const max = descida();
    const dy = Math.max(0, Math.min(max, ini.base + (e.clientY - ini.y)));
    sheet.classList.remove('arrastando');
    let min;
    if (!ini.mov) min = !st.min;                       // toque na barrinha: alterna
    else if (Math.abs(ini.v) > 0.4) min = ini.v > 0;    // arrastada rápida: vai para o lado do gesto
    else min = dy > max / 2;                           // devagar: fica do lado mais perto
    ini = null;
    mudar(min);
  };
  sheet.addEventListener('pointerup', fim);
  sheet.addEventListener('pointercancel', fim);
  sheet.addEventListener('keydown', (e) => {
    if (e.target.classList && e.target.classList.contains('alca') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); mudar(!st.min); }
  });
  // escrever num campo com o painel escondido: abre de volta
  sheet.addEventListener('focusin', (e) => { if (st.min && e.target.matches && e.target.matches('input, textarea, select')) mudar(false); });
  return { st, aplicar, mudar, topoFinal };
}
