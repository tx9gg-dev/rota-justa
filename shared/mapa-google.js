// Mapa do Google (opcional) por baixo do Leaflet, usando a Map Tiles API (tiles 2D de ruas).
// Só entra quando há GOOGLE_MAPS_KEY no config.js. Se qualquer coisa falhar (chave, cota, rede), o map.js volta para o mapa padrão.
// Documentação: docs/MAPA-GOOGLE.md. Regras do Google: https://developers.google.com/maps/documentation/tile/policies

const BASE = 'https://tile.googleapis.com';

/** Usa o Google? Só com chave e se o provedor não estiver forçado para o mapa padrão. */
export const usaGoogle = (chave, provedor = 'auto') => provedor !== 'osm' && /^[A-Za-z0-9_\-]{20,}$/.test(String(chave || '').trim());

// Estilo escuro para os tiles de rua (mesma sintaxe de estilos do Google Maps).
export const ESTILO_ESCURO = [
  { elementType: 'geometry', stylers: [{ color: '#1d2c33' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#9fb4b6' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#10191c' }] },
  { featureType: 'administrative', elementType: 'geometry.stroke', stylers: [{ color: '#2b4147' }] },
  { featureType: 'poi', elementType: 'geometry', stylers: [{ color: '#22363c' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#1b3a33' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#2c444b' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#17262b' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#3b5a60' }] },
  { featureType: 'transit', elementType: 'geometry', stylers: [{ color: '#22363c' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0e1d26' }] },
];

/** Corpo do pedido de sessão (o Google exige uma sessão antes de entregar tiles). */
export function corpoSessao({ escuro = false, escala = 'scaleFactor1x', lingua = 'pt-BR', regiao = 'BR' } = {}) {
  const c = { mapType: 'roadmap', language: lingua, region: regiao, scale: escala };
  if (escala !== 'scaleFactor1x') c.highDpi = true;
  if (escuro) c.styles = ESTILO_ESCURO;
  return c;
}

/** Pede a sessão. Devolve { session, expiry } ou lança erro com o motivo em português. */
export async function criarSessao(chave, opcoes = {}, f = (...a) => fetch(...a)) {
  let r;
  try {
    r = await f(`${BASE}/v1/createSession?key=${encodeURIComponent(chave)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpoSessao(opcoes)) });
  } catch (e) { throw new Error('Sem conexão com o Google Maps.'); }
  if (!r.ok) {
    let det = '';
    try { det = ((await r.json()).error || {}).message || ''; } catch (e) { /* sem detalhe */ }
    throw new Error(r.status === 403 ? 'O Google recusou a chave (confira a restrição de endereço, a API ativada e o faturamento). ' + det : `O Google respondeu ${r.status}. ${det}`);
  }
  const j = await r.json();
  if (!j || !j.session) throw new Error('O Google não devolveu a sessão do mapa.');
  return j;
}

/** Endereço dos tiles para o Leaflet ({z}/{x}/{y} são trocados por ele). */
export const urlTiles = (sessao, chave) => `${BASE}/v1/2dtiles/{z}/{x}/{y}?session=${encodeURIComponent(sessao)}&key=${encodeURIComponent(chave)}`;

/** Texto de direitos que o Google manda mostrar para a área visível (obrigatório). */
export async function buscarCopyright(sessao, chave, zoom, b, f = (...a) => fetch(...a)) {
  try {
    const q = `session=${encodeURIComponent(sessao)}&key=${encodeURIComponent(chave)}&zoom=${Math.round(zoom)}&north=${b.north}&south=${b.south}&east=${b.east}&west=${b.west}`;
    const r = await f(`${BASE}/tile/v1/viewport?${q}`);
    if (!r.ok) return '';
    const j = await r.json();
    return String((j && j.copyright) || '');
  } catch (e) { return ''; }
}
