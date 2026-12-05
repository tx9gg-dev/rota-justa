// Busca de endereço e rotas. Nominatim/Photon/OSRM públicos servem para desenvolvimento
// (têm limite de uso e não podem ser usados pesado). Em produção, troque por um
// geocodificador pago (Mapbox, MapTiler, Geoapify...), chamado por uma Edge Function.
import { CENTER } from './config.js';
import { hav } from './pricing.js';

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
    const sub = [a.suburb || a.neighbourhood || a.city_district, cidade].filter(Boolean).join(' · ');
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
      sub: [o.district || o.locality, o.city || o.county, o.state].filter(Boolean).join(' · '),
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
    return a.road + (a.house_number ? ', ' + a.house_number : '') + (a.suburb ? ' · ' + a.suburb : '');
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
