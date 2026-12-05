import { sb, configured } from '../shared/supabase.js';
import { $, esc, toast, avatar, ouvir, brl, fmtData, LOGO } from '../shared/ui.js';
import { digits, formatCpf } from '../shared/cpf.js';

const app = $('#app');
const dataBR = (d) => (d ? String(d).split('-').reverse().join('/') : '—');
const vencido = (d) => d && new Date(d + 'T23:59:59') < new Date();
const ST = { pendente: 'Pendente', aprovado: 'Aprovado', suspenso: 'Suspenso', reprovado: 'Reprovado' };
const DOCS = [['doc_cnh', 'CNH'], ['doc_crlv', 'Documento do carro'], ['doc_seguro', 'Seguro'], ['doc_antecedentes', 'Antecedentes'], ['doc_selfie', 'Selfie']];

const S = { tab: 'motoristas', filtro: 'pendente', mots: [], corridas: [], tarifas: [], erro: '' };

function telaLogin(msg = '') {
  app.innerHTML = `<div class="login"><div style="text-align:center">${LOGO}<h1 style="color:var(--teal);margin:8px 0 2px">Admin</h1><p class="hint">Rota Justa</p></div>
  <form class="card" id="f">
    ${msg ? `<div class="err">${esc(msg)}</div>` : ''}
    <label class="field"><span>E-mail ou CPF</span><input id="id" autocomplete="username" required></label>
    <label class="field"><span>Senha</span><input id="pw" type="password" autocomplete="current-password" required></label>
    <button class="btn teal" type="submit">Entrar</button>
    <a class="ghostbtn" href="../senha/">Esqueci minha senha</a>
  </form></div>`;
  $('#f').onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button'); btn.disabled = true;
    let ident = $('#id').value.trim(), email = ident;
    if (!ident.includes('@')) {
      const { data } = await sb.rpc('email_por_cpf', { p_cpf: digits(ident) });
      if (!data) { btn.disabled = false; return telaLogin('Conta não encontrada.'); }
      email = data;
    }
    const { error } = await sb.auth.signInWithPassword({ email, password: $('#pw').value });
    if (error) { btn.disabled = false; return telaLogin('E-mail ou senha incorretos.'); }
    iniciar();
  };
}

async function carregar() {
  const [m, p, d, dc] = await Promise.all([
    sb.from('motoristas').select('*').order('aprovado_em', { ascending: false, nullsFirst: true }),
    sb.from('profiles').select('id,nome,foto_url,criado_em'),
    sb.from('dados_privados').select('id,cpf,telefone,email'),
    sb.from('motoristas_docs').select('*'),
  ]);
  const err = m.error || p.error || d.error || dc.error;
  if (err) { S.erro = err.message; return; }
  S.erro = '';
  const pm = Object.fromEntries(p.data.map((x) => [x.id, x]));
  const dm = Object.fromEntries(d.data.map((x) => [x.id, x]));
  const cm = Object.fromEntries(dc.data.map((x) => [x.id, x]));
  S.mots = m.data.map((x) => ({ ...x, perfil: pm[x.id] || {}, priv: dm[x.id] || {}, docs: cm[x.id] || null }));
  S.nomes = pm;
  const c = await sb.from('corridas').select('*').order('criado_em', { ascending: false }).limit(50);
  S.corridas = c.data || [];
  const t = await sb.from('tarifas_cidades').select('*').order('cidade');
  S.tarifas = t.data || [];
}

function cardMot(m) {
  const d = m.docs, p = m.perfil, v = m.priv;
  const docsOk = d && DOCS.every(([k]) => d[k]);
  return `<div class="card" data-id="${m.id}">
    <div class="head">${avatar(p, 48)}<div><b>${esc(p.nome || 'Sem nome')}</b><small>${esc(m.veiculo_modelo)} ${esc(m.veiculo_cor)} ${m.veiculo_ano || ''} · ${esc(m.placa)}</small></div><span class="tag ${m.status}">${ST[m.status]}</span></div>
    <div class="kv">
      <div><small>CPF</small>${esc(formatCpf(v.cpf || ''))}</div>
      <div><small>Telefone</small>${esc(v.telefone || '—')}</div>
      <div class="full"><small>E-mail</small>${esc(v.email || '—')}</div>
      <div><small>CNH número</small>${esc(d?.cnh_numero || '—')}</div>
      <div><small>CNH validade</small><span class="${vencido(d?.cnh_validade) ? 'warn' : ''}">${dataBR(d?.cnh_validade)}${vencido(d?.cnh_validade) ? ' (vencida)' : ''}</span></div>
      <div><small>EAR (exerce atividade remunerada)</small>${d?.cnh_ear ? 'Sim' : '<span class="warn">Não</span>'}</div>
      <div><small>Seguro validade</small><span class="${vencido(d?.seguro_app_validade) ? 'warn' : ''}">${dataBR(d?.seguro_app_validade)}</span></div>
      <div><small>Nota / corridas</small>${Number(m.nota_media).toFixed(1).replace('.', ',')} · ${m.total_corridas}</div>
      <div><small>Cadastro</small>${p.criado_em ? fmtData(p.criado_em) : '—'}</div>
    </div>
    <div class="docs">${DOCS.map(([k, n]) => `<div><span>${n}</span>${d && d[k] ? `<b><a href="#" data-act="doc" data-path="${esc(d[k])}">abrir</a></b>` : '<b class="warn">faltando</b>'}</div>`).join('')}</div>
    ${docsOk ? '' : '<div class="note">Faltam documentos. Só aprove depois de conferir tudo.</div>'}
    <div class="acts">
      ${m.status !== 'aprovado' ? `<button class="ok" data-act="st" data-st="aprovado" data-id="${m.id}">Aprovar</button>` : ''}
      ${m.status === 'pendente' ? `<button class="no" data-act="st" data-st="reprovado" data-id="${m.id}">Reprovar</button>` : ''}
      ${m.status === 'aprovado' ? `<button class="no" data-act="st" data-st="suspenso" data-id="${m.id}">Suspender</button>` : ''}
      ${m.status === 'reprovado' || m.status === 'suspenso' ? `<button data-act="st" data-st="pendente" data-id="${m.id}">Voltar para pendente</button>` : ''}
    </div></div>`;
}

function viewMot() {
  const n = (s) => S.mots.filter((m) => m.status === s).length;
  const f = S.filtro;
  const lista = S.mots.filter((m) => (f === 'outros' ? m.status === 'reprovado' || m.status === 'suspenso' : m.status === f));
  return `<div class="tabs">${[['pendente', `Pendentes (${n('pendente')})`], ['aprovado', `Aprovados (${n('aprovado')})`], ['outros', `Outros (${n('reprovado') + n('suspenso')})`]]
    .map(([k, t]) => `<button class="${f === k ? 'on' : ''}" data-act="filtro" data-f="${k}">${t}</button>`).join('')}</div>
    ${lista.length ? lista.map(cardMot).join('') : '<div class="vazio">Nenhum motorista aqui.</div>'}`;
}

function viewCorridas() {
  if (!S.corridas.length) return '<div class="vazio">Ainda não há corridas.</div>';
  const nome = (id) => esc((S.nomes[id] || {}).nome || '—');
  return `<div class="card"><table class="tbl"><tr><th>Quando</th><th>Passageiro / Motorista</th><th>Valor</th><th>Status</th></tr>
  ${S.corridas.map((c) => `<tr><td>${fmtData(c.criado_em)}</td><td>${nome(c.passageiro_id)}<br><small style="color:var(--muted)">${c.motorista_id ? nome(c.motorista_id) : 'sem motorista'}</small></td><td>${brl(c.preco)}</td><td>${esc(c.status.replace('_', ' '))}</td></tr>`).join('')}</table></div>`;
}

function viewTarifas() {
  return `<div class="card"><p class="hint" style="margin-top:0">Preço = tarifa base até o raio da cidade. Acima disso, soma o valor por km extra.</p>
  <table class="tbl"><tr><th>Cidade</th><th>Base (R$)</th><th>Raio (km)</th><th>Km extra (R$)</th><th>Ativa</th><th></th></tr>
  ${S.tarifas.map((t) => `<tr data-cid="${esc(t.cidade)}"><td>${esc(t.cidade)}</td>
   <td><input type="number" step="0.5" min="0" data-k="base" value="${t.base}"></td>
   <td><input type="number" step="0.5" min="0" data-k="raio_km" value="${t.raio_km}"></td>
   <td><input type="number" step="0.1" min="0" data-k="km_extra" value="${t.km_extra}"></td>
   <td><input type="checkbox" data-k="ativa" ${t.ativa ? 'checked' : ''}></td>
   <td><button class="linkbtn" data-act="salvar-tarifa" data-cidade="${esc(t.cidade)}">Salvar</button></td></tr>`).join('')}</table></div>`;
}

function desenhar() {
  const y = scrollY;
  app.innerHTML = `<div class="wrap">
    <div class="bar"><h1>Rota Justa · Admin</h1><div><button data-act="atualizar">Atualizar</button> &nbsp; <button data-act="sair">Sair</button></div></div>
    ${S.erro ? `<div class="err">${esc(S.erro)}</div>` : ''}
    <div class="tabs">${[['motoristas', 'Motoristas'], ['corridas', 'Corridas'], ['tarifas', 'Tarifas']].map(([k, t]) => `<button class="${S.tab === k ? 'on' : ''}" data-act="tab" data-t="${k}">${t}</button>`).join('')}</div>
    ${S.tab === 'motoristas' ? viewMot() : S.tab === 'corridas' ? viewCorridas() : viewTarifas()}
  </div>`;
  scrollTo(0, y);
}

ouvir(app, async (act, ds, el, ev) => {
  if (act === 'doc') {
    ev.preventDefault();
    const { data, error } = await sb.storage.from('documentos').createSignedUrl(ds.path, 120);
    if (error) return toast('Não consegui abrir o arquivo.');
    window.open(data.signedUrl, '_blank', 'noopener');
  } else if (act === 'st') {
    const m = S.mots.find((x) => x.id === ds.id);
    const txt = { aprovado: 'Aprovar', reprovado: 'Reprovar', suspenso: 'Suspender', pendente: 'Voltar para pendente' }[ds.st];
    if (!confirm(`${txt} ${m.perfil.nome || 'este motorista'}?`)) return;
    const { error } = await sb.rpc('admin_definir_status_motorista', { p_id: ds.id, p_status: ds.st });
    if (error) return toast(error.message.includes('admin_definir') ? 'Falta rodar o admin.sql no Supabase.' : 'Erro: ' + error.message, 6000);
    toast('Feito.');
    await carregar(); desenhar();
  } else if (act === 'salvar-tarifa') {
    const tr = el.closest('tr'), v = (k) => tr.querySelector(`[data-k="${k}"]`);
    const upd = { base: +v('base').value, raio_km: +v('raio_km').value, km_extra: +v('km_extra').value, ativa: v('ativa').checked };
    const { error } = await sb.from('tarifas_cidades').update(upd).eq('cidade', ds.cidade);
    toast(error ? 'Erro: ' + error.message : 'Tarifa salva.');
  } else if (act === 'tab') { S.tab = ds.t; desenhar(); }
  else if (act === 'filtro') { S.filtro = ds.f; desenhar(); }
  else if (act === 'atualizar') { await carregar(); desenhar(); toast('Atualizado.'); }
  else if (act === 'sair') { await sb.auth.signOut(); telaLogin(); }
});

async function iniciar() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return telaLogin();
  const { data: perfil, error } = await sb.from('profiles').select('role').eq('id', session.user.id).maybeSingle();
  if (error) { await sb.auth.signOut(); return telaLogin('Erro ao ler a conta: ' + error.message); }
  if (!perfil) { await sb.auth.signOut(); return telaLogin('Esta conta não tem perfil no sistema. Entre com a conta criada pelo site.'); }
  if (perfil.role !== 'admin') { await sb.auth.signOut(); return telaLogin(`Esta conta (${session.user.email}) está como "${perfil.role}", não como administrador. Rode o comando de virar admin com este e-mail.`); }
  await carregar();
  desenhar();
}

if (!configured || !sb) app.innerHTML = '<div class="login"><div class="err">O app ainda não está ligado ao Supabase (config.js).</div></div>';
else iniciar();
