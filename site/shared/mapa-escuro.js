// Cores do mapa escuro. O estilo escuro do OpenFreeMap deixa as ruas quase invisíveis; aqui trocamos as cores
// por um cinza-esverdeado (igual ao do app escuro) com ruas BEM claras, para o motorista enxergar de longe.
export const COR = {
  fundo: '#2b3a3e', predio: '#394c52', agua: '#24566a', parque: '#2e4a40', trilho: '#62767d', divisa: '#6f848b',
  casing: '#1b262a', ruaMaior: '#f4f8f9', ruaPrimaria: '#e6eef0', ruaSecundaria: '#d2dde0', ruaComum: '#b9c9ce',
  texto: '#f1f6f7', halo: '#1f2b2f',
};
const REGEX_RUA = /road|highway|street|motorway|trunk|primary|secondary|tertiary|minor|service|path|bridge|tunnel|link|track/;
const REGEX_FORA = /rail|ferry|aerial|ski|cable|subway|transit/;

export function corDaRua(id) {
  return /motorway|trunk/.test(id) ? COR.ruaMaior : /primary/.test(id) ? COR.ruaPrimaria : /secondary|tertiary/.test(id) ? COR.ruaSecundaria : COR.ruaComum;
}

/** Aplica as cores no mapa do MapLibre `g`. Devolve quantas propriedades mudou (0 se o estilo ainda não carregou). */
export function clarearEscuro(g) {
  let n = 0, camadas = [];
  try { camadas = g.getStyle().layers || []; } catch (e) { return 0; }
  for (const l of camadas) {
    const id = l.id || '', sl = l['source-layer'] || '', tudo = `${id} ${sl}`;
    const pintar = (prop, valor) => { try { g.setPaintProperty(id, prop, valor); n++; } catch (e) { /* camada sem essa propriedade */ } };
    if (l.type === 'background') pintar('background-color', COR.fundo);
    else if (l.type === 'line' && (sl === 'transportation' || REGEX_RUA.test(id)) && !REGEX_FORA.test(id)) {
      pintar('line-color', /casing|outline|border/.test(id) ? COR.casing : corDaRua(id));
      if (!/casing|outline|border/.test(id)) pintar('line-opacity', 1);
    } else if (l.type === 'line' && /rail|transit|subway/.test(tudo)) pintar('line-color', COR.trilho);
    else if (l.type === 'line' && /boundary|admin/.test(tudo)) pintar('line-color', COR.divisa);
    else if (l.type === 'line' && /waterway|water/.test(tudo)) pintar('line-color', COR.agua);
    else if (l.type === 'fill' && (sl === 'building' || /building/.test(id))) pintar('fill-color', COR.predio);
    else if (l.type === 'fill' && (sl === 'water' || /water/.test(id))) pintar('fill-color', COR.agua);
    else if (l.type === 'fill' && /landcover|landuse|park|wood|grass|forest|green/.test(tudo)) pintar('fill-color', COR.parque);
    else if (l.type === 'symbol') { pintar('text-color', COR.texto); pintar('text-halo-color', COR.halo); pintar('text-halo-width', 1.5); }
  }
  return n;
}
