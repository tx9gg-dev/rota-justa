// Rotas pelas ruas: vários serviços ao mesmo tempo, sem "reta de avião": node tests/unit-rota.mjs
import assert from 'node:assert/strict';
const A = [-23.6, -51.6458], B = [-23.61, -51.63];
// codificador polyline6 só para o teste
const cod = (pts) => { let la = 0, lo = 0, o = ''; const e = (v) => { v = v < 0 ? ~(v << 1) : v << 1; let s = ''; while (v >= 32) { s += String.fromCharCode((32 | (v & 31)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); }; for (const [a, b] of pts) { const x = Math.round(a * 1e6), y = Math.round(b * 1e6); o += e(x - la) + e(y - lo); la = x; lo = y; } return o; };
const RUAS = [[-23.6, -51.6458], [-23.6, -51.64], [-23.605, -51.64], [-23.61, -51.63]];
const osrm = { routes: [{ geometry: { coordinates: RUAS.map(([a, b]) => [b, a]) } }] };
const valhalla = { trip: { legs: [{ shape: cod(RUAS) }] } };
let comportamento = {}; const chamadas = [];
globalThis.fetch = async (url, { signal } = {}) => {
  chamadas.push(url);
  const quem = url.includes('router.project-osrm') ? 'osrm1' : url.includes('routing.openstreetmap.de') ? 'osrm2' : 'valhalla';
  const c = comportamento[quem] || {};
  if (c.atraso) await new Promise((ok, no) => { const t = setTimeout(ok, c.atraso); signal && signal.addEventListener('abort', () => { clearTimeout(t); no(Object.assign(new Error('abort'), { name: 'AbortError' })); }); });
  if (c.falha) throw new Error('rede');
  if (c.status) return { ok: false, status: c.status, json: async () => ({}) };
  return { ok: true, json: async () => (quem === 'valhalla' ? valhalla : osrm) };
};
const G = await import('../site/shared/geo.js');

// decodificação
const dec = G.decodificarPolyline(cod(RUAS), 6);
assert.equal(dec.length, 4); dec.forEach((p, i) => { assert.ok(Math.abs(p[0] - RUAS[i][0]) < 1e-6 && Math.abs(p[1] - RUAS[i][1]) < 1e-6); });

// 1. o primeiro cai, o segundo responde
comportamento = { osrm1: { falha: true } };
let r = await G.rotaRuas(A, B);
assert.equal(r.reta, false); assert.equal(r.pts.length, 4, 'caminho com esquinas, não 2 pontos');
// 2. só o Valhalla (outro motor) responde
comportamento = { osrm1: { status: 503 }, osrm2: { falha: true } };
r = await G.rotaRuas([-23.6001, -51.6458], B);
assert.equal(r.reta, false); assert.deepEqual(r.pts[1], RUAS[1]);
// 3. o lento não atrasa: vale o primeiro que responder
comportamento = { osrm1: { atraso: 3000 }, osrm2: { atraso: 30 }, valhalla: { atraso: 3000 } };
const t0 = Date.now(); r = await G.rotaRuas([-23.6002, -51.6458], B);
assert.equal(r.reta, false); assert.ok(Date.now() - t0 < 1500, 'não esperou o servidor lento: ' + (Date.now() - t0));
// 4. todos falham: devolve reta MARCADA como reta (o app não desenha isso)
comportamento = { osrm1: { falha: true }, osrm2: { status: 500 }, valhalla: { falha: true } };
r = await G.rotaRuas([-23.7, -51.7], [-23.71, -51.71]);
assert.equal(r.reta, true); assert.equal(r.pts.length, 2);
// 5. resposta sem rota (corpo vazio) também conta como falha
comportamento = {}; const velho = globalThis.fetch;
globalThis.fetch = async () => ({ ok: true, json: async () => ({ code: 'NoRoute', routes: [] }) });
r = await G.rotaRuas([-23.8, -51.8], [-23.81, -51.81]); assert.equal(r.reta, true);
globalThis.fetch = velho;
// 6. cache: mesma rota não chama os serviços de novo
comportamento = {}; await G.rotaRuas([-23.9, -51.9], B); const n = chamadas.length; await G.rotaRuas([-23.9, -51.9], B);
assert.equal(chamadas.length, n, 'usou o cache');
// 7. compatibilidade: rota() ainda devolve só os pontos
assert.ok(Array.isArray(await G.rota([-23.9, -51.9], B)));
console.log('OK: rotas pelas ruas (vários serviços em paralelo, plano B, reta só marcada como falha)');
