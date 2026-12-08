// Busca de endereço e rotas. Nominatim/Photon/OSRM públicos servem para desenvolvimento
// (têm limite de uso e não podem ser usados pesado). Em produção, troque por um
// geocodificador pago (Mapbox, MapTiler, Geoapify...), chamado por uma Edge Function.
import { CENTER } from './config.js';
import { hav } from './pricing.js';

// Bairro: no OpenStreetMap de cidades pequenas, um único bairro ("suburb") costuma cobrir a cidade inteira
// e aparecia em todo endereço (ex.: tudo "Vila Operária"). Por isso só usamos o campo mais fino
// (neighbourhood/quarter) e, na falta dele, mostramos só a cidade.
const bairroOsm = (a) => a.neighbourhood || a.quarter || '';

const NOM = 'https://nominatim.openstreetmap.org';
const PHOTON = 'https://photon.komoot.io/api/';

async function getJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

function deNominatim(arr, q) {
  const temNumero = /\b\d{1,5}\b/.test(q);
  return arr.map((o) => {
    const a = o.address || {};
    const via = a.road || a.pedestrian || '';
    const cidade = a.city || a.town || a.village || a.municipality || '';
    const nome = via ? via + (a.house_number ? ', ' + a.house_number : '') : (o.display_name || '').split(', ')[0];
    const sub = [bairroOsm(a), cidade].filter(Boolean).join(' · ');
    return { nome, sub, lat: +o.lat, lng: +o.lon, semNumero: temNumero && !!via && !a.house_number };
  });
}
function dePhoton(j, q) {
  const temNumero = /\b\d{1,5}\b/.test(q);
  return (j.features || []).map((f) => {
    const o = f.properties || {};
    const via = o.street || o.name || q;
    return {
      nome: via + (o.housenumber ? ', ' + o.housenumber : ''),
      sub: [o.locality, o.city || o.county, o.state].filter(Boolean).join(' · '),
      lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0],
      semNumero: temNumero && !o.housenumber,
    };
  });
}

/** Busca livre no Brasil, puxando para perto de "perto" (sem travar). */
export async function buscarEndereco(q, { perto = CENTER } = {}) {
  const d = 0.25;
  const vb = `${perto[1] - d},${perto[0] + d},${perto[1] + d},${perto[0] - d}`;
  try {
    const arr = await getJson(`${NOM}/search?format=json&addressdetails=1&countrycodes=br&limit=8&accept-language=pt-BR&viewbox=${vb}&q=${encodeURIComponent(q)}`);
    return deNominatim(arr, q);
  } catch (e) {
    const j = await getJson(`${PHOTON}?limit=8&lat=${perto[0]}&lon=${perto[1]}&q=${encodeURIComponent(q)}`);
    return dePhoton(j, q);
  }
}

/** Busca só dentro de uma cidade (cidade = {cidade, lat, lng}). Ruas de outras cidades não entram. */
export async function buscarNaCidade(q, cidade) {
  const d = 0.15;
  const vb = `${cidade.lng - d},${cidade.lat + d},${cidade.lng + d},${cidade.lat - d}`;
  const consulta = `${q}, ${cidade.cidade}`;
  try {
    const arr = await getJson(`${NOM}/search?format=json&addressdetails=1&countrycodes=br&limit=8&accept-language=pt-BR&viewbox=${vb}&bounded=1&q=${encodeURIComponent(consulta)}`);
    return deNominatim(arr, q);
  } catch (e) {
    const j = await getJson(`${PHOTON}?limit=10&lat=${cidade.lat}&lon=${cidade.lng}&q=${encodeURIComponent(consulta)}`);
    return dePhoton(j, q).filter((r) => hav([cidade.lat, cidade.lng], [r.lat, r.lng]) < 30);
  }
}

export async function reverso(lat, lng) {
  try {
    const o = await getJson(`${NOM}/reverse?format=json&zoom=18&addressdetails=1&accept-language=pt-BR&lat=${lat}&lon=${lng}`);
    const a = o.address || {};
    if (!a.road) return null;
    return a.road + (a.house_number ? ', ' + a.house_number : '') + (bairroOsm(a) ? ' · ' + bairroOsm(a) : '');
  } catch (e) {
    return null;
  }
}

/** Rota pelas ruas. Se falhar, devolve uma linha reta. */
// Serviços de rota gratuitos. Eles são consultados AO MESMO TEMPO e vale o primeiro que responder (antes era um de cada vez,
// e se o primeiro demorava o app desistia e desenhava uma reta). Dois usam OSRM e um usa Valhalla (outro motor), todos sobre o OpenStreetMap.
// Para muito movimento, troque por um serviço com conta própria ou hospede o seu: os públicos podem limitar o uso.
export const ROTEADORES_OSRM = ['https://router.project-osrm.org/route/v1/driving', 'https://routing.openstreetmap.de/routed-car/route/v1/driving'];
const VALHALLA = 'https://valhalla1.openstreetmap.de/route';

/** Decodifica o formato "polyline" do Valhalla (precisão 6) em [[lat, lng], ...]. */
export function decodificarPolyline(str, precisao = 6) {
  const f = 10 ** precisao, out = [];
  let i = 0, lat = 0, lng = 0;
  const ler = () => { let b, sh = 0, r = 0; do { b = str.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32 && i <= str.length); return r & 1 ? ~(r >> 1) : r >> 1; };
  while (i < str.length) { lat += ler(); lng += ler(); out.push([lat / f, lng / f]); }
  return out;
}

async function buscarJson(url, tempo, opcoes = {}) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), tempo);
  try {
    const r = await fetch(url, { signal: c.signal, ...opcoes });
    if (!r.ok) return null;
    return await r.json();
  } catch (e) { return null; } finally { clearTimeout(t); }
}
const pontosOsrm = (j) => { const g = j && j.routes && j.routes[0] && j.routes[0].geometry; return g && g.coordinates && g.coordinates.length >= 2 ? g.coordinates.map((p) => [p[1], p[0]]) : null; };
const pontosValhalla = (j) => { const l = j && j.trip && j.trip.legs && j.trip.legs[0]; const p = l && l.shape ? decodificarPolyline(l.shape, 6) : null; return p && p.length >= 2 ? p : null; };
const primeiroQueResponder = (promessas) => new Promise((ok) => {
  let falhas = 0;
  promessas.forEach((p) => p.then((v) => { if (v) ok(v); else if (++falhas === promessas.length) ok(null); }, () => { if (++falhas === promessas.length) ok(null); }));
});

const cacheRotas = new Map();
/**
 * Rota pelas RUAS entre dois pontos. Devolve { pts, reta }. `reta: true` significa que NENHUM serviço respondeu e `pts` é só a linha
 * reta (nunca desenhe isso como se fosse caminho: avise a pessoa e tente de novo).
 */
export async function rotaRuas(a, b, { tempo = 9000 } = {}) {
  const chave = [a[0], a[1], b[0], b[1]].map((x) => (+x).toFixed(4)).join(',');
  if (cacheRotas.has(chave)) return { pts: cacheRotas.get(chave), reta: false };
  const urlOsrm = (base) => `${base}/${a[1]},${a[0]};${b[1]},${b[0]}?overview=full&geometries=geojson`;
  const pedidos = ROTEADORES_OSRM.map((base) => buscarJson(urlOsrm(base), tempo).then(pontosOsrm));
  const corpo = { locations: [{ lat: a[0], lon: a[1] }, { lat: b[0], lon: b[1] }], costing: 'auto' };
  pedidos.push(buscarJson(`${VALHALLA}?json=${encodeURIComponent(JSON.stringify(corpo))}`, tempo).then(pontosValhalla));
  const pts = await primeiroQueResponder(pedidos);
  if (!pts) return { pts: [a, b], reta: true };
  if (cacheRotas.size > 40) cacheRotas.delete(cacheRotas.keys().next().value);
  cacheRotas.set(chave, pts);
  return { pts, reta: false };
}

/** Compatível com o código antigo: só os pontos (reta se tudo falhar). Prefira rotaRuas, que avisa quando é reta. */
export async function rota(a, b) { return (await rotaRuas(a, b)).pts; }


const TIPOS = {
  supermarket: 'Supermercado', convenience: 'Conveniência', bakery: 'Padaria', butcher: 'Açougue', greengrocer: 'Hortifrúti', mall: 'Shopping', marketplace: 'Feira',
  pharmacy: 'Farmácia', chemist: 'Farmácia', hospital: 'Hospital', clinic: 'Clínica', doctors: 'Consultório', dentist: 'Dentista',
  restaurant: 'Restaurante', cafe: 'Café', bar: 'Bar', pub: 'Bar', fast_food: 'Lanchonete', ice_cream: 'Sorveteria',
  fuel: 'Posto', bank: 'Banco', atm: 'Caixa eletrônico', post_office: 'Correios', school: 'Escola', kindergarten: 'Creche', university: 'Universidade', college: 'Faculdade',
  bus_station: 'Rodoviária', bus_stop: 'Ponto de ônibus', place_of_worship: 'Igreja', townhall: 'Prefeitura', police: 'Polícia', fire_station: 'Bombeiros',
  park: 'Parque', garden: 'Praça', playground: 'Parquinho', stadium: 'Estádio', pitch: 'Quadra', sports_centre: 'Ginásio', cinema: 'Cinema', theatre: 'Teatro',
  hairdresser: 'Salão', beauty: 'Beleza', clothes: 'Loja de roupas', hardware: 'Material de construção', car_repair: 'Oficina', car_wash: 'Lava-jato',
  hotel: 'Hotel', guest_house: 'Pousada', cemetery: 'Cemitério', residential: '', suburb: 'Bairro', neighbourhood: 'Bairro', city: 'Cidade', town: 'Cidade', village: 'Vila',
};
const tipoDe = (v) => (v && TIPOS[v]) || '';
const norm = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

function lugarNominatim(o) {
  const a = o.address || {};
  const via = a.road || a.pedestrian || '';
  const num = a.house_number ? ', ' + a.house_number : '';
  const cidade = a.city || a.town || a.village || a.municipality || '';
  const ehVia = ['highway', 'place', 'boundary'].includes(o.class);
  const nomeLugar = !ehVia && o.name ? o.name : '';
  const nome = nomeLugar || (via ? via + num : (o.display_name || '').split(', ')[0]);
  const sub = [nomeLugar && via ? via + num : '', bairroOsm(a), cidade].filter(Boolean).join(' · ');
  return { nome, sub, tipo: nomeLugar ? tipoDe(o.type) : '', cidade, lat: +o.lat, lng: +o.lon, semNumero: !nomeLugar && !!via && !a.house_number };
}
function lugarPhoton(f) {
  const o = f.properties || {};
  const via = o.street || '';
  const num = o.housenumber ? ', ' + o.housenumber : '';
  const poi = o.name && !['highway', 'place', 'boundary'].includes(o.osm_key);
  const nome = poi ? o.name : (via ? via + num : o.name || '');
  const sub = [poi && via ? via + num : '', o.locality, o.city || o.county].filter(Boolean).join(' · ');
  return { nome, sub, tipo: poi ? tipoDe(o.osm_value) : '', cidade: o.city || o.county || '', lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], semNumero: !poi && !!via && !o.housenumber };
}

const TIPO_VIA = /^(rua|r|avenida|av|travessa|tv|alameda|al|rodovia|estrada|praça|praca|largo|beco|via)\.?$/i;

/**
 * Separa "Rua Tal 123" ou "Av. Brasil, 1500, Jandaia" em { rua, num, cidade }.
 * Devolve null quando não há número de casa (ex.: "Rua 15 de Novembro" é só o nome da rua).
 */
export function separarNumero(q) {
  const t = String(q || '').trim().replace(/\s+/g, ' ');
  const m = t.match(/^(.+?)[\s,]+(?:n[º°o.]*\s*)?(\d{1,5}[a-z]?)(?:\s*,\s*(.+))?$/i);
  if (!m) return null;
  const rua = m[1].replace(/[,\s]+$/, '');
  if (rua.length < 3 || !/[a-zà-ú]/i.test(rua) || TIPO_VIA.test(rua) || /\b(de|do|da|dos|das)$/i.test(rua)) return null;
  return { rua, num: m[2].toUpperCase(), cidade: (m[3] || '').trim() };
}

/** Busca de endereços E lugares (mercado, farmácia, praça...). Junta as fontes, tira repetidos e ordena.
 *  Se a pessoa digitar o número da casa ("Rua Tal 123"), procura o número exato primeiro; se o mapa não tiver
 *  esse número, mostra a rua com o número digitado e posição aproximada (aprox: true). */
export async function buscarLugares(q, { perto = CENTER } = {}) {
  const d = 0.3;
  const vb = `${perto[1] - d},${perto[0] + d},${perto[1] + d},${perto[0] - d}`;
  const sep = separarNumero(q);
  const estruturada = sep
    ? getJson(`${NOM}/search?format=json&addressdetails=1&countrycodes=br&limit=6&accept-language=pt-BR&viewbox=${vb}&street=${encodeURIComponent(sep.num + ' ' + sep.rua)}${sep.cidade ? '&city=' + encodeURIComponent(sep.cidade) : ''}`)
    : Promise.reject(new Error('sem número'));
  const [n, p, e] = await Promise.allSettled([
    getJson(`${NOM}/search?format=json&addressdetails=1&countrycodes=br&limit=8&accept-language=pt-BR&viewbox=${vb}&q=${encodeURIComponent(q)}`),
    getJson(`${PHOTON}?limit=8&lat=${perto[0]}&lon=${perto[1]}&q=${encodeURIComponent(sep ? sep.rua + ' ' + sep.num + (sep.cidade ? ' ' + sep.cidade : '') : q)}`),
    estruturada,
  ]);
  if (n.status === 'rejected' && p.status === 'rejected' && e.status === 'rejected') throw new Error('sem busca');
  const todos = [
    ...(e.status === 'fulfilled' ? e.value.map(lugarNominatim) : []),
    ...(p.status === 'fulfilled' ? (p.value.features || []).map(lugarPhoton) : []),
    ...(n.status === 'fulfilled' ? n.value.map(lugarNominatim) : []),
  ].filter((r) => r.nome && Number.isFinite(r.lat) && Number.isFinite(r.lng));
  const temNum = (r) => !!sep && new RegExp(`(^|[^0-9])${sep.num}\\s*$`, 'i').test(r.nome.split(' · ')[0]);
  const vistos = [];
  const unicos = todos.filter((r) => {
    const ja = vistos.some((v) => hav([v.lat, v.lng], [r.lat, r.lng]) < 0.06 && (norm(v.nome) === norm(r.nome) || norm(v.nome).includes(norm(r.nome)) || norm(r.nome).includes(norm(v.nome))));
    if (!ja) vistos.push(r);
    return !ja;
  });
  // número exato primeiro; depois as mais perto
  const ordem = (r) => (temNum(r) ? 0 : 1);
  const lista = unicos.sort((a, b) => ordem(a) - ordem(b) || hav(perto, [a.lat, a.lng]) - hav(perto, [b.lat, b.lng])).slice(0, 8);
  if (sep && !lista.some(temNum)) {
    // o mapa não tem esse número: usa a rua mais parecida, com o número digitado, e avisa que é aproximado
    const rua = lista.find((r) => norm(r.nome).includes(norm(sep.rua).replace(TIPO_PREFIXO, '')) || norm(sep.rua).includes(norm(r.nome.split(',')[0])));
    if (rua) {
      const base = rua.nome.split(',')[0];
      lista.unshift({ ...rua, nome: `${base}, ${sep.num}`, semNumero: false, aprox: true });
      if (lista.length > 8) lista.pop();
    }
  }
  return lista;
}
const TIPO_PREFIXO = /^(rua|avenida|av|travessa|alameda|rodovia|estrada)\s+/;
