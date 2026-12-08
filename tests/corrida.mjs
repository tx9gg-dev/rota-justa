// Corrida em andamento (passageiro): carro animado, tempo de chegada, etapas, carrinhos por perto e tema escuro.
// NODE_PATH=$(npm root -g) node tests/corrida.mjs   (Supabase, Leaflet e rotas FALSOS: não fala com serviços reais)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { cpSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const aqui = dirname(fileURLToPath(import.meta.url));
const tmp = join(aqui, '..', '.tmp-corrida');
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

// 1. motorista a caminho: etapas, cartão do motorista, placa, código, tempo e distância
const { p, erros } = await pagina({ mockCorrida: 'aceita' });
await p.goto(base + '/');
await p.waitForSelector('.passos', { timeout: 6000 }).catch(async (e) => { console.log('ERROS', erros, '\nTEXTO', (await p.textContent('#sheet')).slice(0, 300)); throw e; });
const s1 = await texto(p, '#sheet');
assert.match(s1, /Motorista a caminho/); assert.match(s1, /Carlos Souza/); assert.match(s1, /ABC1D23/); assert.match(s1, /4821/); assert.match(s1, /Rua A, 10/); assert.match(s1, /Rua B, 200/);
assert.equal(await texto(p, '.passos li.on'), 'A caminho');
await p.waitForFunction(() => /\d+ min/.test(document.querySelector('#eta')?.textContent || ''), null, { timeout: 5000 }).catch(async (e) => { console.log('ETA:', await p.textContent('#eta'), erros); throw e; });
const eta0 = await texto(p, '#eta'); const d0 = metros(eta0);
assert.ok(d0 > 400 && d0 < 800, 'distância inicial perto de 600 m: ' + eta0);
assert.ok(await p.locator('[data-act=compartilhar]').count() && await p.locator('[data-act=sos]').count() && await p.locator('[data-act=cancelar]').count());
console.log('ok 1: motorista a caminho (etapas, motorista, placa, código, tempo e distância):', eta0);

// 2. o carro DESLIZA até a posição nova (muitos quadros, nada de pulo) e o tempo diminui
const carro = () => p.evaluate(() => { const c = window.__L.carros().find((x) => !/vizinho/.test(x.op.icon.html)); return c ? { n: c.hist.length, ll: c.ll } : null; });
const antes = await carro(); assert.ok(antes, 'o carro do motorista está no mapa');
await p.evaluate(() => window.__emit('motoristas', { lat: -23.599, lng: -51.6492, rumo: 90, vel_kmh: 30 }));   // ~80 m adiante, em cima da rota
await p.waitForTimeout(7000);
const depois = await carro();
assert.ok(depois.n - antes.n >= 10, 'animou em vários quadros: ' + (depois.n - antes.n));
assert.ok(Math.abs(depois.ll[1] - -51.6492) < 0.00005, 'chegou na posição nova: ' + depois.ll);
const eta1 = await texto(p, '#eta'); assert.ok(metros(eta1) < d0 - 30, `a distância diminuiu: ${eta0} -> ${eta1}`);
const rot = await p.evaluate(() => window.__L.carros().find((x) => !/vizinho/.test(x.op.icon.html)).getElement().querySelector('svg').style.transform);
assert.match(rot, /rotate\(/, 'o carro gira');
console.log('ok 2: carro desliza em', depois.n - antes.n, 'quadros e o tempo é refeito:', eta1);

// 3. quase lá: aviso e "Chegando"
await p.evaluate(() => window.__emit('motoristas', { lat: -23.5999, lng: -51.6459, rumo: 90, vel_kmh: 10 }));
await p.waitForFunction(() => /Chegando/.test(document.querySelector('#eta')?.textContent || ''), null, { timeout: 4000 });
await p.waitForFunction(() => /chegando/i.test(document.querySelector('#toast')?.textContent || ''));
console.log('ok 3: perto do embarque mostra "Chegando" e avisa');

// 4. etapas: chegou -> em viagem (com horário de chegada)
await p.evaluate(() => window.__emit('corridas', { id: 'c1', status: 'chegou', motorista_id: 'm1' }));
await p.waitForFunction(() => /Seu motorista chegou/.test(document.querySelector('#sheet').textContent), null, { timeout: 5000 }).catch(async (e) => { console.log('SHEET:', (await p.textContent('#sheet')).slice(0, 200), erros); throw e; });
assert.equal(await texto(p, '.passos li.on'), 'No embarque'); assert.equal(await p.locator('#eta').count(), 0);
await p.evaluate(() => window.__emit('corridas', { id: 'c1', status: 'em_andamento', motorista_id: 'm1' }));
await p.waitForFunction(() => /Em viagem/.test(document.querySelector('.trip-h')?.textContent || ''));
assert.equal(await texto(p, '.passos li.on'), 'Em viagem'); assert.equal(await p.locator('[data-act=cancelar]').count(), 0, 'não cancela durante a viagem');
await p.waitForFunction(() => /chega às \d\d:\d\d/.test(document.querySelector('#eta')?.textContent || ''), null, { timeout: 5000 });
console.log('ok 4: etapas No embarque e Em viagem, com horário de chegada');
assert.deepEqual(erros, []);

// 5. tema escuro no app inteiro: fundo, texto e cartões trocam; claro continua legível
await p.screenshot({ path: '/tmp/corrida-claro.png' });
await p.evaluate(() => document.querySelector('[data-act=perfil]') && 0);
await p.evaluate(() => { localStorage.setItem('rj-aparencia', 'escuro'); });
await p.reload(); await p.waitForSelector('.passos');
assert.equal(await p.evaluate(() => document.documentElement.dataset.tema), 'escuro');
const cores = await p.evaluate(() => { const g = (el, k) => getComputedStyle(el)[k]; return { folha: g(document.querySelector('#sheet'), 'backgroundColor'), texto: g(document.querySelector('.trip-h'), 'color'), cartao: g(document.querySelector('.mot'), 'backgroundColor') }; });
assert.equal(cores.folha, 'rgb(19, 30, 33)'); assert.equal(cores.texto, 'rgb(233, 242, 240)'); assert.notEqual(cores.cartao, 'rgb(255, 255, 255)');
await p.screenshot({ path: '/tmp/corrida-escuro.png' });
console.log('ok 5: tema escuro aplicado à tela da corrida');
await p.context().close();

// 6. carrinhos por perto na tela inicial
{
  const { p, erros } = await pagina({ mockProx: 'sim' });
  await p.goto(base + '/');
  await p.waitForSelector('#proxinfo');
  await p.waitForFunction(() => /2 motoristas por perto/.test(document.querySelector('#proxinfo')?.textContent || ''), null, { timeout: 6000 });
  assert.equal(await p.evaluate(() => window.__L.carros().filter((c) => /vizinho/.test(c.op.icon.html)).length), 2, 'dois carrinhos no mapa');
  await p.screenshot({ path: '/tmp/home-escuro-ou-claro.png' });
  assert.deepEqual(erros, []);
  console.log('ok 6: carrinhos por perto aparecem na tela inicial (2 motoristas)');
  await p.context().close();
}
// 7. sem o v6.sql no banco: sem carrinhos, mas nada quebra
{
  const { p, erros } = await pagina({});
  await p.goto(base + '/'); await p.waitForSelector('#proxinfo', { state: 'attached' }); await p.waitForTimeout(600);
  assert.equal(await texto(p, '#proxinfo'), ''); assert.equal(await p.locator('#proxinfo:visible').count(), 0);
  assert.deepEqual(erros, []); console.log('ok 7: sem motoristas por perto a tela segue normal');
  await p.context().close();
}
await b.close(); srv.close(); rmSync(tmp, { recursive: true, force: true });
console.log('CORRIDA OK');
