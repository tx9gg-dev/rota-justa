// Teste de fumaça com Supabase FALSO: node tests/smoke.mjs  (precisa de Playwright + Chromium)
// Confere telas, validações e o fluxo cidade -> rua -> preço -> chamar. Não testa o banco de verdade.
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

const tipos = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const srv = createServer((req, res) => {
  let p = req.url.split('?')[0];
  if (p.endsWith('/')) p += 'index.html';
  try { res.writeHead(200, { 'content-type': tipos[extname(p)] || 'text/plain' }); res.end(readFileSync(join(tmp, p))); }
  catch { res.writeHead(404); res.end('x'); }
}).listen(0);
const base = `http://localhost:${srv.address().port}`;

const b = await chromium.launch();
async function pagina(flags = {}) {
  const ctx = await b.newContext({ viewport: { width: 420, height: 800 } });
  const p = await ctx.newPage();
  const erros = [];
  p.on('pageerror', (e) => erros.push(e.message));
  await p.addInitScript((f) => Object.entries(f).forEach(([k, v]) => localStorage.setItem(k, v)), flags);
  await p.route('**/@supabase/supabase-js**', (r) => r.fulfill({ contentType: 'text/javascript', body: mock }));
  await p.route('**/cdnjs.cloudflare.com/**', (r) => r.abort());
  await p.route('**/router.project-osrm.org/**', (r) => r.abort());
  await p.route('https://nominatim.openstreetmap.org/search**', (r) => r.fulfill({
    contentType: 'application/json',
    body: JSON.stringify([
      { lat: '-23.4300', lon: '-51.9500', display_name: 'Rua Perto, Zona 7, Maringá', address: { road: 'Rua Perto', house_number: '10', suburb: 'Zona 7', city: 'Maringá' } },
      { lat: '-23.5000', lon: '-51.9500', display_name: 'Rua Longe, Distrito, Maringá', address: { road: 'Rua Longe', suburb: 'Distrito', city: 'Maringá' } },
    ]),
  }));
  return { p, erros };
}
const texto = async (p, sel) => (await p.textContent(sel)).replace(/\s+/g, ' ');

// 1. passageiro sem sessão: tela de login e validação do cadastro
{
  const { p, erros } = await pagina({ mockSessao: 'nao' });
  await p.goto(base + '/passageiro/');
  await p.waitForSelector('#fLogin');
  await p.click('[data-v=cadastro]');
  await p.fill('#nome', 'Tiago Silva'); await p.fill('#cpf', '11111111111');
  await p.fill('#tel', '43999998888'); await p.fill('#email', 'a@b.co'); await p.fill('#senha', '12345678');
  await p.check('#aceite'); await p.click('#bEnviar');
  assert.match(await texto(p, '#erro'), /CPF inválido/);
  await p.fill('#cpf', '52998224725');
  assert.equal(await p.inputValue('#cpf'), '529.982.247-25');
  await p.click('#bEnviar');
  await p.waitForSelector('text=Quase lá');
  assert.deepEqual(erros, []);
  console.log('ok 1: login/cadastro e validação de CPF');
}

// 2. passageiro logado: cidade -> rua -> preço por distância -> chamar
{
  const { p, erros } = await pagina();
  await p.goto(base + '/passageiro/');
  await p.waitForSelector('[data-act=cidade]');
  await p.click('[data-act=cidade][data-c="Maringá"]');
  assert.match(await texto(p, '#sheet'), /Tarifa de Maringá: R\$ ?95/);
  await p.fill('#qRua', 'rua'); await p.press('#qRua', 'Enter');
  await p.waitForSelector('[data-act=pick-rua]');
  const linhas = await p.$$eval('[data-act=pick-rua]', (e) => e.map((x) => x.textContent.replace(/\s+/g, ' ')));
  assert.match(linhas[0], /R\$ ?95/);
  const longe = Number(linhas[1].match(/R\$ ?(\d+)/)[1]);
  assert.ok(longe > 95, 'rua longe deve custar mais que ' + 95 + ', veio ' + longe);
  await p.click('[data-act=pick-rua][data-i="1"]');
  const conf = await texto(p, '#sheet');
  assert.match(conf, /km além do raio/);
  await p.click('#bChamar');
  await p.waitForSelector('text=Chamando motoristas');
  const rpc = await p.evaluate(() => window.__rpc.find((r) => r.nome === 'criar_corrida').args);
  assert.equal(rpc.p_cidade_destino, 'Maringá');
  assert.equal(rpc.p_pagamento, 'pix');
  assert.deepEqual(erros, []);
  console.log('ok 2: cidade -> rua -> preço por distância -> chamar (rua longe R$', longe + ')');
}

// 3. motorista sem cadastro completo: onboarding com validações
{
  const { p, erros } = await pagina({ mockRole: 'motorista', mockMot: 'nenhum' });
  await p.goto(base + '/motorista/');
  await p.waitForSelector('#fOnb');
  await p.click('#bEnviar');
  assert.match(await texto(p, '#erro'), /modelo e a cor/);
  await p.fill('#vModelo', 'Onix'); await p.fill('#vCor', 'Prata'); await p.fill('#vAno', '2020'); await p.fill('#vPlaca', 'abc-1d23');
  await p.fill('#cnhNum', '12345678900'); await p.fill('#cnhVal', '2030-01-01'); await p.fill('#segVal', '2030-01-01');
  await p.click('#bEnviar');
  assert.match(await texto(p, '#erro'), /EAR/);
  await p.check('#ear'); await p.click('#bEnviar');
  assert.match(await texto(p, '#erro'), /Envie o documento/);
  assert.deepEqual(erros, []);
  console.log('ok 3: onboarding do motorista valida veículo, EAR e documentos');
}

// 4. motorista pendente e aprovado
{
  const { p, erros } = await pagina({ mockRole: 'motorista', mockMot: 'pendente' });
  await p.goto(base + '/motorista/');
  await p.waitForSelector('text=Cadastro em análise');
  const a = await pagina({ mockRole: 'motorista', mockMot: 'aprovado' });
  await a.p.goto(base + '/motorista/');
  await a.p.waitForSelector('text=Você está offline');
  assert.deepEqual([...erros, ...a.erros], []);
  console.log('ok 4: motorista pendente vê análise; aprovado vê o painel');
}

// 5. conta trocada: motorista tentando entrar no app do passageiro
{
  const { p } = await pagina({ mockRole: 'motorista', mockMot: 'aprovado' });
  await p.goto(base + '/passageiro/');
  await p.waitForSelector('#fLogin');
  console.log('ok 5: conta de motorista não entra no app do passageiro');
}

// 6. som de chamada: toca com pedido esperando, para ao dispensar e respeita o modo silencioso
{
  const { p, erros } = await pagina({ mockRole: 'motorista', mockMot: 'aprovado', mockOnline: 'sim', mockPedidos: 'sim' });
  await p.addInitScript(() => {
    window.__osc = 0;
    window.AudioContext = class {
      constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; }
      resume() {}
      createGain() { return { gain: { setValueAtTime() {}, linearRampToValueAtTime() {} }, connect() {} }; }
      createOscillator() { return { frequency: {}, connect() {}, start() { window.__osc++; }, stop() {} }; }
    };
  });
  await p.goto(base + '/motorista/');
  await p.waitForSelector('[data-act=dispensar]');
  await p.click('body'); // um toque libera o áudio
  await p.waitForFunction(() => window.__osc >= 4, null, { timeout: 5000 });
  assert.match(await texto(p, '#sheet'), /Rua Longe/);
  await p.click('[data-act=dispensar]');
  const antes = await p.evaluate(() => window.__osc);
  await p.waitForTimeout(3500);
  assert.equal(await p.evaluate(() => window.__osc), antes, 'o toque deveria parar depois de dispensar');
  assert.deepEqual(erros, []);
  console.log('ok 6: toque de chamada começa com pedido e para ao dispensar');
}

{
  const { p } = await pagina({ mockRole: 'motorista', mockMot: 'aprovado', mockOnline: 'sim', mockPedidos: 'sim', rj_mudo: '1' });
  await p.addInitScript(() => {
    window.__osc = 0;
    window.AudioContext = class {
      constructor() { this.state = 'running'; this.currentTime = 0; this.destination = {}; }
      resume() {}
      createGain() { return { gain: { setValueAtTime() {}, linearRampToValueAtTime() {} }, connect() {} }; }
      createOscillator() { return { frequency: {}, connect() {}, start() { window.__osc++; }, stop() {} }; }
    };
  });
  await p.goto(base + '/motorista/');
  await p.waitForSelector('[data-act=dispensar]');
  await p.click('body');
  await p.waitForTimeout(1200);
  assert.equal(await p.evaluate(() => window.__osc), 0, 'em silêncio não pode tocar');
  console.log('ok 7: modo silencioso não toca');
}

await b.close();
srv.close();
rmSync(tmp, { recursive: true, force: true });
console.log('SMOKE OK');
