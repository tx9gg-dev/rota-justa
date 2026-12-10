// Teste do painel admin com Supabase FALSO: NODE_PATH=$(npm root -g) node tests/admin-smoke.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { cpSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const aqui = dirname(fileURLToPath(import.meta.url));
const tmp = join(aqui, '..', '.tmp-smoke');
rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
cpSync(join(aqui, '..', 'site'), tmp, { recursive: true });
const cfg = join(tmp, 'shared', 'config.js');
writeFileSync(cfg, readFileSync(cfg, 'utf8').replace('https://SEU-PROJETO.supabase.co', 'https://teste.supabase.co'));

const mock = `
const role = localStorage.getItem('role') || 'admin';
const T = {
  motoristas: [
    { id: 'm1', status: 'pendente', veiculo_modelo: 'Onix', veiculo_cor: 'Prata', veiculo_ano: 2020, placa: 'ABC1D23', nota_media: 5, total_corridas: 0 },
    { id: 'm2', status: 'aprovado', veiculo_modelo: 'Gol', veiculo_cor: 'Preto', veiculo_ano: 2018, placa: 'XYZ9K88', nota_media: 4.8, total_corridas: 12 },
  ],
  profiles: [{ id: 'm1', nome: 'João Motorista', criado_em: '2026-12-05T10:00:00Z' }, { id: 'm2', nome: 'Pedro Aprovado', criado_em: '2026-12-01T10:00:00Z' }, { id: 'p1', nome: 'Ana Passageira' }],
  dados_privados: [{ id: 'm1', cpf: '52998224725', telefone: '43999998888', email: 'joao@x.com' }, { id: 'm2', cpf: '11144477735', telefone: '43988887777', email: 'pedro@x.com' }],
  motoristas_docs: [{ id: 'm1', cnh_numero: '123', cnh_validade: '2020-01-01', cnh_ear: false, seguro_app_validade: '2027-01-01', doc_cnh: 'm1/cnh.jpg', doc_crlv: 'm1/crlv.jpg' }],
  corridas: [{ id: 'c1', passageiro_id: 'p1', motorista_id: 'm2', status: 'finalizada', preco: 103, criado_em: '2026-12-04T12:00:00Z' }],
  config_app: [{ id: 1, nome: 'Rota Justa', tema: 'turquesa', cor1: null, cor2: null, whatsapp: null, aviso: null }],
  tarifas_cidades: [{ cidade: 'Maringá', lat: -23.4205, lng: -51.9331, base: 95, raio_km: 8, km_extra: 2.2, ativa: true }],
};
export function createClient() {
  window.__calls = [];
  const builder = (t) => { const q = { t, f: {}, single: false }; const b = {
    select() { return b; }, order() { return b; }, limit() { return b; }, eq(k, v) { q.f[k] = v; return b; }, update(u) { q.u = u; return b; },
    single() { q.single = true; return b; }, maybeSingle() { q.single = true; return b; },
    then(res, rej) { if (q.u) window.__calls.push({ t, u: q.u, f: q.f });
      let d = T[t] || []; if (q.single) d = t === 'profiles' ? { role } : d[0];
      return Promise.resolve({ data: d, error: null }).then(res, rej); } }; return b; };
  return { auth: { getSession: async () => ({ data: { session: { user: { id: 'a1' } } } }), signOut: async () => ({}), signInWithPassword: async () => ({ error: null }) },
    from: builder, rpc: async (n, a) => { window.__calls.push({ rpc: n, a }); if (n === 'admin_contar_enderecos') return { data: [{ cidade: 'Jandaia do Sul', total: 7 }], error: null }; if (n === 'admin_importar_enderecos') return { data: a.p_linhas.length, error: null }; if (n === 'admin_denuncias') return { data: [{ id: 'd1', criado_em: new Date().toISOString(), status: 'aberta', motivo: 'Direção perigosa', texto: 'Passou no sinal vermelho', resposta: null, de_nome: 'Ana Passageira', contra_id: 'u9', contra_nome: 'Carlos Motorista', contra_role: 'motorista', contra_bloqueado: false }], error: null };
    if (n === 'admin_numeros') return { data: { totais: { corridas: 5, finalizadas: 3, canceladas: 1, faturamento: 120, motoristas_online: 2, denuncias_abertas: 1 }, por_dia: [{ dia: '2026-12-08', corridas: 5, finalizadas: 3, faturamento: 120 }], por_hora: [{ hora: 20, corridas: 4 }, { hora: 8, corridas: 1 }], top_motoristas: [{ nome: 'Pedro Aprovado', corridas: 3, faturamento: 120 }] }, error: null };
    return { data: n === 'admin_metricas_cidades' ? [{ cidade: 'Maringá', corridas: 3, finalizadas: 2, canceladas: 1, faturamento: 206, ticket: 103, km_medio: 20 }] : true, error: null }; },
    storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: 'about:blank' }, error: null }) }) } };
}`;
const tipos = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const srv = createServer((req, res) => { let p = req.url.split('?')[0]; if (p.endsWith('/')) p += 'index.html';
  try { res.writeHead(200, { 'content-type': tipos[extname(p)] || 'text/plain' }); res.end(readFileSync(join(tmp, p))); } catch { res.writeHead(404); res.end('x'); } }).listen(0);
const base = `http://localhost:${srv.address().port}`;
const b = await chromium.launch();
async function abrir(role) {
  const ctx = await b.newContext({ viewport: { width: 420, height: 900 } }); const p = await ctx.newPage();
  const erros = []; p.on('pageerror', (e) => erros.push(e.message)); await p.addInitScript(() => { // confirma sozinho as caixas do app (e digita a senha nova quando há campo)
    new MutationObserver(() => { const f = document.querySelector('.dlg-fundo.on'); if (!f) return; const c = f.querySelector('#dlgCampo'); if (c) { c.value = 'novasenha1'; } f.querySelector('.dlg-s').click(); }).observe(document, { childList: true, subtree: true, attributes: true });
  });
  await p.addInitScript((r) => localStorage.setItem('role', r), role);
  await p.route('**/@supabase/supabase-js**', (r) => r.fulfill({ contentType: 'text/javascript', body: mock }));
  await p.goto(base + '/tx9ggadmin/'); await p.waitForTimeout(400); return { p, erros };
}
// 1. admin vê pendentes e aprova
let { p, erros } = await abrir('admin');
assert.match(await p.textContent('.tabs >> nth=1'), /Pendentes \(1\)/);
let t = await p.textContent('#app');
assert.match(t, /João Motorista/); assert.match(t, /\(vencida\)/); assert.match(t, /ABC1D23/); assert.doesNotMatch(t, /Pedro Aprovado/);
await p.screenshot({ path: join(aqui, '..', '.tmp-smoke', 'admin1.png'), fullPage: true });
await p.click('[data-act=st][data-st=aprovado]'); await p.waitForTimeout(200);
const calls = await p.evaluate(() => window.__calls);
assert.deepEqual(calls.find((c) => c.rpc === 'admin_definir_status_motorista'), { rpc: 'admin_definir_status_motorista', a: { p_id: 'm1', p_status: 'aprovado' } });
// 2. abas
await p.click('[data-f=aprovado]'); assert.match(await p.textContent('#app'), /Pedro Aprovado/);
await p.click('[data-t=corridas]'); assert.match(await p.textContent('#app'), /Ana Passageira/);
assert.match(await p.textContent('#app'), /Resumo por cidade/); assert.match(await p.textContent('#app'), /Maringá/);
await p.click('[data-t=denuncias]'); assert.match(await p.textContent('#app'), /Carlos Motorista/); assert.match(await p.textContent('#app'), /Direção perigosa/);
await p.click('[data-act=den-res][data-bl]'); await p.waitForTimeout(200);
assert.deepEqual((await p.evaluate(() => window.__calls)).find((c) => c.rpc === 'admin_resolver_denuncia').a, { p_id: 'd1', p_status: 'analisada', p_resposta: '', p_bloquear: true });
await p.click('[data-t=numeros]'); assert.match(await p.textContent('#app'), /Mais pedidos às 20h/); assert.match(await p.textContent('#app'), /Pedro Aprovado/);
await p.click('[data-t=usuarios]'); assert.match(await p.textContent('#app'), /Ana Passageira/);
await p.fill('#busca', 'ana'); assert.doesNotMatch(await p.textContent('#app'), /João Motorista/);
await p.click('[data-act=senha]'); await p.waitForTimeout(150);
assert.deepEqual((await p.evaluate(() => window.__calls)).find((c) => c.rpc === 'admin_redefinir_senha').a, { p_id: 'p1', p_senha: 'novasenha1' });
await p.click('[data-t=config]'); await p.click('[data-act=tema][data-t=roxo]');
assert.equal(await p.evaluate(() => document.documentElement.style.getPropertyValue('--teal')), '#5B21B6');
await p.fill('#cfg-nome', 'Meu App'); await p.fill('#cfg-whats', '(43) 99999-8888'); await p.click('[data-act=salvar-config]'); await p.waitForTimeout(150);
const cfgUpd = (await p.evaluate(() => window.__calls)).find((c) => c.t === 'config_app').u;
assert.equal(cfgUpd.tema, 'roxo'); assert.equal(cfgUpd.nome, 'Meu App'); assert.equal(cfgUpd.whatsapp, '43999998888');
await p.screenshot({ path: join(aqui, '..', '.tmp-smoke', 'admin-config.png'), fullPage: true });
await p.click('[data-t=tarifas]'); await p.fill('[data-k=base]', '100'); await p.click('[data-act=salvar-tarifa]'); await p.waitForTimeout(100);
assert.equal((await p.evaluate(() => window.__calls)).find((c) => c.t === 'tarifas_cidades').u.base, 100);
// endereços do IBGE: envia o .zip, o painel lê e manda para o banco
await p.click('[data-t=enderecos]'); await p.waitForSelector('#end-arq');
assert.match(await p.textContent('#app'), /Jandaia do Sul[\s\S]*7/);
await p.setInputFiles('#end-arq', join(aqui, 'cnefe-exemplo.zip'));
await p.click('[data-act=end-importar]');
await p.waitForFunction(() => /Pronto!/.test(document.querySelector('#end-msg')?.textContent || ''), null, { timeout: 8000 });
const imp = (await p.evaluate(() => window.__calls)).find((c) => c.rpc === 'admin_importar_enderecos').a;
assert.equal(imp.p_cidade, 'Jandaia do Sul'); assert.equal(imp.p_apagar, true); assert.equal(imp.p_linhas.length, 2);
assert.deepEqual(imp.p_linhas.map((l) => [l.rua, l.numero]), [['Rua Ramiro da Silva Rocha', 66], ['Avenida Doutor João XXIII', 1250]]);
// arquivo de outra cidade: avisa, não importa nada
await p.selectOption('#end-cidade', 'Maringá'); await p.setInputFiles('#end-arq', join(aqui, 'cnefe-exemplo.zip')); await p.click('[data-act=end-importar]');
await p.waitForFunction(() => /outra cidade/.test(document.querySelector('#end-msg')?.textContent || ''), null, { timeout: 8000 });
// zerar dados de teste: exige digitar ZERAR; só depois chama o banco
await p.click('[data-t=config]'); await p.click('[data-act=zerar-dados]'); await p.waitForTimeout(150);
assert.equal((await p.evaluate(() => window.__calls)).filter((c) => c.rpc === 'admin_zerar_dados_teste').length, 0, 'sem digitar ZERAR não chama');
await p.fill('#zr-txt', 'zerar'); await p.check('#zr-den'); await p.click('[data-act=zerar-dados]'); await p.waitForTimeout(250);
assert.deepEqual((await p.evaluate(() => window.__calls)).find((c) => c.rpc === 'admin_zerar_dados_teste').a, { p_confirma: 'ZERAR', p_denuncias: true });
assert.deepEqual(erros, []);
// 3. não admin é barrado
({ p, erros } = await abrir('passageiro'));
assert.match(await p.textContent('#app'), /Não foi possível entrar/);
assert.deepEqual(erros, []);
console.log('OK: painel admin');
await b.close(); srv.close(); rmSync(tmp, { recursive: true, force: true });
