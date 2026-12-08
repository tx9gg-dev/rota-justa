// Confere a nova entrada (dois campos, busca ao digitar, número da casa) e salva capturas em /tmp. node tests/home-visual.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { cpSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const aqui = dirname(fileURLToPath(import.meta.url));
const tmp = join(aqui, '..', '.tmp-home');
rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
cpSync(join(aqui, '..', 'site'), tmp, { recursive: true });
const cfg = join(tmp, 'shared', 'config.js');
writeFileSync(cfg, readFileSync(cfg, 'utf8').replace('https://SEU-PROJETO.supabase.co', 'https://teste.supabase.co'));
const mock = readFileSync(join(aqui, 'mock-supabase.js'), 'utf8');
const tipos = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };
const srv = createServer((req, res) => { let p = req.url.split('?')[0]; if (p.endsWith('/')) p += 'index.html'; try { res.writeHead(200, { 'content-type': tipos[extname(p)] || 'text/plain' }); res.end(readFileSync(join(tmp, p))); } catch { res.writeHead(404); res.end('x'); } }).listen(0);
const base = `http://localhost:${srv.address().port}`;
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 400, height: 800 }, deviceScaleFactor: 2 })).newPage();
const erros = []; p.on('pageerror', (e) => erros.push(e.message));
await p.route('**/@supabase/supabase-js**', (r) => r.fulfill({ contentType: 'text/javascript', body: mock }));
await p.route('**/cdnjs.cloudflare.com/**', (r) => r.abort());
await p.route('**/router.project-osrm.org/**', (r) => r.abort());
await p.route('**/photon.komoot.io/**', (r) => r.fulfill({ contentType: 'application/json', body: '{"features":[]}' }));
const buscas = [];
await p.route('https://nominatim.openstreetmap.org/search**', (r) => {
  const u = r.request().url(); buscas.push(u);
  const casa = { lat: '-23.6020', lon: '-51.6460', class: 'place', type: 'house', display_name: 'x', address: { road: 'Rua das Flores', house_number: '120', neighbourhood: 'Centro', city: 'Jandaia do Sul' } };
  const rua = { lat: '-23.6010', lon: '-51.6450', class: 'highway', type: 'residential', display_name: 'x', address: { road: 'Rua das Flores', neighbourhood: 'Centro', city: 'Jandaia do Sul' } };
  r.fulfill({ contentType: 'application/json', body: JSON.stringify(u.includes('street=') ? [casa] : [rua]) });
});
await p.goto(base + '/');
await p.waitForSelector('#qDest');
await p.screenshot({ path: '/tmp/home-1-inicio.png' });
// digitar com número: busca sozinha, sem apertar nada
await p.click('#qDest');
await p.type('#qDest', 'Rua das Flores 120', { delay: 15 });
await p.waitForSelector('[data-act=pick-dest]');
assert.ok(buscas.some((u) => u.includes('street=120%20Rua%20das%20Flores')), 'busca estruturada com o número da casa');
const linhas = await p.$$eval('[data-act=pick-dest]', (e) => e.map((x) => x.textContent.replace(/\s+/g, ' ')));
assert.match(linhas[0], /Rua das Flores, 120/); assert.doesNotMatch(linhas[0], /aproximada/);
assert.equal(await p.inputValue('#qDest'), 'Rua das Flores 120', 'o texto digitado não some enquanto a lista aparece');
await p.screenshot({ path: '/tmp/home-2-busca.png' });
// limpar
await p.click('[data-act=limpar-campo]');
assert.equal(await p.inputValue('#qDest'), ''); assert.equal(await p.locator('[data-act=pick-dest]').count(), 0);
// trocar o embarque: "trocar" abre a busca de embarque; ao escolher, volta para "Para onde"
assert.equal(await p.locator('#qOrigem').count(), 0, 'uma só caixa de busca na tela inicial');
await p.click('[data-act=editar-origem]');
await p.waitForSelector('#qOrigem');
await p.screenshot({ path: '/tmp/home-3-embarque.png' });
await p.fill('#qOrigem', 'Rua das Flores 120');
await p.waitForSelector('[data-act=pick-origem]');
await p.click('[data-act=pick-origem]');
await p.waitForSelector('#qDest');
assert.match(await p.textContent('#origemNome'), /Rua das Flores, 120/);
// escolher destino -> tela do preço com os dois endereços
await p.fill('#qDest', 'Rua das Flores 120'); await p.waitForSelector('[data-act=pick-dest]');
await p.click('[data-act=pick-dest]'); await p.waitForSelector('#bChamar');
await p.screenshot({ path: '/tmp/home-4-preco.png' });
await p.click('[data-act=voltar-destino]'); await p.waitForSelector('#qDest');
assert.equal(await p.inputValue('#qDest'), 'Rua das Flores 120', 'voltar mantém o que foi digitado');
assert.deepEqual(erros, []);
console.log('OK: entrada com dois campos, busca ao digitar e número da casa');
await b.close(); srv.close(); rmSync(tmp, { recursive: true, force: true });
