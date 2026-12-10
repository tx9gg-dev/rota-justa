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
  const ctx = await b.newContext({ viewport: { width: 420, height: 800 } });
  const p = await ctx.newPage();
  const erros = [];
  p.on('pageerror', (e) => erros.push(e.message));
  p.on('console', (m) => { if (/Content Security Policy|Refused to/i.test(m.text())) erros.push('CSP: ' + m.text()); });
  await p.addInitScript((f) => Object.entries(f).forEach(([k, v]) => localStorage.setItem(k, v)), { 'rj-intro': '1', ...flags });
  await p.route('**/@supabase/supabase-js**', (r) => r.fulfill({ contentType: 'text/javascript', body: mock }));
  await p.route('**/cdnjs.cloudflare.com/**', (r) => r.abort());
  await p.route('**/router.project-osrm.org/**', (r) => r.abort());
  await p.route('**/photon.komoot.io/**', (r) => r.abort());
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

// 1. passageiro sem sessão: login por CPF e cadastro sem e-mail
{
  const { p, erros } = await pagina({ mockSessao: 'nao' });
  await p.goto(base + '/');
  await p.waitForSelector('#fLogin');
  assert.equal(await p.locator('#fLogin input').first().evaluate((e) => e.previousElementSibling.textContent), 'CPF');
  await p.click('[data-v=cadastro]');
  assert.equal(await p.locator('#email').count(), 0, 'cadastro não pede e-mail');
  await p.fill('#nome', 'Tiago Silva'); await p.fill('#cpf', '11111111111');
  await p.fill('#tel', '43999998888'); await p.fill('#senha', 'Senha#Forte9');
  await p.check('#aceite'); await p.click('#bEnviar');
  assert.match(await texto(p, '#erro'), /CPF inválido/);
  await p.fill('#cpf', '52998224725'); await p.fill('#senha', '1234567'); await p.click('#bEnviar');
  assert.match(await texto(p, '#erro'), /8 caracteres/); await p.fill('#senha', 'Senha#Forte9');
  assert.equal(await p.inputValue('#cpf'), '529.982.247-25');
  await p.click('#bEnviar');
  await p.waitForFunction(() => (window.__rpc || []).some((r) => r.nome === 'cadastrar_conta'));
  const rpc = await p.evaluate(() => window.__rpc.find((r) => r.nome === 'cadastrar_conta').args);
  assert.equal(rpc.p_cpf, '52998224725'); assert.equal(rpc.p_role, 'passageiro'); assert.equal(rpc.p_senha, 'Senha#Forte9');
  assert.deepEqual(erros, []);
  console.log('ok 1: login por CPF, cadastro sem e-mail e validação de CPF');
}

// 2. passageiro logado: duas abas, busca com resultados numerados, preço por cidade, chamar
{
  const { p, erros } = await pagina();
  await p.context().grantPermissions(['geolocation']); await p.context().setGeolocation({ latitude: -23.6, longitude: -51.65 });
  await p.goto(base + '/');
  await p.waitForSelector('.hub-pedir');   // nova tela de início (hub)
  await p.click('[data-act=pedir]');
  await p.waitForSelector('[data-act=trocar-origem]');
  const home = await texto(p, '#sheet');
  assert.doesNotMatch(home, /Atalho fácil|escolha a cidade|Centro de/, 'tela inicial limpa, sem Centro automático');
  assert.match(home, /Embarque/); assert.match(home, /De onde você sai\?/); assert.doesNotMatch(home, /Minha localização/, 'embarque começa vazio');
  await p.click('[data-act=trocar-origem]');
  assert.ok(await p.locator('[data-act=gps]').count()); assert.ok(await p.locator('[data-act=marcar-origem]').count());
  assert.equal(await p.locator('[data-act=origem-padrao]').count(), 0, 'sem opção Centro');
  await p.click('[data-act=voltar-origem]');
  await p.fill('#qDest', 'rua'); await p.press('#qDest', 'Enter');
  await p.waitForSelector('[data-act=pick-dest]');
  assert.equal(await p.locator('.row .num').count(), 2, 'resultados numerados');
  const linhas = await p.$$eval('[data-act=pick-dest]', (e) => e.map((x) => x.textContent.replace(/\s+/g, ' ')));
  const iPerto = linhas.findIndex((l) => /Rua Perto/.test(l)), iLonge = linhas.findIndex((l) => /Rua Longe/.test(l));
  assert.match(linhas[iPerto], /R\$ ?95/);
  const longe = Number(linhas[iLonge].match(/R\$ ?(\d+)/)[1]);
  assert.ok(longe > 95, 'rua longe deve custar mais que ' + 95 + ', veio ' + longe);
  await p.click(`[data-act=pick-dest][data-i="${iLonge}"]`);
  await p.waitForSelector('[data-act=gps]');                   // sem embarque: pede para escolher, guardando o destino
  assert.match(await texto(p, '#sheet'), /Onde você embarca/);
  await p.click('[data-act=gps]'); await p.waitForSelector('#bChamar');
  const conf = await texto(p, '#sheet');
  assert.match(conf, /km além do raio/);
  assert.equal(await p.locator('a[href*="google.com/maps"]').count(), 0, 'sem links para o Google Maps na tela de confirmação');
  await p.click('#bChamar');
  await p.waitForSelector('text=Chamando motoristas');
  const rpc = await p.evaluate(() => window.__rpc.find((r) => r.nome === 'criar_corrida').args);
  assert.equal(rpc.p_cidade_destino, 'Maringá');
  assert.equal(rpc.p_pagamento, 'pix');
  assert.deepEqual(erros, []);
  console.log('ok 2: abas, busca numerada, preços por cidade, rota no Google Maps e chamar (rua longe R$', longe + ')');
}

// 2b. página pública: só passageiro, sem link do motorista, com logo/compartilhamento
{
  const html = readFileSync(join(tmp, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /href="[^"]*motorista/i, 'sem link para o motorista');
  assert.match(html, /og:image" content="https:\/\/[^"]+og-image\.png/);
  assert.match(html, /rel="apple-touch-icon"/); assert.match(html, /rel="manifest"/);
  for (const f of ['icons/og-image.png', 'icons/favicon-32.png', 'icons/apple-touch-icon.png', 'manifest.webmanifest', 'motorista/manifest.webmanifest']) readFileSync(join(tmp, f));
  console.log('ok 2b: raiz só passageiro, logo, ícones e imagem de compartilhamento');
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
  await p.goto(base + '/');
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
      createBiquadFilter() { return { frequency: {}, connect() {} }; }
      createOscillator() { return { frequency: {}, connect() {}, start() { window.__osc++; }, stop() {} }; }
    };
  });
  await p.goto(base + '/motorista/');
  await p.waitForSelector('[data-act=dispensar]');
  await p.click('body'); // um toque libera o áudio
  await p.waitForFunction(() => window.__osc >= 3, null, { timeout: 5000 });
  assert.match(await texto(p, '#sheet'), /Rua Longe/);
  await p.click('[data-act=dispensar]');
  await p.waitForTimeout(600);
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
      createBiquadFilter() { return { frequency: {}, connect() {} }; }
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

// 8. passageiro: motoristas online, Ajustes, lugar favorito, preferência de carros
{
  const { p, erros } = await pagina({ mockFrota: 'sim' });
  await p.goto(base + '/');
  await p.waitForSelector('#chipOn .chip-on');
  assert.match(await texto(p, '#chipOn'), /2 motoristas online/);
  await p.click('[data-act=hub-aba][data-v=conta]');
  await p.click('[data-act=ajustes]');
  await p.waitForSelector('#fRot');
  assert.match(await texto(p, '#sheet'), /Lugares favoritos/);
  await p.fill('#fRot', 'Casa');
  await p.click('[data-act=fav-embarque]');
  await p.waitForFunction(() => document.querySelector('#sheet').textContent.includes('Casa'));
  assert.match(await texto(p, '#sheet'), /Casa/);
  await p.click('[data-act=p-carros]');
  assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('rj-pref')).carros), false);
  await p.click('[data-act=ajustes-voltar]');
  await p.waitForSelector('.hub-tabs');          // volta para a aba em que estava (Conta)
  await p.click('[data-act=hub-aba][data-v=inicio]');
  await p.waitForSelector('.hub-pedir');
  assert.equal(await p.locator('#chipOn .chip-on').count(), 0);
  assert.deepEqual(erros, []);
  console.log('ok 8: motoristas online, Ajustes, favoritos e preferências');
}

// 9. passageiro com motorista a caminho: tempo de chegada
{
  const { p, erros } = await pagina({ mockCorrida: 'aceita', mockMot: 'aprovado' });
  await p.route('**/router.project-osrm.org/**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ routes: [{ distance: 1800, duration: 420, geometry: { coordinates: [[-51.65, -23.61], [-51.64, -23.6]] }, legs: [{ steps: [] }] }] }) }));
  await p.goto(base + '/');
  await p.waitForSelector('#etaBox .eta2 strong');
  assert.match(await texto(p, '#etaBox'), /7 min.*chega às.*1,8 km.*de você/);
  assert.ok(await p.locator('.placa-br').count() && await p.locator('.mot-card').count(), 'cartão do motorista com a placa em destaque');
  await p.screenshot({ path: '/tmp/corrida-aceita.png' });
  assert.deepEqual(erros, []);
  console.log('ok 9: passageiro vê o tempo até o motorista chegar');
}

// 10. motorista: navegação dentro do app (sem abrir o Google Maps)
{
  const { p, erros } = await pagina({ mockRole: 'motorista', mockMot: 'aprovado', mockOnline: 'sim', mockCorrida: 'aceita' });
  const passo = (tipo, mod, nome, loc) => ({ distance: 900, name: nome, maneuver: { type: tipo, modifier: mod, location: loc } });
  await p.route('**/router.project-osrm.org/**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ routes: [{ distance: 1800, duration: 420, geometry: { coordinates: [[-51.65, -23.61], [-51.645, -23.605], [-51.64, -23.6]] }, legs: [{ steps: [passo('depart', undefined, 'Rua A', [-51.65, -23.61]), passo('turn', 'left', 'Rua B', [-51.645, -23.605]), passo('arrive', undefined, '', [-51.64, -23.6])] }] }] }) }));
  await p.context().grantPermissions(['geolocation']);
  await p.context().setGeolocation({ latitude: -23.61, longitude: -51.65 });
  await p.goto(base + '/motorista/');
  await p.waitForSelector('#navbar:not([hidden])', { timeout: 8000 });
  const t = await texto(p, '#navbar');
  assert.match(t, /esquerda/i);
  assert.match(await texto(p, '#navInfo'), /min.*até o embarque/);
  assert.equal(await p.locator('a[href*="google.com/maps"]').count(), 0, 'não deveria mandar para o Google Maps');
  // barrinha: recolher o painel libera o mapa e o carro fica no meio da parte livre
  await p.waitForSelector('#sheet .alca');
  const antes = await p.evaluate(() => document.querySelector('#sheet').getBoundingClientRect().top);
  await p.click('#sheet .alca');
  await p.waitForSelector('#sheet.min');
  await p.waitForTimeout(500);
  const depois = await p.evaluate(() => document.querySelector('#sheet').getBoundingClientRect().top);
  assert.ok(depois > antes + 60, `painel deveria descer (antes ${antes}, depois ${depois})`);
  assert.ok(await p.locator('#bSeguir').isVisible(), 'botão Seguir continua à mostra com o painel recolhido');
  await p.click('#sheet .alca');
  await p.waitForFunction(() => !document.querySelector('#sheet').classList.contains('min'));
  assert.deepEqual(erros, []);
  console.log('ok 10: motorista navega dentro do app');
}

// 11. passageiro: selo de motorista verificado e gorjeta opcional
{
  const { p, erros } = await pagina({ mockCorrida: 'aceita', mockMot: 'aprovado' });
  await p.route('**/router.project-osrm.org/**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ routes: [] }) }));
  await p.goto(base + '/');
  await p.waitForSelector('.mot-card .selo');
  const q = await pagina({ mockCorrida: 'finalizada', mockMot: 'aprovado' });
  await q.p.goto(base + '/');
  await q.p.waitForSelector('.gorj');
  assert.match(await texto(q.p, '.price'), /13,80/);
  await q.p.click('.gorj [data-v="5"]');
  assert.match(await texto(q.p, '.price'), /18,80.*gorjeta/s);
  await q.p.click('[data-act=concluir]');
  await q.p.waitForFunction(() => (window.__rpc || []).some((r) => r.nome === 'dar_gorjeta' && r.args.p_valor === 5));
  assert.deepEqual(erros, []);
  assert.deepEqual(q.erros, []);
  console.log('ok 11: selo verificado e gorjeta');
}

// 12. cancelar corrida: caixa de confirmação do próprio app (nada de janela do navegador)
{
  const { p, erros } = await pagina({ mockCorrida: 'buscando', mockMot: 'aprovado' });
  let nativo = 0; p.on('dialog', (d) => { nativo++; d.dismiss(); });
  await p.goto(base + '/');
  await p.waitForSelector('[data-act=cancelar]');
  await p.click('[data-act=cancelar]');
  await p.waitForSelector('.dlg .dlg-s');
  assert.match(await texto(p, '.dlg'), /Cancelar a corrida/);
  await p.click('.dlg-s');
  await p.waitForFunction(() => (window.__rpc || []).some((r) => r.nome === 'cancelar_corrida'));
  assert.equal(nativo, 0, 'não pode abrir janela do navegador');
  assert.deepEqual(erros, []);
  console.log('ok 12: cancelar com caixa do app');
}

await b.close();
srv.close();
rmSync(tmp, { recursive: true, force: true });
console.log('SMOKE OK');
