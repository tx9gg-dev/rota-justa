// Tela do preço: com os serviços de rota fora do ar NÃO desenha reta de avião; avisa, tenta de novo e desenha a rota por ruas.
// NODE_PATH=$(npm root -g) node tests/rota-reta.mjs
// NODE_PATH=$(npm root -g) node tests/corrida.mjs   (Supabase, Leaflet e rotas FALSOS: não fala com serviços reais)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { cpSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const aqui = dirname(fileURLToPath(import.meta.url));
const tmp = join(aqui, '..', '.tmp-rota');
rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
cpSync(join(aqui, '..', 'site'), tmp, { recursive: true });
const cfg = join(tmp, 'shared', 'config.js');
writeFileSync(cfg, readFileSync(cfg, 'utf8').replace('https://SEU-PROJETO.supabase.co', 'https://teste.supabase.co'));
const mock = readFileSync(join(aqui, 'mock-supabase.js'), 'utf8'), falso = readFileSync(join(aqui, 'leaflet-falso.js'), 'utf8');
const cab = {};
readFileSync(join(aqui, '..', 'site', '_headers'), 'utf8').split('\n\n')[0].split('\n').slice(1).forEach((l) => { const i = l.indexOf(':'); if (i > 0) cab[l.slice(0, i).trim()] = l.slice(i + 1).trim(); });
delete cab['Strict-Transport-Security']; delete cab['Cross-Origin-Resource-Policy'];
cab['Content-Security-Policy'] = cab['Content-Security-Policy'].replace('; upgrade-insecure-requests', '');
const tipos = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const srv = createServer((req, res) => { let p = req.url.split('?')[0]; if (p.endsWith('/')) p += 'index.html'; try { res.writeHead(200, { ...cab, 'content-type': tipos[extname(p)] || 'text/plain' }); res.end(readFileSync(join(tmp, p))); } catch { res.writeHead(404); res.end('x'); } }).listen(0);
const base = `http://localhost:${srv.address().port}`;
const b = await chromium.launch();

async function pagina(flags = {}) {
  const ctx = await b.newContext({ viewport: { width: 400, height: 820 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage(); const erros = [];
  p.on('pageerror', (e) => erros.push(e.message));
  p.on('console', (m) => { if (/Content Security Policy|Refused to/i.test(m.text())) erros.push('CSP: ' + m.text()); });
  await p.addInitScript((f) => Object.entries(f).forEach(([k, v]) => localStorage.setItem(k, v)), flags);
  await p.route('**/cdnjs.cloudflare.com/**', (r) => (r.request().url().endsWith('.css') ? r.fulfill({ contentType: 'text/css', body: '' }) : r.fulfill({ contentType: 'text/javascript', body: falso })));
  await p.route('**/*maplibre*', (r) => r.abort()); await p.route('**/unpkg.com/**', (r) => r.abort());
  await p.route('**/tile.openstreetmap.org/**', (r) => r.abort());
  await p.route('**/nominatim.openstreetmap.org/**', (r) => r.abort());
  // rota do carro até o passageiro: faz um "L" (500 m para leste e 100 m para o sul)
  await p.route('**/router.project-osrm.org/**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ routes: [{ distance: 600, duration: 100, geometry: { coordinates: [[-51.65, -23.599], [-51.6458, -23.599], [-51.6458, -23.6]] } }] }) }));
  await p.route('**/@supabase/supabase-js**', (r) => r.fulfill({ contentType: 'text/javascript', body: mock }));
  return { p, erros };
}
const texto = async (p, sel) => (await p.textContent(sel)).replace(/\s+/g, ' ').trim();
const metros = (t) => { const m = t.match(/([\d,.]+)\s*(km|m)\b/); return m ? (m[2] === 'km' ? parseFloat(m[1].replace(',', '.')) * 1000 : parseFloat(m[1])) : NaN; };


const { p, erros } = await pagina({});
let servicoOk = false; const pedidosRota = [];
await p.route('**/router.project-osrm.org/**', (r) => { pedidosRota.push('osrm1'); servicoOk ? r.fulfill({ contentType: 'application/json', body: JSON.stringify({ routes: [{ geometry: { coordinates: [[-51.646, -23.601], [-51.64, -23.601], [-51.64, -23.605], [-51.635, -23.605], [-51.63, -23.61]] } }] }) }) : r.abort(); });
await p.route('**/routing.openstreetmap.de/**', (r) => { pedidosRota.push('osrm2'); r.abort(); });
await p.route('**/valhalla1.openstreetmap.de/**', (r) => { pedidosRota.push('valhalla'); r.abort(); });
await p.route('https://nominatim.openstreetmap.org/search**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify([{ lat: '-23.6100', lon: '-51.6300', class: 'place', type: 'house', display_name: 'x', address: { road: 'Rua das Flores', house_number: '120', neighbourhood: 'Centro', city: 'Jandaia do Sul' } }]) }));
await p.route('**/photon.komoot.io/**', (r) => r.fulfill({ contentType: 'application/json', body: '{"features":[]}' }));
await p.goto(base + '/'); await p.waitForSelector('#qDest');
await p.fill('#qDest', 'Rua das Flores 120'); await p.waitForSelector('[data-act=pick-dest]');
await p.click('[data-act=pick-dest]'); await p.waitForSelector('#bChamar');
const linhasNoMapa = () => p.evaluate(() => window.__L.camadas.filter((c) => c.tipo === 'linha').map((c) => c.pts.length));

// 1. todos os serviços fora do ar: nada de reta; aviso claro; o preço continua
await p.waitForSelector('.aviso-rota', { timeout: 20000 });
assert.match(await texto(p, '.aviso-rota'), /caminho pelas ruas.*preço continua certo/i);
assert.deepEqual(await linhasNoMapa(), [], 'nenhuma linha reta desenhada');
assert.ok(await p.locator('#bChamar').isEnabled(), 'dá para chamar mesmo sem a linha');
assert.ok(pedidosRota.includes('osrm1') && pedidosRota.includes('osrm2') && pedidosRota.includes('valhalla'), 'tentou os três serviços: ' + pedidosRota);
console.log('ok 1: sem serviço de rotas não desenha reta; avisa e deixa chamar');

// 2. o serviço volta: "Tentar de novo" desenha o caminho por ruas (várias esquinas)
servicoOk = true;
await p.click('[data-act=tentar-rota]');
await p.waitForFunction(() => !document.querySelector('.aviso-rota'), null, { timeout: 15000 });
const linhas = await linhasNoMapa();
assert.ok(linhas.length >= 2 && linhas.every((n) => n === 5), 'caminho por ruas desenhado (5 pontos): ' + linhas);
await p.screenshot({ path: '/tmp/preco-rota.png' });
assert.deepEqual(erros, []);
console.log('ok 2: com o serviço de volta, a rota por ruas aparece e o aviso some');
await b.close(); srv.close(); rmSync(tmp, { recursive: true, force: true });
console.log('ROTA POR RUAS OK');
