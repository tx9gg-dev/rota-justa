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


// ---------- Base própria de endereços com número (IBGE/CNEFE, no Supabase) ----------
// O app registra a função que consulta o banco (setBaseEnderecos). Sem ela, ou se falhar, a busca segue só com o OpenStreetMap.
let baseFn = null;
export function setBaseEnderecos(fn) { baseFn = fn; }

const semAcento = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Separa "rua das flores, 123" em { rua: 'rua das flores', numero: 123 }. Sem número útil, devolve numero null. */
export function separarEndereco(q) {
  let t = semAcento(q).replace(/[^a-z0-9 ,/.\-]/g, ' ').replace(/\s+/g, ' ').trim();
  let numero = null;
  // número no fim ("rua x 123", "rua x, 123", "rua x nº 123") ou logo depois de uma vírgula ("rua x, 123, cambira")
  const m = t.match(/^(.*?)[ ,]+(?:n\.?[o°º]?\.? *)?(\d{1,5})$/) || t.match(/^(.*?), *(?:n\.?[o°º]?\.? *)?(\d{1,5})(?:[ ,\-].*)?$/);
  if (m && m[1].replace(/[^a-z]/g, '').length >= 3) { t = m[1]; numero = +m[2]; }
  t = t.replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  // tira o tipo da via no começo ("rua", "av", "avenida"...) para casar com qualquer escrita
  t = t.replace(/^(rua|r|avenida|av|travessa|tv|alameda|al|praca|pc|rodovia|rod|estrada|est|beco|viela)\.? +/, '');
  return { rua: t, numero };
}

async function buscarBase(q, perto) {
  if (!baseFn) return [];
  const { rua, numero } = separarEndereco(q);
  if (rua.length < 3) return [];
  try {
    const rows = await baseFn({ rua, numero, lat: perto[0], lng: perto[1] });
    return (rows || []).map((r) => ({
      nome: r.nome, sub: [r.bairro, r.cidade].filter(Boolean).join(' · '), tipo: '', cidade: r.cidade || '',
      lat: +r.lat, lng: +r.lng, semNumero: !!r.aprox, aprox: !!r.aprox, base: true,
    })).filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng));
  } catch (e) {
    return [];
  }
}

// Cada fonte tem um tempo máximo: se o servidor público demorar, a busca não fica esperando por ele.
async function getJson(url, ms = 4500) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(url, { signal: c.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

// Guarda por 5 minutos o resultado de buscas já feitas (repetir a mesma busca é instantâneo).
const CACHE = new Map();
function lembrar(chave, valor) {
  if (!valor || !valor.length) return valor;
  if (CACHE.size >= 40) CACHE.delete(CACHE.keys().next().value);
  CACHE.set(chave, { t: Date.now(), v: valor });
  return valor;
}
function lembrado(chave) {
  const c = CACHE.get(chave);
  return c && Date.now() - c.t < 300000 ? c.v : null;
}
const chaveBusca = (tipo, q, p) => `${tipo}|${semAcento(q).replace(/\s+/g, ' ').trim()}|${p ? p[0].toFixed(2) + ',' + p[1].toFixed(2) : ''}`;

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
    const arr = await getJson(`${NOM}/search?format=json&addressdetails=1&countrycodes=br&limit=8&accept-language=pt-BR&viewbox=${vb}&q=${encodeURIComponent(q)}`, 3500);
    return deNominatim(arr, q);
  } catch (e) {
    const j = await getJson(`${PHOTON}?limit=8&lat=${perto[0]}&lon=${perto[1]}&q=${encodeURIComponent(q)}`);
    return dePhoton(j, q);
  }
}

/** Busca só dentro de uma cidade (cidade = {cidade, lat, lng}). Ruas de outras cidades não entram. */
export async function buscarNaCidade(q, cidade, { aoParcial } = {}) {
  const chave = chaveBusca('cidade:' + cidade.cidade, q);
  const guardado = lembrado(chave);
  if (guardado) return guardado;
  const centro = [cidade.lat, cidade.lng];
  const po = buscarNaCidadeOsm(q, cidade);   // as duas fontes saem ao mesmo tempo
  po.catch(() => {});
  const daBase = (await buscarBase(q, centro)).filter((r) => hav(centro, [r.lat, r.lng]) < 30);
  if (aoParcial && daBase.length) aoParcial(juntar(daBase, [], q));   // o banco responde rápido: mostra já
  const osm = await po.catch((e) => { if (daBase.length) return []; throw e; });
  return lembrar(chave, juntar(daBase, osm, q));
}
async function buscarNaCidadeOsm(q, cidade) {
  const d = 0.15;
  const vb = `${cidade.lng - d},${cidade.lat + d},${cidade.lng + d},${cidade.lat - d}`;
  const consulta = `${q}, ${cidade.cidade}`;
  try {
    const arr = await getJson(`${NOM}/search?format=json&addressdetails=1&countrycodes=br&limit=8&accept-language=pt-BR&viewbox=${vb}&bounded=1&q=${encodeURIComponent(consulta)}`, 3500);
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
export async function rota(a, b) {
  try {
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), 5000);
    const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${a[1]},${a[0]};${b[1]},${b[0]}?overview=full&geometries=geojson`, { signal: c.signal });
    clearTimeout(t);
    const j = await r.json();
    return j.routes[0].geometry.coordinates.map((p) => [p[1], p[0]]);
  } catch (e) {
    return [a, b];
  }
}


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

/** Busca de endereços E lugares (mercado, farmácia, praça...). Junta duas fontes, tira repetidos e ordena por distância. */
export async function buscarLugares(q, { perto = CENTER, aoParcial } = {}) {
  const chave = chaveBusca('lugares', q, perto);
  const guardado = lembrado(chave);
  if (guardado) return guardado;
  const d = 0.3;
  const vb = `${perto[1] - d},${perto[0] + d},${perto[1] + d},${perto[0] - d}`;
  const est = { n: null, p: null, b: null };
  // Mostra o que chegar primeiro (o banco costuma ser o mais rápido) e vai melhorando quando as outras fontes respondem.
  const montar = () => juntar(est.b || [], [
    ...(est.p ? (est.p.features || []).map(lugarPhoton) : []),
    ...(est.n ? est.n.map(lugarNominatim) : []),
  ].filter((r) => r.nome && Number.isFinite(r.lat) && Number.isFinite(r.lng)), q, perto);
  const chegou = (k) => (v) => { est[k] = v; if (aoParcial) { const r = montar(); if (r.length) aoParcial(r); } return v; };
  const [n, p, b] = await Promise.allSettled([
    getJson(`${NOM}/search?format=json&addressdetails=1&countrycodes=br&limit=8&accept-language=pt-BR&viewbox=${vb}&q=${encodeURIComponent(q)}`).then(chegou('n')),
    getJson(`${PHOTON}?limit=8&lat=${perto[0]}&lon=${perto[1]}&q=${encodeURIComponent(q)}`).then(chegou('p')),
    buscarBase(q, perto).then(chegou('b')),
  ]);
  if (n.status === 'rejected' && p.status === 'rejected' && !(est.b && est.b.length)) throw new Error('sem busca');
  return lembrar(chave, montar());
}

/**
 * Junta a base do IBGE com o OpenStreetMap. Casa com o número exato no OpenStreetMap (mapeada por gente) vem primeiro;
 * depois a base do IBGE (casa exata, depois estimada); depois o resto, do mais perto para o mais longe.
 */
const PALAVRAS_FRACAS = new Set(['rua', 'r', 'avenida', 'av', 'travessa', 'tv', 'alameda', 'al', 'praca', 'pc', 'rodovia', 'rod', 'estrada', 'est', 'beco', 'viela', 'da', 'de', 'do', 'das', 'dos', 'e']);
/** De 0 a 1: quantas palavras que a pessoa digitou aparecem no nome do resultado ("ramiro silva rocha" casa 100% com "Rua Ramiro da Silva Rocha"). */
function relevancia(r, q) {
  const pal = norm(q).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w && !/^\d+$/.test(w) && !PALAVRAS_FRACAS.has(w));
  if (!pal.length) return 1;
  const alvo = norm(`${r.nome || ''} ${r.sub || ''}`).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
  return pal.filter((w) => alvo.some((a) => a === w || a.startsWith(w))).length / pal.length;
}
const faixa = (rel) => (rel >= 0.999 ? 0 : rel >= 0.5 ? 1 : 2);

function juntar(daBase, osm, q, perto = null) {
  const temNumero = /\b\d{1,5}\b/.test(q);
  const lista = [...daBase, ...osm].filter((r) => r.nome && Number.isFinite(r.lat) && Number.isFinite(r.lng));
  const vistos = [];
  const unicos = [];
  const ordenados = [...lista].sort((a, b) => peso(a, temNumero) - peso(b, temNumero));
  for (const r of ordenados) {
    const ja = vistos.some((v) => hav([v.lat, v.lng], [r.lat, r.lng]) < 0.06 && (norm(v.nome) === norm(r.nome) || norm(v.nome).includes(norm(r.nome)) || norm(r.nome).includes(norm(v.nome))));
    if (!ja) { vistos.push(r); unicos.push(r); }
  }
  const grupo = (r) => peso(r, temNumero);
  // Primeiro o que casa com o que foi digitado (nome da rua), depois o tipo de resultado, e só então o mais perto.
  const rel = new Map(unicos.map((r) => [r, faixa(relevancia(r, q))]));
  const forte = (r) => (grupo(r) <= 2 ? 0 : 1);
  const ord = unicos.sort((a, b) => forte(a) - forte(b) || rel.get(a) - rel.get(b) || grupo(a) - grupo(b) || (perto ? hav(perto, [a.lat, a.lng]) - hav(perto, [b.lat, b.lng]) : 0));
  // Digitou rua + número e achei esse endereço: mostra só ele (nada de outras ruas, escolas e lugares parecidos).
  // Casa exata primeiro; se não há exata, só as aproximadas.
  const fortes = ord.filter((r) => grupo(r) <= 2 && (rel.get(r) < 2));
  if (temNumero && fortes.length) {
    const exatas = fortes.filter((r) => grupo(r) <= 1);
    return (exatas.length ? exatas : fortes).slice(0, 3);
  }
  return ord.slice(0, 8);
}
function peso(r, temNumero) {
  const comNumero = /,\s*\d/.test(r.nome);
  if (temNumero && comNumero && !r.semNumero && !r.base) return 0;   // OpenStreetMap com o número exato
  if (r.base && !r.aprox) return 1;                                   // base do IBGE, casa exata
  if (r.base && temNumero) return 2;                                  // base do IBGE, posição estimada
  if (r.base) return 3.5;                                             // só a rua, sem número: o OpenStreetMap tem o traçado melhor
  return 3;                                                           // o resto
}
