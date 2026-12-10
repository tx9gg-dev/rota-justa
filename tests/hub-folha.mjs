import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { cpSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const aqui = dirname(fileURLToPath(import.meta.url));
const tmp = join(aqui, '..', '.tmp-smoke');
rmSync(tmp, { recursive: true, force: true });
mkdirSync(tmp, { recursive: true });
cpSync(join(aqui, '..', 'site'), tmp, { recursive: true });
const cfg = join(tmp, 'shared', 'config.js');
writeFileSync(cfg, readFileSync(cfg, 'utf8').replace('https://SEU-PROJETO.supabase.co', 'https://teste.supabase.co'));
const mock = readFileSync(join(aqui, 'mock-supabase.js'), 'utf8');

const cabecalhos = {};
readFileSync(join(aqui, '..', 'site', '_headers'), 'utf8').split('\n\n')[0].split('\n').slice(1).forEach((l) => { const i = l.indexOf(':'); if (i > 0) cabecalhos[l.slice(0, i).trim()] = l.slice(i + 1).trim(); });
delete cabecalhos['Strict-Transport-Security']; delete cabecalhos['Cross-Origin-Resource-Policy'];
cabecalhos['Content-Security-Policy'] = cabecalhos['Content-Security-Policy'].replace('; upgrade-insecure-requests', '');
const tipos = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const srv = createServer((req, res) => {
  let p = req.url.split('?')[0];
  if (p.endsWith('/')) p += 'index.html';
  try { res.writeHead(200, { ...cabecalhos, 'content-type': tipos[extname(p)] || 'text/plain' }); res.end(readFileSync(join(tmp, p))); }
  catch { res.writeHead(404); res.end('x'); }
}).listen(0);
const base = `http://localhost:${srv.address().port}`;

const b = await chromium.launch();
async function pagina(flags = {}) {
  const ctx = await b.newContext({ viewport: { width: 400, height: 800 }, deviceScaleFactor: 2 });
  await ctx.grantPermissions(['geolocation']); await ctx.setGeolocation({ latitude: -23.6, longitude: -51.65 });
  const p = await ctx.newPage();
  const erros = [];
  p.on('pageerror', (e) => erros.push(e.message));
  await p.addInitScript((f) => Object.entries(f).forEach(([k, v]) => { if (localStorage.getItem(k) === null) localStorage.setItem(k, v); }), { 'rj-intro': '1', ...flags });
  await p.route('**/@supabase/supabase-js**', (r) => r.fulfill({ contentType: 'text/javascript', body: mock }));
  await p.route('**/cdnjs.cloudflare.com/**', (r) => r.abort());
  await p.route('**/router.project-osrm.org/**', (r) => r.abort());
  await p.route('**/photon.komoot.io/**', (r) => r.abort());
  await p.route('https://nominatim.openstreetmap.org/**', (r) => r.fulfill({ contentType: 'application/json', body: '[]' }));
  return { p, erros };
}
const texto = async (p, sel) => (await p.textContent(sel)).replace(/\s+/g, ' ');
const ty = async (p) => p.evaluate(() => new DOMMatrixReadOnly(getComputedStyle(document.querySelector('#sheet')).transform).m42);

// A. tela de início (hub): pedir corrida no topo, últimas corridas, abas Corridas e Conta
{
  const { p, erros } = await pagina({ mockHist: 'sim' });
  await p.goto(base + '/');
  await p.waitForSelector('.hub-pedir');
  await p.waitForSelector('.viagem');
  assert.equal(await p.locator('.viagem').count(), 3, 'últimas corridas no início');
  assert.match(await texto(p, '#sheet'), /Mercado Central/);
  await p.screenshot({ path: '/tmp/hub-1-inicio.png' });
  // pedir de novo leva direto ao preço
  await p.click('[data-act=pedir-de-novo][data-i="0"]');
  await p.waitForSelector('[data-act=gps]');                   // embarque não é preenchido sozinho
  await p.click('[data-act=gps]');
  await p.waitForSelector('#bChamar');
  assert.match(await texto(p, '#sheet'), /Mercado Central/);
  await p.click('[data-act=voltar-destino]');
  await p.waitForSelector('[data-act=trocar-origem]');
  await p.click('[data-act=inicio]');            // "‹ Início" na tela de pedido
  await p.waitForSelector('.hub-pedir');
  await p.click('[data-act=hub-aba][data-v=corridas]');
  await p.waitForSelector('text=Suas corridas');
  await p.screenshot({ path: '/tmp/hub-2-corridas.png' });
  await p.click('[data-act=recibo][data-i="1"]');
  assert.match(await texto(p, '#sheet'), /Farmácia Popular/);
  await p.click('[data-act=recibo-voltar]');
  await p.waitForSelector('text=Suas corridas');   // volta para a aba Corridas
  await p.click('[data-act=hub-aba][data-v=conta]');
  await p.waitForSelector('.hub-conta');
  await p.screenshot({ path: '/tmp/hub-3-conta.png' });
  // desligar a tela nova volta para a tela antiga (teste reversível)
  await p.click('[data-act=p-hub]');
  await p.waitForSelector('[data-act=trocar-origem]');
  assert.equal(await p.locator('.hub-tabs').count(), 0);
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('rj-pref')).hub), false);
  assert.equal(await p.locator('[data-act=inicio]').count(), 0, 'sem botão Início quando o teste está desligado');
  assert.deepEqual(erros, []);
  console.log('ok A: tela de início (hub), pedir de novo, corridas, conta e desligar o teste');
}

// B. painel arrastável: segurar a barrinha e puxar para baixo esconde (mais mapa); puxar para cima abre
{
  const { p, erros } = await pagina({ mockHist: 'sim', 'rj-pref': JSON.stringify({ hub: false }) });
  await p.goto(base + '/');
  await p.waitForSelector('[data-act=trocar-origem]');
  assert.equal(await ty(p), 0);
  const r = await p.locator('#sheet').boundingBox();
  const x = r.x + r.width / 2, y = r.y + 10;      // a barrinha
  await p.screenshot({ path: '/tmp/folha-1-aberta.png' });
  await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x, y + 60, { steps: 5 }); await p.mouse.move(x, y + 220, { steps: 8 });
  assert.ok(await ty(p) > 100, 'acompanha o dedo');
  await p.mouse.up(); await p.waitForTimeout(450);
  assert.ok(await p.evaluate(() => document.querySelector('#sheet').classList.contains('min')), 'ficou recolhida');
  const baixo = await ty(p);
  assert.ok(baixo > 150, 'desceu: ' + baixo);
  // ainda dá para ver o campo de embarque
  const emb = await p.locator('.emb').boundingBox();
  assert.ok(emb.y + emb.height <= 800, 'embarque continua visível');
  await p.screenshot({ path: '/tmp/folha-2-recolhida.png' });
  // arrastar para cima abre
  const r2 = await p.locator('#sheet').boundingBox();
  await p.mouse.move(x, r2.y + 10); await p.mouse.down(); await p.mouse.move(x, r2.y - 120, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(450);
  assert.equal(Math.round(await ty(p)), 0, 'abriu de volta');
  // toque na barrinha alterna; escrever num campo abre
  await p.mouse.click(x, y); await p.waitForTimeout(450);
  assert.ok(await ty(p) > 150, 'toque recolhe');
  await p.evaluate(() => document.querySelector('#qDest').focus()); await p.waitForTimeout(450);
  assert.equal(Math.round(await ty(p)), 0, 'ao escrever o painel abre');
  // trocar de tela abre o painel
  await p.mouse.click(x, y); await p.waitForTimeout(400);
  await p.click('[data-act=trocar-origem]', { force: true }).catch(() => {});
  assert.deepEqual(erros, []);
  console.log('ok B: painel arrastável (recolhe, abre, toque e foco)');
}

// C. tema escuro: o nome "Rota Justa" tem que ter contraste com o fundo da etiqueta
{
  const { p, erros } = await pagina({ 'rj-mapa': 'escuro', 'rj-pref': JSON.stringify({ hub: false }) });
  await p.goto(base + '/');
  await p.waitForSelector('.brandchip');
  const cores = await p.evaluate(() => {
    const e = document.querySelector('.brandchip'), cs = getComputedStyle(e);
    const rgb = (t) => (t.match(/[\d.]+/g) || []).slice(0, 4).map(Number);
    return { fundo: rgb(cs.backgroundColor), texto: rgb(cs.color), modo: document.documentElement.getAttribute('data-modo') };
  });
  assert.equal(cores.modo, 'escuro');
  const lum = ([r, g, b]) => { const c = [r, g, b].map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const razao = (Math.max(lum(cores.fundo), lum(cores.texto)) + 0.05) / (Math.min(lum(cores.fundo), lum(cores.texto)) + 0.05);
  assert.ok(razao > 7, 'contraste do nome no tema escuro: ' + razao.toFixed(2) + ' ' + JSON.stringify(cores));
  await p.screenshot({ path: '/tmp/escuro-1.png', clip: { x: 0, y: 0, width: 400, height: 120 } });
  assert.deepEqual(erros, []);
  console.log('ok C: nome Rota Justa legível no tema escuro');
}
// D. introdução de 3 telas: só na primeira vez
{
  const { p, erros } = await pagina({ 'rj-intro': '0' });
  await p.goto(base + '/');
  await p.waitForSelector('#intro');
  assert.match(await texto(p, '#intro'), /Preço fechado/);
  await p.screenshot({ path: '/tmp/intro-1.png' });
  await p.click('.intro-prox'); assert.match(await texto(p, '#intro'), /Acompanhe o carro/);
  await p.click('.intro-prox'); assert.match(await texto(p, '#intro'), /Pague direto ao motorista/);
  assert.match(await texto(p, '.intro-prox'), /Começar/);
  await p.click('.intro-prox'); await p.waitForTimeout(400);
  assert.equal(await p.locator('#intro').count(), 0);
  assert.equal(await p.evaluate(() => localStorage.getItem('rj-intro')), '1');
  await p.reload(); await p.waitForSelector('.hub-pedir');
  assert.equal(await p.locator('#intro').count(), 0, 'não aparece de novo');
  assert.deepEqual(erros, []);
  console.log('ok D: introdução de 3 telas, só na primeira vez');
}

// E. motorista: pedido em cartão grande e corrida em andamento
{
  const { p, erros } = await pagina({ mockRole: 'motorista', mockMot: 'aprovado', mockOnline: 'sim', mockPedidos: 'sim' });
  await p.goto(base + '/motorista/');
  await p.waitForSelector('.req2');
  assert.ok(await p.locator('.req2 .big').count() && await p.locator('.btn.grande[data-act=aceitar]').count());
  const alt = await p.locator('.btn.grande[data-act=aceitar]').boundingBox();
  assert.ok(alt.height >= 56, 'botão grande para usar dirigindo: ' + alt.height);
  await p.screenshot({ path: '/tmp/motorista-pedido.png' });
  assert.deepEqual(erros, []);
  const q = await pagina({ mockRole: 'motorista', mockMot: 'aprovado', mockOnline: 'sim', mockCorrida: 'chegou' });
  await q.p.goto(base + '/motorista/');
  await q.p.waitForSelector('.btn.grande[data-act=iniciar]');
  await q.p.screenshot({ path: '/tmp/motorista-corrida.png' });
  assert.deepEqual(q.erros, []);
  console.log('ok E: motorista com cartão de pedido e botões grandes');
}

// F. texto grande e vibração em Ajustes
{
  const { p, erros } = await pagina({ 'rj-pref': JSON.stringify({ hub: false }) });
  await p.goto(base + '/');
  await p.waitForSelector('[data-act=trocar-origem]');
  const antes = await p.evaluate(() => parseFloat(getComputedStyle(document.querySelector('#sheet')).zoom || 1));
  await p.click('[data-act=ajustes]'); await p.waitForSelector('[data-act=p-fonte]');
  await p.click('[data-act=p-fonte]');
  assert.equal(await p.evaluate(() => document.documentElement.dataset.fonte), 'grande');
  const depois = await p.evaluate(() => parseFloat(getComputedStyle(document.querySelector('#sheet')).zoom || 1));
  assert.ok(depois > antes, 'texto maior: ' + antes + ' -> ' + depois);
  await p.click('[data-act=p-vibrar]');
  assert.equal(await p.evaluate(() => localStorage.getItem('rj-vibrar')), '0');
  await p.reload(); assert.equal(await p.evaluate(() => document.documentElement.dataset.fonte), 'grande', 'lembra a escolha');
  assert.deepEqual(erros, []);
  console.log('ok F: texto grande e vibração');
}

// G. casa por número: base do IBGE devolve posição aproximada, o app avisa e abre o ajuste no mapa
{
  const { p, erros } = await pagina({ mockBase: 'sim' });
  await p.goto(base + '/');
  await p.waitForSelector('.hub-pedir'); await p.click('.hub-pedir');
  await p.waitForSelector('#qDest');
  await p.fill('#qDest', 'Rua das Flores, 123'); await p.press('#qDest', 'Enter');
  await p.waitForSelector('[data-act=pick-dest]');
  const linha = await texto(p, '[data-act=pick-dest]');
  assert.match(linha, /Rua das Flores, 123/); assert.match(linha, /posição aproximada/);
  const rpc = await p.evaluate(() => window.__rpc.find((x) => x.nome === 'buscar_endereco').args);
  assert.deepEqual([rpc.p_rua, rpc.p_numero], ['das flores', 123]);
  await p.click('[data-act=pick-dest]');
  await p.waitForSelector('[data-act=gps]'); await p.click('[data-act=gps]');   // embarque vazio: escolhe minha localização
  await p.waitForSelector('[data-act=ajustar-ponto]');
  assert.match(await texto(p, '#sheet'), /aproximada/);
  assert.match(await texto(p, '[data-act=ajustar-ponto]'), /Conferir e ajustar/);
  await p.click('[data-act=ajustar-ponto]');
  await p.waitForSelector('text=Toque na casa certa');
  assert.match(await texto(p, '#sheet'), /Rua das Flores, 123/);
  await p.screenshot({ path: '/tmp/ajuste-ponto.png' });
  await p.click('[data-act=cidade-voltar]');
  await p.waitForSelector('#bChamar');   // cancelar volta para o preço, sem perder o destino
  assert.deepEqual(erros, []);
  console.log('ok G: número da casa (base IBGE), aviso e ajuste de ponto');
}

// H. excluir a própria conta (exigência da Google Play)
{
  const { p, erros } = await pagina();
  await p.goto(base + '/');
  await p.waitForSelector('.hub-tabs'); await p.click('[data-act=hub-aba][data-v=conta]');
  await p.click('.mrow[data-act=perfil]'); await p.waitForSelector('[data-act=excluir-abrir]');
  await p.click('[data-act=excluir-abrir]'); await p.waitForSelector('#exTxt');
  assert.match(await texto(p, '#sheet'), /não pode ser desfeita/);
  await p.click('[data-act=excluir-ok]');                       // sem digitar: não chama o banco
  assert.equal(await p.evaluate(() => (window.__rpc || []).filter((x) => x.nome === 'excluir_minha_conta').length), 0);
  await p.fill('#exTxt', 'excluir'); await p.click('[data-act=excluir-ok]');
  await p.waitForFunction(() => (window.__rpc || []).some((x) => x.nome === 'excluir_minha_conta'));
  assert.deepEqual(erros, []);
  console.log('ok H: excluir conta pede confirmação e chama o banco');
}
// I: embarque começa vazio; Casa vira embarque; destino escolhido antes continua depois do embarque
{
  const { p, erros } = await pagina({ mockFavs: 'sim' });
  await p.goto(base + '/');
  await p.waitForSelector('.hub-pedir'); await p.click('[data-act=pedir]');
  await p.waitForSelector('[data-act=trocar-origem]');
  assert.match(await texto(p, '#sheet'), /De onde você sai\?/);
  assert.doesNotMatch(await texto(p, '#sheet'), /Minha localização/);
  await p.waitForTimeout(500);                                   // nada de GPS automático
  assert.match(await texto(p, '#sheet'), /De onde você sai\?/);
  await p.click('[data-act=trocar-origem]');
  await p.waitForSelector('[data-act=fav-origem]');
  assert.match(await texto(p, '#sheet'), /Casa/);
  await p.click('[data-act=fav-origem]');
  await p.waitForSelector('[data-act=trocar-origem]');
  assert.match(await texto(p, '#sheet'), /Rua das Flores, 10/);
  await p.click('[data-act=fav-ir][data-i="0"]');                // Casa como destino: preço direto, com embarque já escolhido
  await p.waitForSelector('#bChamar');
  assert.deepEqual(erros, []);
  console.log('ok I: embarque começa vazio e você escolhe (favorito, endereço, mapa ou minha localização)');
}
await b.close(); srv.close();
