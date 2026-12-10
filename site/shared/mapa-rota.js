// Visual "Rush Corridas" do mapa (claro e limpo): fundo quase branco, ruas azul-acinzentadas, casinhas bege,
// parques verdes e nomes em azul-ardósia. Usa o mesmo mapa gratuito (OpenFreeMap), só troca as cores.
export const COR_ROTA = {
  fundo: '#f4f2f0', predio: '#ecdccb', predioBorda: '#dcc7b0', agua: '#b4dcf1', aguaLinha: '#9fd0ea',
  parque: '#aee6a8', mata: '#b9e9b2', escola: '#f1e8d8', hospital: '#f6e3e0',
  rua: '#b9c2dc', ruaForte: '#a9b4d6', ruaBorda: '#a3aed0', trilho: '#c9ced9', divisa: '#b9bfcc',
  texto: '#566a82', textoRua: '#5b6b84', halo: '#f7f5f3',
};
const REGEX_RUA = /road|highway|street|motorway|trunk|primary|secondary|tertiary|minor|service|path|bridge|tunnel|link|track/;
const REGEX_FORA = /rail|ferry|aerial|ski|cable|subway|transit/;

/** Cor do nome de cada tipo de lugar (mercado azul, parque verde, escola laranja, saúde vermelho, cultura rosa). */
export const COR_POI = ['match', ['get', 'class'],
  ['shop', 'grocery', 'supermarket', 'convenience', 'mall', 'department_store'], '#3f8fe0',
  ['park', 'garden', 'playground', 'pitch', 'stadium', 'sports'], '#2f9e44',
  ['school', 'college', 'university', 'kindergarten'], '#b8691f',
  ['hospital', 'doctors', 'pharmacy', 'clinic', 'dentist'], '#d6453d',
  ['place_of_worship', 'cemetery'], '#6f7f95',
  ['restaurant', 'cafe', 'fast_food', 'bar', 'ice_cream', 'bakery'], '#e0742f',
  ['attraction', 'museum', 'theatre', 'library', 'arts_centre', 'monument', 'artwork'], '#d63f9a',
  '#6c7f96'];

/** Aplica as cores no mapa do MapLibre `g`. Devolve quantas propriedades mudou (0 se o estilo ainda não carregou). */
export function pintarRota(g) {
  let n = 0, camadas = [];
  try { camadas = g.getStyle().layers || []; } catch (e) { return 0; }
  const C = COR_ROTA;
  for (const l of camadas) {
    const id = l.id || '', sl = l['source-layer'] || '', tudo = `${id} ${sl}`;
    const pintar = (prop, valor) => { try { g.setPaintProperty(id, prop, valor); n++; } catch (e) { /* camada sem essa propriedade */ } };
    const borda = /casing|outline|border/.test(id);
    if (l.type === 'background') pintar('background-color', C.fundo);
    else if (l.type === 'line' && (sl === 'transportation' || REGEX_RUA.test(id)) && !REGEX_FORA.test(id)) {
      if (borda) { pintar('line-color', C.ruaBorda); pintar('line-opacity', 0.55); }
      else { pintar('line-color', /motorway|trunk|primary/.test(id) ? C.ruaForte : C.rua); pintar('line-opacity', 1); }
    } else if (l.type === 'line' && /rail|transit|subway/.test(tudo)) pintar('line-color', C.trilho);
    else if (l.type === 'line' && /boundary|admin/.test(tudo)) pintar('line-color', C.divisa);
    else if (l.type === 'line' && /waterway|water/.test(tudo)) pintar('line-color', C.aguaLinha);
    else if (l.type === 'fill' && (sl === 'building' || /building/.test(id))) {
      pintar('fill-color', C.predio); pintar('fill-outline-color', C.predioBorda);
      pintar('fill-opacity', ['interpolate', ['linear'], ['zoom'], 13, 0, 15, 1]);   // as casinhas aparecem a partir do zoom de bairro
    } else if (l.type === 'fill-extrusion' && /building/.test(tudo)) { pintar('fill-extrusion-color', C.predio); pintar('fill-extrusion-opacity', 0); }
    else if (l.type === 'fill' && (sl === 'water' || /water/.test(id))) pintar('fill-color', C.agua);
    else if (l.type === 'fill' && /wood|forest/.test(tudo)) pintar('fill-color', C.mata);
    else if (l.type === 'fill' && /park|grass|garden|pitch|green|landcover/.test(tudo)) pintar('fill-color', C.parque);
    else if (l.type === 'fill' && /school|college|university/.test(tudo)) pintar('fill-color', C.escola);
    else if (l.type === 'fill' && /hospital/.test(tudo)) pintar('fill-color', C.hospital);
    else if (l.type === 'symbol') {
      const poi = /poi/.test(id) || sl === 'poi';
      const rua = /road|street|highway|motorway|transportation/.test(tudo) && !poi;
      pintar('text-color', poi ? COR_POI : rua ? C.textoRua : C.texto);
      pintar('text-halo-color', C.halo); pintar('text-halo-width', 1.6);
    }
  }
  return n;
}
