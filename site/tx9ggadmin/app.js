import { sb, configured } from '../shared/supabase.js';
import { confirmar, pedirTexto, $, esc, toast, avatar, ouvir, brl, fmtData, LOGO } from '../shared/ui.js';
import { digits, formatCpf } from '../shared/cpf.js';
import { lerEnderecos } from '../shared/cnefe.js';
import { CIDADE_BASE, CENTER } from '../shared/config.js';
import { carregarConfig, aplicarTema, PRESETS, coresDe } from '../shared/tema.js';

const app = $('#app');
const dataBR = (d) => (d ? String(d).split('-').reverse().join('/') : '—');
const vencido = (d) => d && new Date(d + 'T23:59:59') < new Date();
const ST = { pendente: 'Pendente', aprovado: 'Aprovado', suspenso: 'Suspenso', reprovado: 'Reprovado' };
const DOCS = [['doc_cnh', 'CNH'], ['doc_crlv', 'Documento do carro'], ['doc_seguro', 'Seguro'], ['doc_antecedentes', 'Antecedentes'], ['doc_selfie', 'Selfie']];

const S = { auditoria: [], ajuste: null, mfa: false, tab: 'motoristas', filtro: 'pendente', mots: [], corridas: [], tarifas: [], metricas: [], usuarios: [], denuncias: [], numeros: null, endCont: null, endBusy: false, endMsg: '', busca: '', cfg: {}, erro: '' };
const semEmailFalso = (e) => (String(e || '').endsWith('@cpf.rotajusta.app') ? '(sem e-mail)' : e || '—');

function telaLogin(msg = '') {
  app.innerHTML = `<div class="login"><div style="text-align:center">${LOGO}<h1 style="color:var(--teal);margin:8px 0 2px">Admin</h1><p class="hint">Rush Corridas</p></div>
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
      email = digits(ident) + '@cpf.rotajusta.app';
    }
    const { error } = await sb.auth.signInWithPassword({ email, password: $('#pw').value });
    if (error) { btn.disabled = false; return telaLogin('CPF/e-mail ou senha incorretos.'); }
    iniciar();
  };
}

async function carregar() {
  const [m, p, d, dc] = await Promise.all([
    sb.from('motoristas').select('*').order('aprovado_em', { ascending: false, nullsFirst: true }),
    sb.from('profiles').select('id,nome,foto_url,criado_em,role'),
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
  S.usuarios = p.data.map((x) => ({ ...x, priv: dm[x.id] || {} })).sort((a, b) => String(a.nome).localeCompare(String(b.nome)));
  const c = await sb.from('corridas').select('*').order('criado_em', { ascending: false }).limit(50);
  S.corridas = c.data || [];
  const t = await sb.from('tarifas_cidades').select('*').order('cidade');
  S.tarifas = t.data || [];
  const mt = await sb.rpc('admin_metricas_cidades');
  S.metricas = mt.data || [];
  S.cfg = (await carregarConfig(sb)) || {};
  const aj = await sb.rpc('ajuste_agora'); S.ajuste = aj.data && typeof aj.data === 'object' ? aj.data : null;
  const au = await sb.from('auditoria').select('*').order('quando', { ascending: false }).limit(25);
  S.auditoria = au.data || [];
  const dn = await sb.rpc('admin_denuncias', { p_status: null }); S.denuncias = Array.isArray(dn.data) ? dn.data : [];
  const nu = await sb.rpc('admin_numeros', { p_dias: 14 }); S.numeros = nu.data && typeof nu.data === 'object' ? nu.data : null;
}

function cardMot(m) {
  const d = m.docs, p = m.perfil, v = m.priv;
  const docsOk = d && DOCS.every(([k]) => d[k]);
  return `<div class="card" data-id="${m.id}">
    <div class="head">${avatar(p, 48)}<div><b>${esc(p.nome || 'Sem nome')}</b><small>${esc(m.veiculo_modelo)} ${esc(m.veiculo_cor)} ${m.veiculo_ano || ''} · ${esc(m.placa)}</small></div><span class="tag ${m.status}">${ST[m.status]}</span></div>
    <div class="kv">
      <div><small>CPF</small>${esc(formatCpf(v.cpf || ''))}</div>
      <div><small>Telefone</small>${esc(v.telefone || '—')}</div>
      <div class="full"><small>E-mail</small>${esc(semEmailFalso(v.email))}</div>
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
  const tot = S.metricas.reduce((a, m) => ({ c: a.c + Number(m.corridas), f: a.f + Number(m.finalizadas), v: a.v + Number(m.faturamento) }), { c: 0, f: 0, v: 0 });
  const resumo = `<div class="card"><b>Resumo por cidade de destino</b><p class="hint" style="margin:4px 0 8px">Faturamento é o valor das corridas finalizadas (pago direto ao motorista).</p>
    <table class="tbl"><tr><th>Cidade</th><th>Corridas</th><th>Finaliz.</th><th>Valor</th><th>Médio</th></tr>
    ${S.metricas.map((m) => `<tr><td>${esc(m.cidade)}</td><td>${m.corridas}</td><td>${m.finalizadas}</td><td>${brl(m.faturamento)}</td><td>${brl(m.ticket)}</td></tr>`).join('')}
    <tr><td><b>Total</b></td><td><b>${tot.c}</b></td><td><b>${tot.f}</b></td><td><b>${brl(tot.v)}</b></td><td></td></tr></table></div>`;
  return resumo + `<div class="card"><b>Últimas 50</b><table class="tbl"><tr><th>Quando</th><th>Passageiro / Motorista</th><th>Valor</th><th>Status</th></tr>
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
   <td><button class="linkbtn" data-act="salvar-tarifa" data-cidade="${esc(t.cidade)}">Salvar</button> <button class="linkbtn" style="color:var(--coral)" data-act="excluir-tarifa" data-cidade="${esc(t.cidade)}">Excluir</button></td></tr>`).join('')}</table></div>`;
}


// ---------- Endereços do IBGE (achar a casa pelo número) ----------
const SEM_ADMIN = 'O banco não reconheceu este login como administrador agora. Saia e entre de novo no painel. Se continuar, a exigência do código no celular (MFA) pode estar ligada sem este login ter confirmado o código.';
function cidadesEnd() {
  const l = S.tarifas.map((t) => ({ cidade: t.cidade, lat: +t.lat, lng: +t.lng }));
  if (!l.some((c) => c.cidade === CIDADE_BASE)) l.unshift({ cidade: CIDADE_BASE, lat: CENTER[0], lng: CENTER[1] });
  return l;
}
function viewEnderecos() {
  const cont = S.endCont;
  const tot = (c) => (cont ? (cont.find((x) => x.cidade === c) || { total: 0 }).total : null);
  return `<div class="card"><b>Achar a casa pelo número</b>
    <p class="hint" style="margin:6px 0 12px">Envie aqui o arquivo da cidade que você baixou do IBGE (o <b>.zip</b> mesmo, não precisa abrir). O painel lê, separa as casas com número e guarda no banco. Pode repetir quando quiser: a cidade é substituída.</p>
    <label class="field"><span>Cidade do arquivo</span><select id="end-cidade">${cidadesEnd().map((c) => `<option>${esc(c.cidade)}</option>`).join('')}</select></label>
    <label class="field"><span>Arquivo do IBGE (.zip ou .csv)</span><input id="end-arq" type="file" accept=".zip,.csv,.txt"></label>
    <label style="display:flex;gap:8px;align-items:center;margin:6px 0"><input id="end-latin" type="checkbox"> <span class="hint" style="margin:0">Marque só se os acentos aparecerem quebrados depois</span></label>
    <button class="btn" data-act="end-importar" ${S.endBusy ? 'disabled' : ''}>${S.endBusy ? 'Importando...' : 'Importar endereços'}</button>
    <div id="end-msg" class="hint" style="margin-top:10px">${esc(S.endMsg)}</div></div>
  <div class="card"><b>Já importado</b>
    <table class="tbl"><tr><th>Cidade</th><th>Endereços</th></tr>
    ${[...cidadesEnd().map((c) => c.cidade), ...(cont || []).map((x) => x.cidade).filter((n) => !cidadesEnd().some((c) => c.cidade === n))].map((nome) => `<tr><td>${esc(nome)}</td><td>${tot(nome) === null ? '…' : tot(nome) ? tot(nome).toLocaleString('pt-BR') : '<span style="color:var(--muted)">nada ainda</span>'}</td></tr>`).join('')}</table></div>`;
}
async function carregarContagemEnd() {
  const { data, error } = await sb.rpc('admin_contar_enderecos');
  if (error) { S.endMsg = error.message.includes('admin_contar') ? 'Falta rodar o v8.sql e o v9.sql no Supabase.' : /Somente administrador/.test(error.message) ? SEM_ADMIN : 'Erro: ' + error.message; S.endCont = []; }
  else S.endCont = (data || []).map((x) => ({ cidade: x.cidade, total: Number(x.total) }));
}
async function importarEnderecos() {
  const cidade = $('#end-cidade').value, arq = $('#end-arq').files[0], latin1 = $('#end-latin').checked;
  const msg = (t) => { S.endMsg = t; const m = $('#end-msg'); if (m) m.textContent = t; };
  if (!arq) return toast('Escolha o arquivo do IBGE primeiro.');
  const c = cidadesEnd().find((x) => x.cidade === cidade);
  S.endBusy = true; desenhar(); msg('Lendo o arquivo...');
  try {
    const { enderecos, lidas } = await lerEnderecos(arq, { cidade, lat0: c.lat, lng0: c.lng, raio: 30, latin1, aoProgredir: (n, g) => msg(`Lendo o arquivo... ${n.toLocaleString('pt-BR')} linhas, ${g.toLocaleString('pt-BR')} casas com número`) });
    if (!enderecos.length) { msg(`Não achei nenhuma casa com número perto de ${cidade} (${lidas.toLocaleString('pt-BR')} linhas lidas). Esse arquivo parece ser de outra cidade.`); return; }
    let feitos = 0;
    for (let i = 0; i < enderecos.length; i += 4000) {
      const lote = enderecos.slice(i, i + 4000).map(({ bairro, rua, rua_norm, numero, lat, lng }) => ({ bairro, rua, rua_norm, numero, lat, lng }));
      const { data, error } = await sb.rpc('admin_importar_enderecos', { p_cidade: cidade, p_apagar: i === 0, p_linhas: lote });
      if (error) throw error;
      feitos += Number(data) || 0;
      msg(`Enviando... ${feitos.toLocaleString('pt-BR')} de ${enderecos.length.toLocaleString('pt-BR')}`);
    }
    await carregarContagemEnd();
    msg(`Pronto! ${feitos.toLocaleString('pt-BR')} endereços de ${cidade} foram guardados. Já pode testar no app.`);
  } catch (e) {
    if (e.colunas) msg('O arquivo tem um formato que eu não conheço. Me mande esta lista de colunas: ' + e.colunas.join(' | '));
    else msg(String(e.message || e).includes('admin_importar') ? 'Falta rodar o v8.sql e o v9.sql no Supabase.' : /Somente administrador/.test(String(e.message || e)) ? SEM_ADMIN : 'Erro: ' + (e.message || e));
  } finally { S.endBusy = false; desenhar(); }
}

function viewUsuarios() {
  const q = S.busca.toLowerCase();
  const lista = S.usuarios.filter((u) => !q || String(u.nome).toLowerCase().includes(q) || digits(u.priv.cpf).includes(digits(q) || 'x') || String(u.priv.telefone || '').includes(digits(q) || 'x')).slice(0, 60);
  return `<div class="card"><label class="field" style="margin:0"><span>Buscar por nome, CPF ou celular</span><input id="busca" value="${esc(S.busca)}" autocomplete="off"></label></div>
  ${lista.map((u) => `<div class="card"><div class="head">${avatar(u, 40)}<div><b>${esc(u.nome)}</b><small>${esc(formatCpf(u.priv.cpf || ''))} · ${esc(u.priv.telefone || 'sem celular')}</small></div><span class="tag">${esc(u.role)}</span></div>
    <div class="acts"><button data-act="senha" data-id="${u.id}">Redefinir senha</button></div></div>`).join('') || '<div class="vazio">Ninguém encontrado.</div>'}`;
}

const TEMAS_ORDEM = Object.keys(PRESETS);
function viewConfig() {
  const c = S.cfg || {}, cor = coresDe(c);
  return `<div class="card"><b>Cores do app</b><p class="hint" style="margin:4px 0 10px">Vale para passageiro, motorista e este painel. Toque numa opção para ver na hora.</p>
    <div class="temas">${TEMAS_ORDEM.map((k) => { const t = PRESETS[k]; return `<button class="tema ${c.tema === k && !c.cor1 && !c.cor2 ? 'on' : ''}" data-act="tema" data-t="${k}"><i style="background:linear-gradient(135deg,${t.teal2},${t.teal})"></i><i style="background:${t.coral};width:14px;height:14px"></i><span>${t.nome}</span></button>`; }).join('')}</div>
    <div class="kv" style="margin-top:12px">
      <label class="field" style="margin:0"><span>Cor principal (própria)</span><input type="color" id="cor1" value="${c.cor1 || cor.teal}"></label>
      <label class="field" style="margin:0"><span>Cor de destaque (própria)</span><input type="color" id="cor2" value="${c.cor2 || cor.coral}"></label>
    </div>
    ${c.cor1 || c.cor2 ? '<button class="linkbtn" data-act="tema-limpar">Voltar às cores do tema</button>' : ''}</div>
  <div class="card"><b>Dados do app</b>
    <label class="field" style="margin-top:10px"><span>Nome que aparece no app</span><input id="cfg-nome" value="${esc(c.nome || 'Rush Corridas')}" maxlength="40"></label>
    <label class="field"><span>WhatsApp de suporte (com DDD)</span><input id="cfg-whats" inputmode="tel" value="${esc(c.whatsapp || '')}" placeholder="43999998888"></label>
    <label class="field"><span>Aviso na tela do passageiro (deixe vazio para não mostrar)</span><input id="cfg-aviso" value="${esc(c.aviso || '')}" maxlength="140" placeholder="Ex: Hoje, atendimento até 23h"></label>
    <div class="acts"><button class="ok" data-act="salvar-config">Salvar configurações</button></div></div>
  <div class="card"><b>Preço automático</b>
    <p class="hint" style="margin:4px 0 10px">O servidor ajusta o preço sozinho por noite, fim de semana à noite, chuva e quantidade de pedidos. O passageiro vê o motivo e o valor final antes de chamar, e paga só o que viu. Você só define os limites.</p>
    <div class="note" style="margin-bottom:10px">Agora: <b>${S.ajuste ? (S.ajuste.pct > 0 ? '+' : '') + S.ajuste.pct + '%' : '—'}</b>${S.ajuste && S.ajuste.motivos && S.ajuste.motivos.length ? ' (' + S.ajuste.motivos.map((m) => esc(m.txt) + ' ' + (m.pct > 0 ? '+' : '') + m.pct + '%').join(', ') + ')' : ' (preço normal)'}${S.ajuste && S.ajuste.limitado ? ' · limitado pelo teto' : ''}</div>
    <div class="kv" style="margin-bottom:10px">
      <label class="field" style="margin:0"><span>Valor mínimo da corrida na cidade (R$)</span><input id="cfg-lbase" type="number" min="5" max="60" step="0.5" value="${c.local_base != null ? c.local_base : 12}"></label>
      <label class="field" style="margin:0"><span>Até quantos km vale o mínimo</span><input id="cfg-lfr" type="number" min="0" max="10" step="0.1" value="${c.local_franquia_km != null ? c.local_franquia_km : 1.5}"></label>
      <label class="field" style="margin:0"><span>Por km depois disso (R$)</span><input id="cfg-lkm" type="number" min="0.5" max="20" step="0.1" value="${c.local_km != null ? c.local_km : 2.5}"></label>
    </div>
    <label class="check"><input type="checkbox" id="cfg-auto" ${c.auto_preco === false ? '' : 'checked'}><span><b>Preço automático ligado</b></span></label>
    <div class="kv" style="margin-top:8px">
      <label class="field" style="margin:0"><span>Teto de aumento (%)</span><input id="cfg-teto" type="number" min="0" max="40" step="1" value="${c.teto_pct != null ? c.teto_pct : 15}"></label>
      <label class="field" style="margin:0"><span>Desconto máximo (%)</span><input id="cfg-desc" type="number" min="0" max="20" step="1" value="${c.desconto_pct != null ? c.desconto_pct : 8}"></label>
    </div>
    <label class="check" style="margin-top:8px"><input type="checkbox" id="cfg-chuva" ${c.chuva_ativa ? 'checked' : ''}><span><b>Forçar chuva agora</b> (use se não ligar o clima automático e estiver chovendo)</span></label>
    <div class="acts"><button class="ok" data-act="salvar-config">Salvar</button></div></div>
  <div class="card"><b>Segurança do painel</b>
    <p class="hint" style="margin:4px 0 10px">${S.mfa ? 'Código no celular ATIVO neste login. Mesmo que descubram sua senha, sem o código ninguém usa o painel (depois que você ligar a exigência no banco, veja o tutorial).' : 'Seu login ainda não tem código no celular. Ative agora: use o app Google Authenticator ou Authy.'}</p>
    ${S.mfa ? '' : '<button class="btn teal" data-act="mfa-ativar">Ativar código no celular</button>'}
    <p class="hint" style="margin:12px 0 4px"><b>Últimas ações no painel</b></p>
    ${S.auditoria.length ? S.auditoria.map((a) => `<div class="kv" style="grid-template-columns:1fr"><div><small>${esc(fmtData(a.quando))} · ${esc((S.nomes[a.quem] || {}).nome || 'sistema')}</small>${esc(a.acao)} ${esc(a.alvo || '')}</div></div>`).join('') : '<div class="vazio">Nada registrado ainda.</div>'}</div>
  <div class="card" style="border:1px solid var(--coral)"><b style="color:var(--coral)">Zerar dados de teste</b>
    <p class="hint" style="margin:4px 0 10px">Use uma vez, antes de abrir para o público: apaga <b>todas as corridas</b>, mensagens do chat e links de viagem, e volta o placar e a nota dos motoristas a zero. As contas, documentos, tarifas e configurações <b>ficam</b>. Não dá para desfazer (fica registrado na auditoria).</p>
    <label class="check"><input type="checkbox" id="zr-den"><span>Apagar também as denúncias</span></label>
    <label class="field" style="margin-top:8px"><span>Para confirmar, digite ZERAR</span><input id="zr-txt" autocomplete="off" autocapitalize="characters" placeholder="ZERAR"></label>
    <div class="acts"><button class="no" data-act="zerar-dados">Zerar corridas de todos</button></div></div>`;
}

function viewDenuncias() {
  const ab = S.denuncias.filter((d) => d.status === 'aberta'), fe = S.denuncias.filter((d) => d.status !== 'aberta');
  const card = (d) => `<div class="card"><div class="head"><div><b>${esc(d.contra_nome || '—')}</b> <small>(${esc(d.contra_role === 'motorista' ? 'motorista' : 'passageiro')}${d.contra_bloqueado ? ' · BLOQUEADO' : ''})</small><small>Denunciado por ${esc(d.de_nome || '—')} · ${esc(fmtData(d.criado_em))}</small></div><span class="tag ${d.status === 'aberta' ? 'pendente' : 'aprovado'}">${esc(d.status)}</span></div>
    <p style="margin:8px 0"><b>${esc(d.motivo)}</b>${d.texto ? '<br>' + esc(d.texto) : ''}</p>
    ${d.resposta ? `<p class="hint">Resposta: ${esc(d.resposta)}</p>` : ''}
    ${d.status === 'aberta' ? `<label class="field"><span>Anotação (opcional)</span><input id="rsp-${d.id}" maxlength="500"></label>
    <div class="acts"><button class="ok" data-act="den-res" data-id="${d.id}" data-st="analisada">Analisada</button>
    <button data-act="den-res" data-id="${d.id}" data-st="arquivada">Arquivar</button>
    ${d.contra_bloqueado ? '' : `<button class="no" data-act="den-res" data-id="${d.id}" data-st="analisada" data-bl="1">Analisada e bloquear conta</button>`}</div>` : ''}
    ${d.contra_bloqueado ? `<div class="acts"><button data-act="den-desbloq" data-id="${d.contra_id}">Desbloquear conta</button></div>` : ''}</div>`;
  return (ab.length ? ab.map(card).join('') : '<div class="vazio">Nenhuma denúncia aberta.</div>') + (fe.length ? '<h3 style="margin:14px 4px 6px">Já resolvidas</h3>' + fe.map(card).join('') : '');
}

function viewNumeros() {
  const n = S.numeros;
  if (!n) return '<div class="vazio">Sem números ainda (rode o v6.sql no Supabase).</div>';
  const t = n.totais || {}, dias = n.por_dia || [], horas = n.por_hora || [];
  const mx = (a, k) => Math.max(1, ...a.map((x) => Number(x[k]) || 0));
  const bar = (v, m) => `<span style="display:inline-block;height:10px;width:${Math.round((Number(v) / m) * 100)}%;background:var(--teal);border-radius:5px;min-width:2px"></span>`;
  const md = mx(dias, 'corridas'), mh = mx(horas, 'corridas');
  const pico = horas.reduce((a, h) => (Number(h.corridas) > Number(a.corridas) ? h : a), { hora: 0, corridas: 0 });
  return `<div class="card"><b>Últimos 14 dias</b><div class="kv" style="margin-top:8px">
    <div><small>Corridas</small><b>${t.corridas || 0}</b></div><div><small>Finalizadas</small><b>${t.finalizadas || 0}</b></div>
    <div><small>Canceladas</small><b>${t.canceladas || 0}</b></div><div><small>Valor das corridas</small><b>${brl(t.faturamento || 0)}</b></div>
    <div><small>Motoristas online</small><b>${t.motoristas_online || 0}</b></div><div><small>Denúncias abertas</small><b>${t.denuncias_abertas || 0}</b></div></div></div>
  <div class="card"><b>Corridas por dia</b>${dias.map((d) => `<div style="display:grid;grid-template-columns:48px 1fr 28px;gap:8px;align-items:center;margin-top:6px"><small>${esc(String(d.dia).slice(8, 10) + '/' + String(d.dia).slice(5, 7))}</small>${bar(d.corridas, md)}<small>${d.corridas}</small></div>`).join('')}</div>
  <div class="card"><b>Horário de pico</b><p class="hint" style="margin:4px 0 8px">${pico.corridas > 0 ? 'Mais pedidos às ' + pico.hora + 'h.' : 'Sem dados ainda.'}</p>${horas.filter((h) => Number(h.corridas) > 0).map((h) => `<div style="display:grid;grid-template-columns:48px 1fr 28px;gap:8px;align-items:center;margin-top:6px"><small>${h.hora}h</small>${bar(h.corridas, mh)}<small>${h.corridas}</small></div>`).join('')}</div>
  <div class="card"><b>Motoristas mais ativos</b>${(n.top_motoristas || []).length ? `<table class="tbl"><tr><th>Motorista</th><th>Corridas</th><th>Valor</th></tr>${n.top_motoristas.map((m) => `<tr><td>${esc(m.nome || '—')}</td><td>${m.corridas}</td><td>${brl(m.faturamento)}</td></tr>`).join('')}</table>` : '<p class="hint">Sem corridas finalizadas ainda.</p>'}</div>`;
}

function desenhar() {
  const y = scrollY;
  app.innerHTML = `<div class="wrap">
    <div class="bar"><h1>Rush Corridas · Admin</h1><div><button data-act="atualizar">Atualizar</button> &nbsp; <button data-act="sair">Sair</button></div></div>
    ${S.erro ? `<div class="err">${esc(S.erro)}</div>` : ''}
    <div class="tabs">${[['motoristas', 'Motoristas'], ['corridas', 'Corridas'], ['usuarios', 'Usuários'], ['denuncias', 'Denúncias' + (S.denuncias.filter((d) => d.status === 'aberta').length ? ' (' + S.denuncias.filter((d) => d.status === 'aberta').length + ')' : '')], ['numeros', 'Números'], ['tarifas', 'Tarifas'], ['enderecos', 'Endereços'], ['config', 'Ajustes']].map(([k, t]) => `<button class="${S.tab === k ? 'on' : ''}" data-act="tab" data-t="${k}">${t}</button>`).join('')}</div>
    ${{ motoristas: viewMot, corridas: viewCorridas, usuarios: viewUsuarios, denuncias: viewDenuncias, numeros: viewNumeros, tarifas: viewTarifas, enderecos: viewEnderecos, config: viewConfig }[S.tab]()}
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
    if (!(await confirmar(`${txt} ${m.perfil.nome || 'este motorista'}?`, '', { ok: txt, perigo: ds.st === 'reprovado' || ds.st === 'suspenso' }))) return;
    const { error } = await sb.rpc('admin_definir_status_motorista', { p_id: ds.id, p_status: ds.st });
    if (error) return toast(error.message.includes('admin_definir') ? 'Falta rodar o admin.sql no Supabase.' : 'Erro: ' + error.message, 6000);
    toast('Feito.');
    await carregar(); desenhar();
  } else if (act === 'den-res') {
    const r = $('#rsp-' + ds.id);
    if (ds.bl && !(await confirmar('Bloquear a conta?', 'A pessoa não consegue mais entrar no app.', { ok: 'Bloquear', perigo: true }))) return;
    const { error } = await sb.rpc('admin_resolver_denuncia', { p_id: ds.id, p_status: ds.st, p_resposta: r ? r.value.trim() : '', p_bloquear: ds.bl ? true : null });
    if (error) return toast('Erro: ' + error.message, 6000);
    toast('Feito.'); await carregar(); desenhar();
  } else if (act === 'den-desbloq') {
    if (!(await confirmar('Desbloquear esta conta?', '', { ok: 'Desbloquear' }))) return;
    const { error } = await sb.rpc('admin_bloquear_conta', { p_id: ds.id, p_bloquear: false, p_motivo: null });
    if (error) return toast('Erro: ' + error.message, 6000);
    toast('Conta desbloqueada.'); await carregar(); desenhar();
  } else if (act === 'zerar-dados') {
    if (($('#zr-txt').value || '').trim().toUpperCase() !== 'ZERAR') return toast('Digite ZERAR no campo para confirmar.', 5000);
    if (!(await confirmar('Apagar todas as corridas?', 'O placar dos motoristas volta a zero. Não dá para desfazer.', { ok: 'Apagar tudo', perigo: true }))) return;
    const { data, error } = await sb.rpc('admin_zerar_dados_teste', { p_confirma: 'ZERAR', p_denuncias: $('#zr-den').checked });
    if (error) return toast(error.message.includes('admin_zerar') ? 'Falta rodar o v11.sql no Supabase.' : 'Erro: ' + error.message, 7000);
    await carregar(); desenhar();
    toast(`Pronto: ${(data && data.corridas) || 0} corridas apagadas e o placar dos motoristas voltou a zero.`, 7000);
  } else if (act === 'mfa-ativar') {
    ativarMfa();
  } else if (act === 'salvar-tarifa') {
    const tr = el.closest('tr'), v = (k) => tr.querySelector(`[data-k="${k}"]`);
    const upd = { base: +v('base').value, raio_km: +v('raio_km').value, km_extra: +v('km_extra').value, ativa: v('ativa').checked };
    const { error } = await sb.from('tarifas_cidades').update(upd).eq('cidade', ds.cidade);
    toast(error ? 'Erro: ' + error.message : 'Tarifa salva.');
  } else if (act === 'excluir-tarifa') {
    if (!(await confirmar(`Excluir ${ds.cidade}?`, 'A cidade some da lista de tarifas. As corridas já feitas não mudam.', { ok: 'Excluir', cancelar: 'Voltar', perigo: true }))) return;
    const { data, error } = await sb.from('tarifas_cidades').delete().eq('cidade', ds.cidade).select();
    if (error) return toast('Erro: ' + error.message, 6000);
    if (!data || !data.length) return toast(SEM_ADMIN, 6000);
    S.tarifas = S.tarifas.filter((x) => x.cidade !== ds.cidade);
    desenhar();
    toast('Cidade excluída.');
  } else if (act === 'senha') {
    const u = S.usuarios.find((x) => x.id === ds.id);
    const nova = await pedirTexto(`Nova senha para ${u.nome}`, { rotulo: 'Mínimo 8 caracteres', min: 8, ok: 'Redefinir' });
    if (!nova) return;
    const { error } = await sb.rpc('admin_redefinir_senha', { p_id: ds.id, p_senha: nova });
    toast(error ? (error.message.includes('admin_redefinir') ? 'Falta rodar o v2.sql e o v3.sql no Supabase.' : error.message) : 'Senha redefinida. Passe a nova senha para a pessoa.', 6000);
  } else if (act === 'tema') {
    S.cfg = { ...S.cfg, tema: ds.t, cor1: null, cor2: null }; aplicarTema(S.cfg); desenhar();
  } else if (act === 'tema-limpar') {
    S.cfg = { ...S.cfg, cor1: null, cor2: null }; aplicarTema(S.cfg); desenhar();
  } else if (act === 'salvar-config') {
    const nome = $('#cfg-nome').value.trim() || 'Rush Corridas';
    const whats = digits($('#cfg-whats').value), aviso = $('#cfg-aviso').value.trim();
    const upd = { nome, tema: S.cfg.tema || 'turquesa', cor1: S.cfg.cor1 || null, cor2: S.cfg.cor2 || null, whatsapp: whats || null, aviso: aviso || null, chuva_ativa: $('#cfg-chuva').checked, auto_preco: $('#cfg-auto').checked, local_base: Math.min(60, Math.max(5, +$('#cfg-lbase').value || 12)), local_franquia_km: Math.min(10, Math.max(0, +$('#cfg-lfr').value || 0)), local_km: Math.min(20, Math.max(0.5, +$('#cfg-lkm').value || 2.5)), teto_pct: Math.min(40, Math.max(0, Math.round(+$('#cfg-teto').value || 0))), desconto_pct: Math.min(20, Math.max(0, Math.round(+$('#cfg-desc').value || 0))), atualizado_em: new Date().toISOString() };
    const { error } = await sb.from('config_app').update(upd).eq('id', 1);
    if (error) return toast(error.message.includes('config_app') ? 'Falta rodar o v2.sql no Supabase.' : 'Erro: ' + error.message, 6000);
    S.cfg = { ...S.cfg, ...upd };
    try { localStorage.setItem('rj-config', JSON.stringify(S.cfg)); } catch (e) { /* ignora */ }
    toast('Configurações salvas. Os apps atualizam na próxima abertura.', 5000);
    desenhar();
  } else if (act === 'tab') {
    S.tab = ds.t; desenhar();
    if (ds.t === 'enderecos') { await carregarContagemEnd(); desenhar(); }
  } else if (act === 'end-importar') { importarEnderecos(); }
  else if (act === 'filtro') { S.filtro = ds.f; desenhar(); }
  else if (act === 'atualizar') { await carregar(); desenhar(); toast('Atualizado.'); }
  else if (act === 'sair') { await sb.auth.signOut(); telaLogin(); }
});

app.addEventListener('input', (e) => {
  if (e.target.id === 'cor1' || e.target.id === 'cor2') {
    S.cfg = { ...S.cfg, [e.target.id]: e.target.value }; aplicarTema(S.cfg);
  } else if (e.target.id === 'busca') {
    S.busca = e.target.value; const pos = e.target.selectionStart; desenhar();
    const el = $('#busca'); if (el) { el.focus(); el.setSelectionRange(pos, pos); }
  }
});

async function iniciar() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return telaLogin();
  // 2º fator: se a conta tem código no celular e este login ainda não o usou, pede agora.
  const m = sb.auth.mfa;
  if (m && m.getAuthenticatorAssuranceLevel) {
    const { data: aal } = await m.getAuthenticatorAssuranceLevel();
    if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') return telaCodigo();
    S.mfa = !!(aal && aal.currentLevel === 'aal2');
  }
  const { data: perfil, error } = await sb.from('profiles').select('role').eq('id', session.user.id).maybeSingle();
  if (error) { await sb.auth.signOut(); return telaLogin('Erro ao ler a conta: ' + error.message); }
  if (!perfil) { await sb.auth.signOut(); return telaLogin('Não foi possível entrar.'); }
  if (perfil.role !== 'admin') { await sb.auth.signOut(); return telaLogin('Não foi possível entrar.'); }
  await carregar();
  desenhar();
  vigiarInatividade();
}

/** Sem mexer por 15 minutos: sai sozinho (painel esquecido aberto é risco). */
let _idle;
function vigiarInatividade() {
  const zerar = () => { clearTimeout(_idle); _idle = setTimeout(async () => { await sb.auth.signOut(); location.reload(); }, 15 * 60 * 1000); };
  ['pointerdown', 'keydown', 'scroll'].forEach((ev) => addEventListener(ev, zerar, { passive: true }));
  zerar();
}

function telaCodigo(msg = '') {
  app.innerHTML = `<div class="login"><div style="text-align:center">${LOGO}<h1 style="color:var(--teal);margin:8px 0 2px">Código de segurança</h1><p class="hint">Abra o app autenticador no celular e digite os 6 números.</p></div>
  <form class="card" id="fc">${msg ? `<div class="err">${esc(msg)}</div>` : ''}
    <label class="field"><span>Código de 6 números</span><input id="cod" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required></label>
    <button class="btn teal" type="submit">Confirmar</button>
    <button class="ghostbtn" type="button" id="sai">Sair</button></form></div>`;
  $('#sai').onclick = async () => { await sb.auth.signOut(); location.reload(); };
  $('#fc').onsubmit = async (e) => {
    e.preventDefault();
    const { data: fl } = await sb.auth.mfa.listFactors();
    const f = fl && (fl.totp || []).find((x) => x.status === 'verified');
    if (!f) return telaCodigo('Nenhum código ativo nesta conta.');
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: f.id, code: $('#cod').value.trim() });
    if (error) return telaCodigo('Código incorreto ou vencido. Tente o próximo.');
    iniciar();
  };
}
async function ativarMfa() {
  const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Rush Corridas ' + new Date().toISOString().slice(0, 10) });
  if (error) return toast('Não consegui ativar: ' + error.message, 6000);
  app.innerHTML = `<div class="login"><div style="text-align:center"><h1 style="color:var(--teal)">Ativar código no celular</h1>
    <p class="hint">1. Abra o Google Authenticator (ou Authy) e escolha "adicionar conta".<br>2. Leia este QR code. Se não der, digite a chave abaixo.<br>3. Digite o código de 6 números que aparecer.</p></div>
    <form class="card" id="fe" style="text-align:center"><img alt="QR code" src="${esc(data.totp.qr_code)}" style="width:200px;height:200px;background:#fff;padding:8px;border-radius:12px">
    <p class="hint" style="word-break:break-all">Chave: <b>${esc(data.totp.secret)}</b></p>
    <label class="field"><span>Código de 6 números</span><input id="cod" inputmode="numeric" maxlength="6" required></label>
    <button class="btn teal" type="submit">Ativar</button></form></div>`;
  $('#fe').onsubmit = async (e) => {
    e.preventDefault();
    const { error: er } = await sb.auth.mfa.challengeAndVerify({ factorId: data.id, code: $('#cod').value.trim() });
    if (er) return toast('Código incorreto. Tente o próximo.', 4000);
    toast('Código ativado.'); iniciar();
  };
}

if (!configured || !sb) app.innerHTML = '<div class="login"><div class="err">O app ainda não está ligado ao Supabase (config.js).</div></div>';
else iniciar();
