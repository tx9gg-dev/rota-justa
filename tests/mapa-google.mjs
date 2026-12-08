// Testa a ligação com o mapa do Google (com Leaflet falso e respostas do Google simuladas):
// NODE_PATH=$(npm root -g) node tests/mapa-google.mjs
// IMPORTANTE: não fala com o Google de verdade. Só prova que o app pede, usa e desliga o mapa do jeito certo.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { cpSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const aqui = dirname(fileURLToPath(import.meta.url));
const CHAVE = 'AIzaSyTESTE_chave_falsa_1234567890';
function servidor(chave) {
  const tmp = join(aqui, '..', '.tmp-mapa-' + (chave ? 'g' : 'o'));
  rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
  cpSync(join(aqui, '..', 'site'), tmp, { recursive: true });
  const cfg = join(tmp, 'shared', 'config.js');
  writeFileSync(cfg, readFileSync(cfg, 'utf8').replace("GOOGLE_MAPS_KEY = ''", `GOOGLE_MAPS_KEY = '${chave}'`));
  cpSync(join(aqui, 'leaflet-falso.js'), join(tmp, 'leaflet-falso.js'));
  writeFileSync(join(tmp, 'mapa.html'), `<!doctype html><html><head><meta charset=utf-8><link rel=stylesheet href=/shared/style.css></head><body><div class=shell><div id=map style="width:400px;height:600px"></div></div>
<script src=/leaflet-falso.js></script><script type=module>import { criarMapa, provedorAtual } from '/shared/map.js'; import { definirAparencia } from '/shared/tema.js'; window.mp = criarMapa(document.getElementById('map')); window.provedorAtual = provedorAtual; window.definirAparencia = definirAparencia; window.pronto = true;</script></body></html>`);
  const tipos = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
  const srv = createServer((req, res) => { let p = req.url.split('?')[0]; try { res.writeHead(200, { 'content-type': tipos[extname(p)] || 'text/plain' }); res.end(readFileSync(join(tmp, p))); } catch { res.writeHead(404); res.end('x'); } }).listen(0);
  return { srv, tmp, base: `http://localhost:${srv.address().port}` };
}
const G = servidor(CHAVE), O = servidor('');
const b = await chromium.launch();
async function pagina(base, google = {}) {
  const ctx = await b.newContext({ viewport: { width: 420, height: 800 } });
  const p = await ctx.newPage();
  const pedidos = [], erros = [];
  p.on('pageerror', (e) => erros.push(e.message));
  await p.route('**/cdn.jsdelivr.net/**', (r) => r.abort());
  await p.route('**/unpkg.com/**', (r) => r.abort());
  await p.route('**/tile.googleapis.com/**', async (r) => {
    const u = r.request().url(); pedidos.push({ url: u, corpo: r.request().postData() });
    if (u.includes('/v1/createSession')) {
      if (google.recusar) return r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: { message: 'API key not valid' } }) });
      return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ session: 'SESSAO' + pedidos.filter((x) => x.url.includes('createSession')).length, expiry: '9999999999' }) });
    }
    if (u.includes('/tile/v1/viewport')) return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ copyright: 'Map data ©2026 Google' }) });
    return r.fulfill({ status: 200, body: '' });
  });
  await p.goto(base + '/mapa.html'); await p.waitForFunction(() => window.pronto);
  return { p, pedidos, erros };
}

// 1. com chave: pede a sessão, usa os tiles do Google, mostra "Google Maps" + direitos, não carrega o OpenStreetMap
{
  const { p, pedidos, erros } = await pagina(G.base);
  await p.waitForFunction(() => window.provedorAtual() === 'google');
  const ses = pedidos.find((x) => x.url.includes('createSession'));
  assert.ok(ses.url.includes('key=' + CHAVE)); const corpo = JSON.parse(ses.corpo);
  assert.equal(corpo.mapType, 'roadmap'); assert.equal(corpo.language, 'pt-BR'); assert.equal(corpo.region, 'BR'); assert.equal(corpo.styles, undefined, 'claro = sem estilo escuro');
  const tiles = await p.evaluate(() => window.__L.tiles().map((t) => t.url));
  assert.equal(tiles.length, 1, 'só uma camada de tiles: ' + tiles); assert.match(tiles[0], /^https:\/\/tile\.googleapis\.com\/v1\/2dtiles\/\{z\}\/\{x\}\/\{y\}\?session=SESSAO1&key=/);
  assert.ok(!tiles.some((u) => /openstreetmap/.test(u)), 'não mistura com OpenStreetMap');
  await p.waitForFunction(() => /Map data ©2026 Google/.test(document.querySelector('.gattr')?.textContent || ''), null, { timeout: 4000 });
  assert.match(await p.textContent('.gattr'), /^Google Maps · /);
  assert.deepEqual(erros, []);
  console.log('ok 1: com chave usa os tiles do Google e mostra a atribuição obrigatória');

  // 2. modo escuro: nova sessão com estilo escuro; a camada antiga sai
  await p.evaluate(() => window.definirAparencia('escuro'));
  await p.waitForFunction(() => window.__L.tiles().some((t) => /SESSAO2/.test(t.url)));
  const c2 = JSON.parse(pedidos.filter((x) => x.url.includes('createSession')).at(-1).corpo);
  assert.ok(Array.isArray(c2.styles) && c2.styles.length > 5, 'estilo escuro enviado');
  await p.waitForFunction(() => window.__L.tiles().length === 1, null, { timeout: 3000 });
  assert.equal(await p.evaluate(() => document.documentElement.dataset.tema), 'escuro');
  await p.evaluate(() => window.definirAparencia('claro'));
  await p.waitForFunction(() => window.__L.tiles().length === 1 && /SESSAO3/.test(window.__L.tiles()[0].url));
  console.log('ok 2: modo escuro pede o estilo escuro do Google e volta ao claro');

  // 3. cota/chave estourou no meio do uso: depois de 6 erros de tile volta para o mapa padrão
  await p.evaluate(() => { const t = window.__L.tiles()[0]; for (let i = 0; i < 6; i++) t.emit('tileerror'); });
  await p.waitForFunction(() => window.provedorAtual() === 'osm');
  const tiles3 = await p.evaluate(() => window.__L.tiles().map((t) => t.url));
  assert.ok(tiles3.length === 1 && /openstreetmap/.test(tiles3[0]), 'voltou ao OpenStreetMap: ' + tiles3);
  assert.equal(await p.locator('.gattr').count(), 0, 'some a atribuição do Google');
  console.log('ok 3: com erros de tile (cota/chave) o app volta sozinho para o mapa padrão');
  await p.context().close();
}

// 4. chave recusada (403): nunca fica sem mapa; volta ao padrão e guarda o motivo
{
  const { p, erros } = await pagina(G.base, { recusar: true });
  await p.waitForFunction(() => document.documentElement.dataset.mapa === 'osm' && document.documentElement.dataset.mapaMotivo);
  assert.match(await p.evaluate(() => document.documentElement.dataset.mapaMotivo), /recusou a chave/);
  assert.ok((await p.evaluate(() => window.__L.tiles().map((t) => t.url))).some((u) => /openstreetmap/.test(u)));
  assert.deepEqual(erros, []);
  console.log('ok 4: chave recusada (403) cai no mapa padrão com o motivo');
  await p.context().close();
}

// 5. sem chave: não fala com o Google de jeito nenhum
{
  const { p, pedidos } = await pagina(O.base);
  await p.waitForTimeout(500);
  assert.equal(pedidos.length, 0, 'sem chave não pode chamar o Google'); assert.equal(await p.evaluate(() => window.provedorAtual()), 'osm');
  console.log('ok 5: sem chave o app não chama o Google');
  await p.context().close();
}
await b.close(); G.srv.close(); O.srv.close(); rmSync(G.tmp, { recursive: true, force: true }); rmSync(O.tmp, { recursive: true, force: true });
console.log('MAPA GOOGLE OK (simulado)');
