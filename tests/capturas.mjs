// Capturas de tela das telas novas (login, motorista) em claro e escuro: node tests/capturas.mjs  -> /tmp/cap-*.png
// NODE_PATH=$(npm root -g) node tests/corrida.mjs   (Supabase, Leaflet e rotas FALSOS: não fala com serviços reais)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { cpSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const aqui = dirname(fileURLToPath(import.meta.url));
const tmp = join(aqui, '..', '.tmp-cap');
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


async function foto(nome, caminho, flags, esperar, extra) {
  for (const tema of ['claro', 'escuro']) {
    const { p, erros } = await pagina({ ...flags, 'rj-aparencia': tema });
    await p.goto(base + caminho); await p.waitForSelector(esperar, { timeout: 8000 });
    if (extra) await extra(p);
    await p.waitForTimeout(400);
    await p.screenshot({ path: `/tmp/cap-${nome}-${tema}.png` });
    if (erros.length) console.log('ERROS', nome, erros);
    await p.context().close();
  }
}
await foto('login', '/', { mockSessao: 'nao' }, '.auth-hero');
await foto('mot-offline', '/motorista/', { mockRole: 'motorista', mockMot: 'aprovado' }, '.online-btn');
await foto('mot-pedido', '/motorista/', { mockRole: 'motorista', mockMot: 'aprovado', mockOnline: 'sim', mockPedidos: 'sim' }, '.oferta');
await foto('mot-corrida', '/motorista/', { mockRole: 'motorista', mockMot: 'aprovado', mockOnline: 'sim', mockCorrida: 'aceita' }, '.passos');
await b.close(); srv.close(); rmSync(tmp, { recursive: true, force: true });
console.log('capturas ok');
