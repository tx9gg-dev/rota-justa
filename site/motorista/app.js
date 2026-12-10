import { sb, configured } from '../shared/supabase.js';
import { CENTER, VERSAO_TERMOS, ESTILOS } from '../shared/config.js';
import { carregarConfig, lerModo, setModo, lerFonte, setFonte } from '../shared/tema.js';
import { marcaGrande, confirmar, msgAuth, msgAmigavel, $, esc, brl, km1, toast, avatar, fmtData, ouvir, reduzirFoto, LOGO } from '../shared/ui.js';
import { isValidCpf, formatCpf, formatTel, digits, maskCpf } from '../shared/cpf.js';
import { hav } from '../shared/pricing.js';
import { rota } from '../shared/geo.js';
import { rotaPassos, fmtDist, fmtMin, sobreRota, kmRestante, falar, restante } from '../shared/nav.js';
import { iniciarAudio, tocarChamada, pararChamada, estadoAudio, emMudo, alternarMudo, aviso, vibracaoLigada, setVibracao } from '../shared/som.js';
import { criarMapa, limpar, ponto, destino as pinoDestino, linha, enquadrar, moverCarro, removerCarro, calor } from '../shared/map.js';
import { criarChat } from '../shared/chat.js';
import { estadoPush, ativarPush, desativarPush, textoPush, testarAviso } from '../shared/push.js';
import { ic, setaNav } from '../shared/icones.js';
import { htmlExcluir, excluirConta } from '../shared/excluir.js';
import { criarFolha } from '../shared/folha.js';

const sheet = $('#sheet');
const pbtn = $('#pbtn');
/** Painel de baixo arrastável: recolhido, deixa à mostra só o tempo/distância e os botões. */
const folha = criarFolha(sheet, {
  alvo: () => sheet.querySelector('.navbtns') || sheet.querySelector('.navinfo') || sheet.querySelector('.req2-top, h2'),
  aoMudar: () => { if (S.seguir && S.pos && navAtivo()) setTimeout(() => mp && mp.m.panTo(centroVisivel(S.pos), { animate: true, duration: 0.5 }), 60); },
});
const PAG = { pix: 'Pix', debito: 'Débito', credito: 'Crédito', dinheiro: 'Dinheiro' };
const DOCS = [
  ['cnh', 'CNH (frente e verso, com EAR)'],
  ['crlv', 'Documento do carro (CRLV)'],
  ['seguro', 'Seguro APP vigente'],
  ['antecedentes', 'Certidão de antecedentes criminais'],
  ['selfie', 'Selfie (rosto bem visível)'],
];

const S = {
  tela: 'boot', aba: 'login', uid: null, perfil: null, privado: null, mot: null, docs: null,
  online: false, pos: null, pedidos: [], corrida: null, passageiro: null,
  nav: null, navBusy: false, navFalhou: false, navTentou: 0, seguir: true,
  ganhos: null, calor: [], denMotivo: 'comportamento', denBloq: true, denMsg: '',
  rotaPts: null, tok: 0, estrelas: 0, dispensados: new Set(), vistos: new Set(), erroCodigo: '', ganhosHoje: 0, historico: [], arquivos: {},
};
const mp = criarMapa($('#map'));
if (mp) mp.m.on('dragstart', () => { if (S.nav && S.seguir) { S.seguir = false; const b = $('#bSeguir'); if (b) b.classList.remove('on'); } });
const voz = () => { try { return localStorage.getItem('rj-voz') !== '0'; } catch (e) { return true; } };
const falarSe = (t) => { if (voz()) falar(t); };
let canal = null, canalMeu = null, poll = null, watchId = null, ultimoEnvio = 0, iniciando = false, chat = null, tCalor = null;
const msgErro = (e) => msgAmigavel(e);
const primeiroNome = () => ((S.perfil && S.perfil.nome) || '').split(' ')[0] || '';

/* ------------------------------------------------------------------ telas */
const TELAS = {
  boot: { full: true, html: () => `<div class="authhead">${marcaGrande('MOTORISTA')}<p>Carregando…</p></div>` },
  setup: {
    full: true,
    html: () => `<div class="authhead">${LOGO}<h1>Falta configurar</h1></div>
      <div class="note">Abra <b>site/shared/config.js</b> e cole o endereço (URL) e a chave <b>anon</b> do seu projeto Supabase. O passo a passo está no README.</div>`,
  },
  auth: {
    full: true,
    html: () => {
      const cad = S.aba === 'cadastro';
      return `<div class="authhead">${marcaGrande('MOTORISTA')}<p>Dirija quando quiser e receba direto.</p></div>
      <div class="tabs"><button data-act="aba" data-v="login" class="${cad ? '' : 'on'}">Entrar</button><button data-act="aba" data-v="cadastro" class="${cad ? 'on' : ''}">Criar conta</button></div>
      ${cad ? formCadastro() : formLogin()}`;
    },
  },
  confirme: {
    full: true,
    html: () => `<div class="authhead">${LOGO}<h1>Quase lá</h1><p>Enviamos um e-mail de confirmação. Confirme e volte aqui para entrar.</p></div>
      <button class="btn teal" data-act="aba" data-v="login">Ir para o login</button>`,
  },

  onboarding: {
    full: true,
    html: () => `<h1>Complete seu cadastro</h1><p class="hint">Precisamos conferir seus dados antes de liberar corridas. Leva uns minutos.</p>
      <form id="fOnb" novalidate>
        <h4>Ajustes do app</h4>
    <div class="opc" style="display:block"><span>Estilo do mapa</span><div class="seg" style="margin-top:8px">${Object.entries(ESTILOS).map(([k, v]) => `<button class="${mp && mp.estilo() === k ? 'on' : ''}" data-act="p-estilo" data-v="${k}">${v.nome}</button>`).join('')}</div></div>
    <div class="opc"><span>Voz na navegação</span><button class="tgl ${voz() ? 'on' : ''}" data-act="voz" aria-label="alternar"></button></div>
    <div class="opc"><span>Som de nova corrida</span><button class="tgl ${emMudo() ? '' : 'on'}" data-act="mudo" aria-label="alternar"></button></div>
    <div class="opc"><span>Tema escuro</span><button class="tgl ${lerModo() ? 'on' : ''}" data-act="escuro" aria-label="alternar"></button></div>
    <div class="opc"><span>Vibração</span><button class="tgl ${vibracaoLigada() ? 'on' : ''}" data-act="p-vibrar" aria-label="alternar"></button></div>
    <h4>Veículo</h4>
        <label class="field"><span>Modelo (ex: Onix)</span><input id="vModelo"></label>
        <label class="field"><span>Cor</span><input id="vCor"></label>
        <label class="field"><span>Ano</span><input id="vAno" inputmode="numeric" maxlength="4"></label>
        <label class="field"><span>Placa</span><input id="vPlaca" maxlength="8" autocapitalize="characters" placeholder="ABC1D23"></label>
        <h4>Habilitação</h4>
        <label class="field"><span>Número da CNH</span><input id="cnhNum" inputmode="numeric"></label>
        <label class="field"><span>Validade da CNH</span><input id="cnhVal" type="date"></label>
        <label class="check"><input type="checkbox" id="ear"><span>Minha CNH tem a observação EAR (exerce atividade remunerada).</span></label>
        <label class="field"><span>Validade do seguro APP</span><input id="segVal" type="date"></label>
        <h4>Documentos (foto ou PDF)</h4>
        ${DOCS.map(([k, n]) => `<div class="filefield ${S.arquivos[k] ? 'ok' : ''}"><span><b>${n}</b><small data-nome="${k}">${S.arquivos[k] ? esc(S.arquivos[k].name) : 'Nenhum arquivo'}</small></span><label>Escolher<input type="file" data-doc="${k}" accept="image/*,application/pdf" hidden></label></div>`).join('')}
        <h4>Cláusulas do motorista parceiro</h4>
        <p class="hint">Leia com calma. É o contrato entre você e a plataforma.</p>
        <a class="linkbtn" href="../termos/motorista.html" target="_blank" rel="noopener">Ler as cláusulas completas</a>
        <label class="check"><input type="checkbox" id="aceiteCl"><span>Li e aceito as <b>Cláusulas do Motorista Parceiro</b> (versão ${esc(VERSAO_TERMOS)}), incluindo: preço travado e pagamento direto ao motorista, código de segurança obrigatório, seguro APP em dia e responsabilidade pelos meus tributos.</span></label>
        <div class="err" id="erro" hidden></div>
        <button class="btn teal" type="submit" id="bEnviar">Enviar para análise</button>
      </form>`,
  },

  pendente: {
    full: true,
    html: () => {
      const st = S.mot.status;
      const t = { pendente: ['Cadastro em análise', 'Estamos conferindo seus documentos. Você será liberado assim que aprovarmos.'],
        reprovado: ['Cadastro não aprovado', 'Não conseguimos aprovar seu cadastro. Entre em contato com o suporte.'],
        suspenso: ['Conta suspensa', 'Sua conta está suspensa. Fale com o suporte para regularizar.'] }[st];
      return `<div class="authhead">${LOGO}<h1>${t[0]}</h1><p>${t[1]}</p></div>
        <button class="btn teal" data-act="atualizar">Atualizar situação</button>
        <button class="ghostbtn" data-act="sair">Sair da conta</button>`;
    },
  },

  painel: { html: htmlPainel },
  corrida: { html: htmlCorrida },
  chat: { html: () => chat.html(S.passageiro ? S.passageiro.nome.split(' ')[0] : 'Passageiro') },
  denunciar: { html: htmlDenunciar },
  ganhos: { full: true, html: htmlGanhos },
  perfil: { full: true, html: htmlPerfil },
  excluir: { full: true, html: htmlExcluir },
};

function formLogin() {
  return `<form id="fLogin" novalidate>
    <label class="field"><span>CPF</span><input id="ident" autocomplete="username" autocapitalize="none"></label>
    <label class="field"><span>Senha</span><input id="senha" type="password" autocomplete="current-password"></label>
    <div class="err" id="erro" hidden></div>
    <button class="btn teal" type="submit" id="bEnviar">Entrar</button>
    <a class="ghostbtn" href="../senha/">Esqueci minha senha</a>
  </form>`;
}
function formCadastro() {
  return `<form id="fCad" novalidate>
    <label class="field"><span>Nome completo</span><input id="nome" autocomplete="name"></label>
    <label class="field"><span>CPF</span><input id="cpf" inputmode="numeric" placeholder="000.000.000-00" autocomplete="off"></label>
    <label class="field"><span>Celular</span><input id="tel" inputmode="tel" placeholder="(43) 9 0000-0000" autocomplete="tel"></label>
    <label class="field"><span>Senha (mínimo 8 caracteres)</span><input id="senha" type="password" autocomplete="new-password"></label>
    <label class="check"><input type="checkbox" id="aceite"><span>Li e aceito os <a href="../termos/passageiro.html" target="_blank" rel="noopener">Termos de Uso</a> e a <a href="../termos/privacidade.html" target="_blank" rel="noopener">Política de Privacidade</a>. As cláusulas do motorista vêm no próximo passo.</span></label>
    <div class="err" id="erro" hidden></div>
    <button class="btn teal" type="submit" id="bEnviar">Criar minha conta</button>
  </form>`;
}

function cabecalho() {
  const m = S.mot;
  return `<div class="driver">${avatar(S.perfil, 46)}<div style="flex:1"><b>${esc(S.perfil.nome)}<i class="selo" title="Motorista verificado" aria-label="Motorista verificado">${ic('escudo', { tam: 15 })}</i></b><small>${esc(m.veiculo_modelo)} ${esc(String(m.veiculo_cor).toLowerCase())} · ${S.online ? 'Online' : 'Offline'}</small></div>
    <button class="sino" data-act="mudo" aria-label="${emMudo() ? 'Ativar som' : 'Silenciar'}">${ic(emMudo() ? 'sinomudo' : 'sino')}</button><button class="sw ${S.online ? 'on' : ''}" data-act="online" aria-label="Ficar online"><i></i></button></div>
    <div class="stats"><div><small>Hoje</small><b>${brl(S.ganhosHoje)}</b></div><div><small>Corridas</small><b>${m.total_corridas}</b></div><div><small>Nota</small><b>${Number(m.nota_media).toFixed(1).replace('.', ',')}</b></div></div>${metaBarra()}`;
}

function htmlPainel() {
  let corpo;
  if (!S.online) {
    corpo = '<h2>Você está offline</h2><p class="hint">Ligue o botão acima para começar a receber pedidos. Vamos usar a sua localização enquanto você estiver online.</p>';
  } else if (!S.pedidos.length) {
    corpo = '<div class="radar"><i></i><i></i><i></i></div><h2 style="text-align:center">Aguardando pedidos…</h2>';
  } else {
    corpo = `${estadoAudio() !== 'running' && !emMudo() ? `<button class="btn" data-act="som-ativar">${ic('sino')} Tocar para ativar o som</button>` : ''}<h4>Pedidos perto de você</h4>${S.pedidos.map((c) => {
      const dist = S.pos ? hav(S.pos, [c.origem_lat, c.origem_lng]) * 1.3 : null;
      return `<div class="req2"><div class="req2-top"><b class="big">${brl(c.preco)}</b><span class="chipp">${PAG[c.pagamento]}${c.dividida ? ' · dividido' : ''}</span></div>
        <div class="rota-card ro"><div class="trilho"><i></i><u></u><i class="d"></i></div><div class="campos">
          <div class="campo ro"><small>Embarque${dist != null ? ` · ${km1(dist.toFixed(1))} km de você` : ''}</small><b>${esc(c.origem_nome)}</b></div>
          <div class="campo ro"><small>Destino${c.cidade_destino ? ' · ' + esc(c.cidade_destino) : ''}</small><b>${esc(c.destino_nome)}</b></div>
        </div></div>
        <button class="btn grande" data-act="aceitar" data-id="${esc(c.id)}">Aceitar corrida</button>
        <button class="ghostbtn" data-act="dispensar" data-id="${esc(c.id)}">Recusar</button></div>`;
    }).join('')}`;
  }
  const ep = estadoPush();
  const dica = (ep === 'inativo' || ep === 'ios-instalar') && !dicaPushNao()
    ? `<div class="note">${ic('sino')} ${ep === 'inativo' ? 'Ative os avisos para saber de novas corridas mesmo com o app fechado.' : esc(textoPush[ep])} ${ep === 'inativo' ? '<button class="linkbtn" style="margin:0 8px 0 0" data-act="p-push">Ativar</button>' : ''}<button class="linkbtn" style="margin:0" data-act="push-nao">Agora não</button></div>` : '';
  return cabecalho() + (S.online ? calorTexto() : '') + corpo + dica + `<button class="ghostbtn" data-act="ganhos">${ic('grafico')} Meus ganhos e meta</button>`;
}

const dicaPushNao = () => { try { return localStorage.getItem('rj-push-no') === '1'; } catch (e) { return false; } };
const diaCurto = (d) => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '').slice(0, 3);

function metaBarra() {
  const g = S.ganhos;
  if (!g || !(+g.meta > 0)) return '';
  const pct = Math.min(100, Math.round((S.ganhosHoje / +g.meta) * 100));
  const falta = Math.max(0, +g.meta - S.ganhosHoje);
  return `<div class="meta"><i style="width:${pct}%"></i><span>${falta > 0 ? `Meta de hoje ${brl(+g.meta)} · faltam ${brl(falta)}` : `${ic('trofeu')} Meta de hoje batida! ${brl(+g.meta)}`}</span></div>`;
}

function htmlGanhos() {
  const g = S.ganhos;
  if (!g) return '<button class="back" data-act="ganhos-voltar">‹ Voltar</button><h2>Meus ganhos</h2><div class="note">Ganhos indisponíveis agora. Peça ao administrador para rodar a atualização do banco (v6.sql).</div>';
  const dias = g.dias || [];
  const max = Math.max(1, ...dias.map((d) => +d.valor), +g.meta || 0);
  const barras = dias.map((d) => `<div class="bar"><b>${+d.valor ? Math.round(+d.valor) : ''}</b><div class="col"><i style="height:${Math.round((+d.valor / max) * 100)}%"></i></div><small>${diaCurto(d.dia)}</small></div>`).join('');
  return `<button class="back" data-act="ganhos-voltar">‹ Voltar</button><h2>Meus ganhos</h2>
    <div class="stats"><div><small>Hoje</small><b>${brl(+g.hoje)}</b></div><div><small>Semana</small><b>${brl(+g.semana)}</b></div><div><small>Mês</small><b>${brl(+g.mes)}</b></div></div>
    <p class="hint">${g.corridas_hoje} corrida${g.corridas_hoje === 1 ? '' : 's'} hoje · ${g.corridas_semana} na semana${+g.gorjetas_semana ? ` · ${brl(+g.gorjetas_semana)} em gorjetas (fora do total)` : ''}</p>
    <h4>Últimos 7 dias</h4>
    <div class="bars">${barras}</div>
    ${metaBarra()}
    <label class="field"><span>Meta diária (R$)</span><input id="metaIn" inputmode="decimal" placeholder="Ex.: 150" value="${+g.meta ? String(+g.meta).replace('.', ',') : ''}"></label>
    <button class="btn teal" data-act="meta-salvar">Salvar meta</button>`;
}

/** Mapa de calor: onde saíram mais pedidos na última hora. */
function calorTexto() {
  if (!S.calor.length) return `<div class="note">${ic('chama')} Poucos pedidos na última hora. Fique de olho: o aviso aparece aqui.</div>`;
  const t = S.calor[0];
  const dist = S.pos ? hav(S.pos, [t.lat, t.lng]) * 1.3 : null;
  return `<div class="note">${ic('chama')} Mais pedidos: <b>${t.pedidos}</b> na última hora${dist != null ? `, a cerca de ${km1(dist.toFixed(1))} km de você` : ''}. Veja as manchas no mapa.</div>`;
}
async function carregarCalor() {
  if (!sb || !S.uid || !S.online || !S.pos || S.tela !== 'painel') return;
  try {
    const { data, error } = await sb.rpc('demanda_agora', { p_lat: S.pos[0], p_lng: S.pos[1] });
    if (error || !Array.isArray(data)) return;
    const mudou = JSON.stringify(data.map((x) => [x.lat, x.lng, x.pedidos])) !== JSON.stringify(S.calor.map((x) => [x.lat, x.lng, x.pedidos]));
    S.calor = data.map((x) => ({ lat: +x.lat, lng: +x.lng, pedidos: +x.pedidos, abertos: +x.abertos }));
    if (mudou && S.tela === 'painel') render();
  } catch (e) { /* sem rede */ }
}
function mostrarCalor() { if (mp) calor(mp, S.tela === 'painel' && S.online ? S.calor : []); }

/* ---- chat, denúncia ---- */
const chatLabel = () => { const n = chat ? chat.naoLidas() : 0; return `<i>${ic('chat')}</i><span>Mensagem</span>${n ? `<em class="badge">${n}</em>` : ''}`; };
function pintarBtnChat() { const el = $('#btnChat'); if (el) el.innerHTML = chatLabel(); }
function sincChat() {
  if (!chat) return;
  const c = S.corrida;
  if (c && ['aceita', 'chegou', 'em_andamento'].includes(c.status)) chat.iniciar(c.id);
  else { chat.parar(); if (S.tela === 'chat') S.tela = 'corrida'; }
}
const MOTIVOS = { comportamento: 'Comportamento', seguranca: 'Segurança', cobranca: 'Cobrança', outro: 'Outro' };
function htmlDenunciar() {
  const nome = S.passageiro ? S.passageiro.nome.split(' ')[0] : 'passageiro';
  return `<button class="back" data-act="den-voltar">‹ Voltar</button><h2>Denunciar ou bloquear</h2>
    <p class="hint">Conte o que aconteceu com ${esc(nome)}. O administrador analisa cada denúncia.</p>
    <div class="chips">${Object.entries(MOTIVOS).map(([k, v]) => `<button class="chip ${S.denMotivo === k ? 'on' : ''}" data-act="den-motivo" data-v="${k}">${v}</button>`).join('')}</div>
    <label class="field"><span>O que aconteceu (opcional)</span><textarea id="denTxt" maxlength="500" rows="3" placeholder="Descreva em poucas palavras"></textarea></label>
    <div class="share"><span><b>Bloquear também</b><small>${esc(nome)} não poderá chamar você</small></span><button class="sw ${S.denBloq ? 'on' : ''}" data-act="den-bloq" aria-label="Bloquear também"><i></i></button></div>
    ${S.denMsg ? `<div class="note">${esc(S.denMsg)}</div>` : ''}
    <button class="btn" data-act="den-enviar">Enviar denúncia</button>
    <button class="ghostbtn" data-act="bloquear">Só bloquear, sem denunciar</button>`;
}
async function enviarDenuncia() {
  const c = S.corrida;
  if (!c) return;
  const { error } = await sb.rpc('denunciar', { p_contra: c.passageiro_id, p_corrida: c.id, p_motivo: S.denMotivo, p_texto: ($('#denTxt') || {}).value || '', p_bloquear: S.denBloq });
  if (error) { S.denMsg = /várias denúncias/.test(error.message || '') ? 'Você já enviou várias denúncias hoje. Aguarde a análise.' : 'Não consegui enviar agora. Tente de novo.'; return render(); }
  S.denMsg = ''; toast(S.denBloq ? 'Denúncia enviada e passageiro bloqueado.' : 'Denúncia enviada. Obrigado por avisar.', 6000);
  ir('corrida');
}
async function bloquearPassageiro() {
  const c = S.corrida;
  if (!c) return;
  const { error } = await sb.rpc('bloquear_usuario', { p_alvo: c.passageiro_id });
  if (error) return toast('Não consegui bloquear agora.');
  toast('Passageiro bloqueado. Ele não poderá chamar você.', 6000);
  ir('corrida');
}

function navLink(lat, lng) {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;
}

/** Navegação dentro do app: caixa de tempo/distância + botões. O link do Google Maps só aparece se a rota não carregar. */
function navPainel(lat, lng) {
  return `<div class="navinfo" id="navInfo">${infoNav()}</div>
    <div class="navbtns"><button data-act="voz" class="${voz() ? 'on' : ''}">${ic('voz')} Voz</button><button id="bSeguir" data-act="centralizar" class="${S.seguir ? 'on' : ''}">${ic('alvo')} Seguir</button></div>
    ${S.navFalhou ? `<button class="ghostbtn" data-act="nav-retry">Não consegui a rota. Tentar de novo</button>` : ''}`;
}
function infoNav() {
  const c = S.corrida, n = S.nav;
  if (!c || !n || n.key !== c.status || !S.pos) return S.navFalhou ? '<span>Não consegui montar a rota agora.</span>' : '<span>Calculando a rota…</span>';
  const sr = sobreRota(S.pos, n.pts);
  const km = kmRestante(S.pos, n.pts, sr.idx);
  const min = Math.max(1, Math.round(n.min * km / Math.max(n.km, 0.1)));
  return `<span><b>${fmtMin(min)}</b> · ${fmtDist(km * 1000)}</span><span>${c.status === 'aceita' ? 'até o embarque' : 'até o destino'}</span>`;
}

const navAtivo = () => !!S.corrida && ['corrida', 'chat', 'denunciar'].includes(S.tela) && ['aceita', 'em_andamento'].includes(S.corrida.status);
/** Desenha a faixa de manobra no topo e a caixa de tempo (sem refazer a tela inteira). */
function pintarNav() {
  let el = $('#navbar');
  const c = S.corrida, n = S.nav;
  const on = navAtivo() && n && n.key === c.status && S.pos;
  document.body.classList.toggle('navegando', !!on);
  const info = $('#navInfo'); if (info) info.innerHTML = infoNav();
  if (!on) { if (el) el.hidden = true; return; }
  if (!el) { el = document.createElement('div'); el.id = 'navbar'; el.className = 'navbar'; document.body.appendChild(el); }
  el.hidden = false;
  const p = n.passos[n.idx];
  const dist = p ? hav(S.pos, p.loc) * 1000 : 0;
  const fim = n.idx >= n.passos.length - 1;
  el.innerHTML = fim && dist < 40
    ? `<span class="seta">${ic('bandeira', { tam: 34 })}</span><div><b>Você chegou</b></div>`
    : `<span class="seta">${setaNav(p ? p.seta : '⬆')}</span><div><span class="dist">${fmtDist(dist)}</span><b>${esc(p ? p.txt : 'Siga em frente')}</b></div>`;
}
async function carregarNav() {
  const c = S.corrida;
  if (!c || !S.pos || S.navBusy) return;
  const key = c.status;
  const alvo = key === 'aceita' ? [c.origem_lat, c.origem_lng] : [c.destino_lat, c.destino_lng];
  S.navBusy = true;
  const velho = S.nav && S.nav.key === key ? S.nav : null;
  try {
    const r = await rotaPassos(S.pos, alvo);
    if (!S.corrida || S.corrida.id !== c.id || S.corrida.status !== key) return;
    if (!r) {
      S.navTentou = Date.now();
      if (!S.navFalhou) { S.navFalhou = true; if (S.tela === 'corrida') render(); }
      return;
    }
    r.passos.forEach((p) => { p.ri = sobreRota(p.loc, r.pts).idx; });
    S.nav = { key, pts: r.pts, passos: r.passos, idx: 0, km: r.km, min: r.min, t: Date.now(), avisos: new Set(), zoomed: velho ? velho.zoomed : false };
    if (!velho) falarSe(key === 'aceita' ? 'Navegação iniciada. Siga até o embarque.' : 'Navegação iniciada. Siga até o destino.');
    if (S.navFalhou) { S.navFalhou = false; if (S.tela === 'corrida') render(); }
    atualizarNav(); desenhar();
  } finally { S.navBusy = false; }
}
/** A cada posição do GPS: avança as manobras, avisa por voz e refaz a rota se o motorista saiu dela. */
function atualizarNav() {
  if (!navAtivo()) { if (S.nav) S.nav = null; pintarNav(); return; }
  if (!S.pos) return;
  const c = S.corrida, n = S.nav;
  if (!n || n.key !== c.status) {
    if (!S.navBusy && Date.now() - S.navTentou > 15000) carregarNav();
    pintarNav();
    return;
  }
  const sr = sobreRota(S.pos, n.pts);
  while (n.idx < n.passos.length - 1 && (hav(S.pos, n.passos[n.idx].loc) < 0.03 || n.passos[n.idx].ri < sr.idx - 2)) n.idx++;
  const p = n.passos[n.idx];
  const dist = p ? hav(S.pos, p.loc) * 1000 : 0;
  if (p) {
    if (dist < 260 && dist >= 60 && !n.avisos.has(n.idx + 'a')) { n.avisos.add(n.idx + 'a'); falarSe(`Em ${fmtDist(dist)}, ${p.txt}`); }
    else if (dist < 60 && !n.avisos.has(n.idx + 'b')) { n.avisos.add(n.idx + 'b'); n.avisos.add(n.idx + 'a'); falarSe(p.txt); }
  }
  if (sr.dist > 70 && Date.now() - n.t > 8000 && !S.navBusy) { n.t = Date.now(); carregarNav(); }
  pintarNav();
}

function htmlCorrida() {
  const c = S.corrida;
  const p = S.passageiro;
  const quem = `<div class="driver">${avatar(p, 52)}<div><b>${esc(p ? p.nome : 'Passageiro')}</b><small>${esc(c.origem_nome)} → ${esc(c.destino_nome)}</small></div></div>`;
  const paraQuem = c.para_nome ? `<div class="note">Quem vai no carro: <b>${esc(c.para_nome)}</b> (pedido por ${esc(p ? p.nome.split(' ')[0] : 'passageiro')}). Combine detalhes pelo chat.</div>` : '';
  const botoes = `<div class="acoes3 dois"><button id="btnChat" data-act="chat-abrir">${chatLabel()}</button><button data-act="denunciar" class="perigo"><i>${ic('alerta')}</i><span>Denunciar</span></button></div>`;
  const valor = `<p class="hint">Valor travado ${brl(c.preco)} · ${PAG[c.pagamento]}, direto com você${c.dividida ? ' · carro dividido' : ''}.</p>`;
  if (c.status === 'aceita') {
    return `<span class="selo-st aceita">a caminho do embarque</span>${quem}${paraQuem}<h2>Vá até o embarque</h2>${valor}
      ${navPainel(c.origem_lat, c.origem_lng)}
      ${botoes}
      <button class="btn grande" data-act="cheguei">Cheguei no embarque</button>
      <button class="ghostbtn" data-act="desistir">Desistir da corrida</button>`;
  }
  if (c.status === 'chegou') {
    return `<span class="selo-st chegou">no embarque</span>${quem}${paraQuem}<h2>Peça o código ao passageiro</h2>
      <p class="hint">Confira a foto e o nome. O passageiro vê um código de 4 dígitos no app dele.</p>
      <input class="codein" id="codeIn" maxlength="4" inputmode="numeric" placeholder="0000" autocomplete="off">
      ${S.erroCodigo ? `<div class="err">${esc(S.erroCodigo)}</div>` : ''}
      <button class="btn grande" data-act="iniciar">Iniciar corrida</button>
      ${botoes}
      <button class="ghostbtn" data-act="desistir">Desistir da corrida</button>`;
  }
  if (c.status === 'em_andamento') {
    return `<span class="selo-st em_andamento">em viagem</span>${quem}${paraQuem}<h2>Corrida em andamento</h2>${valor}
      ${navPainel(c.destino_lat, c.destino_lng)}
      ${botoes}
      <button class="btn grande" data-act="finalizar">Finalizar corrida</button>`;
  }
  if (c.status === 'finalizada') {
    return `<h2>Corrida finalizada</h2>
      <div class="price"><span>Receber de ${esc(p ? p.nome.split(' ')[0] : 'passageiro')} em ${PAG[c.pagamento]}</span><strong>${brl(c.preco)}</strong><small>Igual ao valor que o passageiro viu.</small></div>
      <p class="hint">Avalie o passageiro:</p>
      <div class="stars">${[1, 2, 3, 4, 5].map((n) => `<button class="${S.estrelas >= n ? 'on' : ''}" data-act="estrela" data-v="${n}" aria-label="${n} estrelas">${ic('estrela', { tam: 34, cheio: S.estrelas >= n })}</button>`).join('')}</div>
      <button class="btn teal" data-act="recebi">Recebi</button>
      <button class="linkbtn" data-act="denunciar">Denunciar ou bloquear este passageiro</button>`;
  }
  return `<h2>Corrida cancelada</h2><p class="hint">O passageiro cancelou a corrida.</p><button class="btn teal" data-act="recebi">Voltar</button>`;
}

function htmlPerfil() {
  const m = S.mot, d = S.docs || {}, v = S.privado || {};
  const hoje = new Date().toISOString().slice(0, 10);
  const venc = (data) => (data && data < hoje ? '<b style="color:#B4422F">Vencido</b>' : data ? `<b>Até ${data.split('-').reverse().join('/')}</b>` : '<b>—</b>');
  return `<button class="back" data-act="perfil-voltar">‹ Voltar</button><h2>Meu perfil</h2>
    <div class="pf">${avatar(S.perfil, 88)}<label class="up">${S.perfil.foto_url ? 'Trocar foto' : 'Adicionar foto'}<input type="file" accept="image/*" id="foto" hidden></label></div>
    <label class="field"><span>Nome</span><input id="pNome" value="${esc(S.perfil.nome)}"></label>
    <label class="field"><span>CPF</span><input value="${esc(maskCpf(v.cpf))}" disabled></label>
    <label class="field"><span>Celular</span><input id="pTel" inputmode="tel" value="${esc(formatTel(v.telefone))}"></label>
    <button class="btn teal" data-act="salvar-perfil">Salvar</button>
    ${(() => { const e = estadoPush(); return `<div class="opc"><span>Avisos no celular</span><button class="tgl ${e === 'ativo' ? 'on' : ''}" data-act="p-push" aria-label="alternar"></button></div>`; })()}
    <div class="opc"><span>Testar som e aviso</span><button class="linkbtn" style="margin:0" data-act="p-testar">testar</button></div>
    <h4>Veículo</h4>
    <div class="docs"><div>${esc(m.veiculo_modelo)} ${esc(m.veiculo_cor)}<b>${esc(m.placa)}</b></div></div>
    <p class="hint">Para trocar de veículo, fale com o suporte (precisa de nova aprovação).</p>
    <h4>Documentos</h4>
    <div class="docs"><div>CNH${venc(d.cnh_validade)}</div><div>Seguro APP${venc(d.seguro_app_validade)}</div></div>
    <h4>Histórico de corridas</h4>
    ${S.historico.length ? `<div class="list">${S.historico.map((h) => `<div class="row"><span><b>${esc(h.destino_nome)}</b><small>${fmtData(h.criado_em)} · ${PAG[h.pagamento]}${+h.gorjeta ? ` · +${brl(+h.gorjeta)} gorjeta` : ''}</small></span><em>${brl(h.preco)}</em></div>`).join('')}</div>` : '<p class="hint">Suas corridas aparecem aqui.</p>'}
    <a class="linkbtn" href="../termos/motorista.html" target="_blank" rel="noopener">Ver as cláusulas do motorista</a>
    <button class="ghostbtn" data-act="sair">Sair da conta</button>
    <button class="linkbtn" style="color:#C2412D" data-act="excluir-abrir">Excluir minha conta</button>`;
}

/* ------------------------------------------------------------------ mapa */
function desenhar() {
  if (!mp) return;
  limpar(mp);
  const c = S.corrida;
  if (['corrida', 'chat', 'denunciar'].includes(S.tela) && c) {
    const o = [c.origem_lat, c.origem_lng], d = [c.destino_lat, c.destino_lng];
    ponto(mp, o);
    pinoDestino(mp, d, c.destino_nome);
    const nav = S.nav && S.nav.key === c.status ? S.nav : null;
    if (nav) {
      if (c.status === 'aceita') linha(mp, S.rotaPts || [o, d], { tracejada: true, opacidade: 0.5 });
      linha(mp, S.pos ? restante(S.pos, nav.pts) : nav.pts);
    } else linha(mp, S.rotaPts || [o, d]);
    if (S.pos) moverCarro(mp, S.pos);
    if (nav && S.seguir && S.pos) {
      if (!nav.zoomed) { mp.m.setView(centroVisivel(S.pos, 17), 17); nav.zoomed = true; }
      else mp.m.panTo(centroVisivel(S.pos), { animate: true, duration: 0.8 });
    } else enquadrar(mp, S.pos ? [S.pos, o, d] : [o, d], { chave: `r|${c.id}|${c.status}` });
  } else {
    if (S.pos) { moverCarro(mp, S.pos); enquadrar(mp, [S.pos], { chave: 'p|' + (S.online ? 1 : 0) }); }
    else { removerCarro(mp); enquadrar(mp, [CENTER], { chave: 'centro' }); }
    S.pedidos.forEach((p) => ponto(mp, [p.origem_lat, p.origem_lng], { raio: 7 }));
  }
}

/** Ponto onde o mapa deve ficar centrado para o carro aparecer no meio da parte livre (entre a faixa de manobra e o painel). */
function centroVisivel(pos, zoom) {
  try {
    const m = mp.m, z = zoom || m.getZoom();
    const nb = $('#navbar');
    const topo = nb && !nb.hidden ? nb.getBoundingClientRect().bottom : 0;
    const base = folha.topoFinal();
    if (!(base > topo + 80)) return pos;
    const dy = m.getSize().y / 2 - (topo + base) / 2;
    return m.unproject(m.project(pos, z).add([0, dy]), z);
  } catch (e) { return pos; }
}

/* ------------------------------------------------------------------ fluxo */
function render() {
  sincChat();
  pbtn.hidden = !S.perfil;
  if (S.perfil) pbtn.innerHTML = avatar(S.perfil, 40);
  const t = TELAS[S.tela] || TELAS.boot;
  sheet.className = 'sheet' + (t.full ? ' full' : '');
  sheet.innerHTML = (t.full ? '' : '<div class="alca" role="button" tabindex="0" aria-label="Recolher ou abrir o painel"></div>') + t.html();
  folha.aplicar(!!folha.st.min && !t.full);
  desenhar();
  mostrarCalor();
  atualizarSom();
  atualizarNav();
}
function ir(t) { S.tela = t; folha.st.min = false; render(); }

/** Toca a chamada enquanto houver pedido esperando e o motorista estiver livre. */
function atualizarSom() {
  const temPedido = S.online && !S.corrida && S.pedidos.length > 0;
  if (temPedido && !emMudo()) tocarChamada();
  else pararChamada();
}

async function acao(a, d) {
  switch (a) {
    case 'aba': S.aba = d.v; ir('auth'); break;
    case 'sair': pararTudo(); await sb.auth.signOut(); break;
    case 'excluir-abrir': ir('excluir'); break;
    case 'excluir-voltar': ir('perfil'); break;
    case 'excluir-ok': { const err = await excluirConta(sb, $('#exTxt')); if (err) return toast(err, 6000); toast('Conta excluída.', 4000); pararTudo(); await sb.auth.signOut(); break; }
    case 'atualizar': iniciarSessao(true); break;
    case 'perfil': S.tela === 'perfil' ? voltarDoPerfil() : abrirPerfil(); break;
    case 'perfil-voltar': voltarDoPerfil(); break;
    case 'online': iniciarAudio(); alternarOnline(); break;
    case 'mudo': iniciarAudio(); alternarMudo(); render(); break;
    case 'p-estilo': if (mp) mp.setEstilo(d.v); render(); break;
    case 'p-fonte': setFonte(!lerFonte()); render(); break;
    case 'p-vibrar': setVibracao(!vibracaoLigada()); render(); break;
    case 'p-push': {
      const e = estadoPush();
      if (e === 'ativo') await desativarPush(sb);
      else if (e === 'inativo') { const r = await ativarPush(sb); toast(r === 'ativo' ? 'Avisos ativados neste aparelho.' : (textoPush[r] || textoPush.erro), 6000); }
      else toast(textoPush[e] || textoPush.erro, 7000);
      render(); break;
    }
    case 'push-nao': try { localStorage.setItem('rj-push-no', '1'); } catch (e) { /* ignora */ } render(); break;
    case 'chat-abrir': chat.abrir(); ir('chat'); setTimeout(() => { chat.pintarLista(); const i = $('#chatTxt'); if (i) i.focus(); }, 60); break;
    case 'chat-voltar': chat.fechar(); ir('corrida'); break;
    case 'chat-enviar': { const i = $('#chatTxt'); if (i && (await chat.enviar(i.value))) { i.value = ''; i.focus(); } break; }
    case 'chat-rapida': await chat.enviar(d.v); break;
    case 'denunciar': S.denMsg = ''; ir('denunciar'); break;
    case 'den-voltar': ir('corrida'); break;
    case 'den-motivo': S.denMotivo = d.v; render(); break;
    case 'den-bloq': S.denBloq = !S.denBloq; render(); break;
    case 'den-enviar': enviarDenuncia(); break;
    case 'bloquear': bloquearPassageiro(); break;
    case 'ganhos': await carregarGanhos(); ir('ganhos'); break;
    case 'ganhos-voltar': ir('painel'); break;
    case 'meta-salvar': {
      const v = parseFloat(String(($('#metaIn') || {}).value || '0').replace(',', '.'));
      if (!(v >= 0 && v <= 5000)) return toast('Digite um valor entre 0 e 5000.');
      const { error } = await sb.rpc('definir_meta_diaria', { p_valor: v });
      if (error) return toast('Não consegui salvar a meta agora.');
      await carregarGanhos(); toast(v ? 'Meta salva.' : 'Meta removida.'); render(); break;
    }
    case 'voz': try { localStorage.setItem('rj-voz', voz() ? '0' : '1'); } catch (e) { /* sem armazenamento */ } if (voz()) falar('Voz ligada'); else try { window.speechSynthesis.cancel(); } catch (e) { /* sem voz */ } render(); break;
    case 'centralizar': S.seguir = true; if (S.nav) S.nav.zoomed = false; render(); break;
    case 'escuro': if (mp) mp.setEscuro(!lerModo()); else setModo(!lerModo()); render(); break;
    case 'dispensar': {
      S.dispensados.add(d.id);
      const card = [...document.querySelectorAll('[data-act="dispensar"]')].find((x) => x.dataset.id === d.id)?.closest('.req2') || null;
      const sai = () => { S.pedidos = S.pedidos.filter((c) => c.id !== d.id); if (!S.pedidos.length) pararChamada(); render(); };
      if (card && !matchMedia('(prefers-reduced-motion: reduce)').matches) { card.classList.add('sai'); setTimeout(sai, 220); } else sai();
      break;
    }
    case 'nav-retry': S.navFalhou = false; S.navTentou = 0; carregarNav(); render(); break;
    case 'som-ativar': iniciarAudio(); aviso(); render(); break;
    case 'p-testar': iniciarAudio(); tocarChamada(); setTimeout(pararChamada, 2600); toast(await testarAviso(sb), 9000); break;
    case 'aceitar': iniciarAudio(); pararChamada(); aceitar(d.id); break;
    case 'cheguei': await rpcCorrida('motorista_chegou'); break;
    case 'iniciar': iniciar(); break;
    case 'finalizar': await rpcCorrida('finalizar_corrida'); break;
    case 'desistir': if (await confirmar('Desistir desta corrida?', 'Ela volta para a fila.', { ok: 'Desistir', perigo: true })) { await rpcCorrida('cancelar_corrida'); } break;
    case 'estrela': S.estrelas = +d.v; render(); break;
    case 'recebi': recebi(); break;
    case 'salvar-perfil': salvarPerfil(); break;
  }
}

function voltarDoPerfil() {
  if (!S.mot || S.mot.status !== 'aprovado') return ir('pendente');
  ir(S.corrida && ['aceita', 'chegou', 'em_andamento', 'finalizada', 'cancelada'].includes(S.corrida.status) ? 'corrida' : 'painel');
}

/* ---- online / localização ---- */
async function alternarOnline() {
  if (S.corrida) return toast('Termine a corrida atual primeiro.');
  if (S.online) return ficarOffline();
  if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
  toast('Pegando sua localização…', 2500);
  navigator.geolocation
    ? navigator.geolocation.getCurrentPosition(
        async (g) => {
          S.pos = [g.coords.latitude, g.coords.longitude];
          const { error } = await sb.from('motoristas').update({ online: true, lat: S.pos[0], lng: S.pos[1], loc_atualizada_em: new Date().toISOString() }).eq('id', S.uid);
          if (error) return toast(msgErro(error));
          S.online = true;
          iniciarGps();
          assinarPedidos();
          await carregarPedidos();
          render();
        },
        () => toast('Preciso da sua localização para você ficar online. Libere o acesso no navegador.'),
        { enableHighAccuracy: true, timeout: 10000 })
    : toast('Este navegador não oferece localização.');
}

async function ficarOffline() {
  await sb.from('motoristas').update({ online: false }).eq('id', S.uid);
  S.online = false; S.pedidos = [];
  pararGps(); pararPedidos(); pararChamada();
  render();
}

function iniciarGps() {
  if (watchId != null || !navigator.geolocation) return;
  watchId = navigator.geolocation.watchPosition(
    (g) => {
      S.pos = [g.coords.latitude, g.coords.longitude];
      const agora = Date.now();
      // com corrida em andamento envia a cada ~2 s (o passageiro vê o carro andando ao vivo); parado, a cada 5 s
      const intervalo = S.corrida && ['aceita', 'chegou', 'em_andamento'].includes(S.corrida.status) ? 2000 : 5000;
      if (agora - ultimoEnvio > intervalo && S.online) {
        ultimoEnvio = agora;
        sb.from('motoristas').update({ lat: S.pos[0], lng: S.pos[1], loc_atualizada_em: new Date().toISOString() }).eq('id', S.uid).then(() => {});
      }
      if (S.tela === 'corrida' || S.tela === 'painel') desenhar();
      if (S.tela === 'corrida') atualizarNav();
    },
    () => {}, { enableHighAccuracy: true, maximumAge: 1000 });
}
function pararGps() {
  if (watchId != null) { navigator.geolocation.clearWatch(watchId); watchId = null; }
}

/* ---- pedidos ---- */
async function carregarPedidos() {
  if (!S.online || S.corrida) return;
  const { data } = await sb.from('corridas').select('*').eq('status', 'buscando').order('criado_em', { ascending: true }).limit(20);
  let lista = (data || []).filter((c) => !S.dispensados.has(c.id));
  avisarNovos(lista);
  if (S.pos) lista = lista.sort((a, b) => hav(S.pos, [a.origem_lat, a.origem_lng]) - hav(S.pos, [b.origem_lat, b.origem_lng]));
  S.pedidos = lista;
  if (S.tela === 'painel') render();
}
/** Com a aba escondida, mostra uma notificação do navegador (se o motorista permitiu). */
function avisarNovos(lista) {
  for (const c of lista) {
    if (S.vistos.has(c.id)) continue;
    S.vistos.add(c.id);
    folha.st.min = false; // pedido novo: abre o painel para o motorista ver
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      try { new Notification('Nova corrida', { body: `${brl(c.preco)} · ${c.origem_nome} → ${c.destino_nome}`, tag: 'corrida-' + c.id }); } catch (e) { /* ignora */ }
    }
  }
}
/* Mantém a tela acesa enquanto o motorista está online (o celular não "dorme" e o toque de chamada funciona). */
let travaTela = null;
async function manterTela() {
  try { if ('wakeLock' in navigator && !travaTela && !document.hidden) { travaTela = await navigator.wakeLock.request('screen'); travaTela.addEventListener('release', () => { travaTela = null; }); } } catch (e) { travaTela = null; }
}
function soltarTela() { try { if (travaTela) travaTela.release(); } catch (e) { /* ignora */ } travaTela = null; }
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !S.online) return;
  manterTela();
  carregarPedidos(); // ao voltar para o app, confere na hora se chegou pedido
});
function assinarPedidos() {
  pararPedidos();
  manterTela();
  canal = sb.channel('pedidos').on('postgres_changes', { event: '*', schema: 'public', table: 'corridas' }, () => carregarPedidos()).subscribe();
  poll = setInterval(carregarPedidos, 8000);
}
function pararPedidos() {
  soltarTela();
  if (canal) { sb.removeChannel(canal); canal = null; }
  if (poll) { clearInterval(poll); poll = null; }
}
function pararTudo() {
  pararGps(); pararPedidos(); S.nav = null; pintarNav();
  if (chat) { chat.parar(); chat = null; }
  if (tCalor) { clearInterval(tCalor); tCalor = null; }
  S.calor = [];
  if (canalMeu) { sb.removeChannel(canalMeu); canalMeu = null; }
}

/* ---- corrida ---- */
async function aceitar(id) {
  const c = S.pedidos.find((x) => x.id === id);
  if (c && c.passageiro_id === S.uid) return toast('Esta corrida foi pedida pela sua própria conta. Peça com outra conta para testar.', 6000);
  const { data, error } = await sb.rpc('aceitar_corrida', { p_id: id });
  if (error) return toast(msgErro(error));
  if (!data) {
    // Outro motorista foi mais rápido: tira o pedido da tela na hora.
    S.dispensados.add(id);
    S.pedidos = S.pedidos.filter((x) => x.id !== id);
    toast('Outro motorista aceitou primeiro. Continue online para o próximo pedido.', 5000);
    if (S.tela === 'painel') render();
    return carregarPedidos();
  }
  await carregarCorridaAtiva();
}

async function carregarCorridaAtiva() {
  const { data } = await sb.from('corridas').select('*').eq('motorista_id', S.uid)
    .in('status', ['aceita', 'chegou', 'em_andamento']).order('criado_em', { ascending: false }).limit(1);
  const c = data && data[0];
  if (!c) { S.corrida = null; return; }
  await definirCorrida(c);
  assinarMinha();
  ir('corrida');
}

async function definirCorrida(c) {
  const mudouStatus = !S.corrida || S.corrida.id !== c.id || S.corrida.status !== c.status;
  S.corrida = c;
  if (!S.passageiro || S.passageiroId !== c.passageiro_id) {
    const { data } = await sb.from('profiles').select('nome,foto_url').eq('id', c.passageiro_id).maybeSingle();
    S.passageiro = data; S.passageiroId = c.passageiro_id;
  }
  if (mudouStatus) {
    S.erroCodigo = '';
    const tok = ++S.tok;
    const de = c.status === 'em_andamento' ? [c.origem_lat, c.origem_lng] : (S.pos || [c.origem_lat, c.origem_lng]);
    const para = c.status === 'em_andamento' ? [c.destino_lat, c.destino_lng] : [c.origem_lat, c.origem_lng];
    rota(de, para).then((pts) => { if (tok === S.tok) { S.rotaPts = pts; desenhar(); } });
  }
}

function assinarMinha() {
  if (canalMeu) sb.removeChannel(canalMeu);
  canalMeu = sb.channel('minha-' + S.uid)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'corridas', filter: 'motorista_id=eq.' + S.uid }, async (p) => {
      if (S.corrida && p.new.id === S.corrida.id) { await definirCorrida(p.new); if (S.tela === 'corrida') render(); }
    })
    .subscribe();
  pararPedidos();
  poll = setInterval(async () => {
    if (!S.corrida) return;
    const { data } = await sb.from('corridas').select('*').eq('id', S.corrida.id).maybeSingle();
    if (data && (data.status !== S.corrida.status || data.motorista_id !== S.uid)) {
      if (data.motorista_id !== S.uid) { S.corrida = { ...data, status: 'cancelada' }; }
      else await definirCorrida(data);
      if (S.tela === 'corrida') render();
    }
  }, 5000);
}

async function rpcCorrida(nome) {
  const { error } = await sb.rpc(nome, { p_id: S.corrida.id });
  if (error) return toast(msgErro(error));
  const { data } = await sb.from('corridas').select('*').eq('id', S.corrida.id).maybeSingle();
  if (data && data.motorista_id === S.uid) await definirCorrida(data);
  else if (nome === 'cancelar_corrida') return voltarAoPainel();
  render();
}

async function iniciar() {
  const v = ($('#codeIn') || {}).value || '';
  if (v.trim().length !== 4) { S.erroCodigo = 'Digite o código de 4 dígitos do passageiro.'; return render(); }
  const { data, error } = await sb.rpc('iniciar_corrida', { p_id: S.corrida.id, p_codigo: v.trim() });
  if (error) return toast(msgErro(error));
  if (!data) { S.erroCodigo = 'Código incorreto. Peça de novo ao passageiro.'; return render(); }
  const { data: c } = await sb.from('corridas').select('*').eq('id', S.corrida.id).maybeSingle();
  if (c) await definirCorrida(c);
  render();
}

async function recebi() {
  if (S.estrelas && S.corrida && S.corrida.status === 'finalizada') await sb.rpc('avaliar_corrida', { p_id: S.corrida.id, p_nota: S.estrelas });
  voltarAoPainel();
}
async function voltarAoPainel() {
  if (canalMeu) { sb.removeChannel(canalMeu); canalMeu = null; }
  if (poll) { clearInterval(poll); poll = null; }
  S.corrida = null; S.passageiro = null; S.rotaPts = null; S.estrelas = 0;
  const { data } = await sb.from('motoristas').select('*').eq('id', S.uid).maybeSingle();
  if (data) S.mot = data;
  await carregarGanhos();
  if (S.online) { assinarPedidos(); await carregarPedidos(); }
  ir('painel');
}

async function carregarGanhos() {
  try {
    const { data, error } = await sb.rpc('meus_ganhos');
    if (!error && data) { S.ganhos = data; S.ganhosHoje = Number(data.hoje) || 0; return; }
  } catch (e) { /* v6.sql ainda não rodou: usa o cálculo simples abaixo */ }
  const inicio = new Date(); inicio.setHours(0, 0, 0, 0);
  const { data } = await sb.from('corridas').select('preco').eq('motorista_id', S.uid).eq('status', 'finalizada').gte('finalizada_em', inicio.toISOString());
  S.ganhosHoje = (data || []).reduce((s, c) => s + Number(c.preco), 0);
}

/* ---- perfil ---- */
async function abrirPerfil() {
  ir('perfil');
  const { data } = await sb.from('corridas').select('*').eq('motorista_id', S.uid).eq('status', 'finalizada').order('criado_em', { ascending: false }).limit(10);
  S.historico = data || [];
  if (S.tela === 'perfil') render();
}
async function salvarPerfil() {
  const nome = $('#pNome').value.trim(), tel = digits($('#pTel').value);
  if (nome.length < 3) return toast('Informe seu nome completo.');
  if (tel && tel.length < 10) return toast('Celular inválido.');
  const [a, b] = await Promise.all([
    sb.from('profiles').update({ nome }).eq('id', S.uid),
    sb.from('dados_privados').update({ telefone: tel || null }).eq('id', S.uid),
  ]);
  if (a.error || b.error) return toast('Não consegui salvar. Tente de novo.');
  S.perfil.nome = nome; S.privado = { ...S.privado, telefone: tel };
  toast('Perfil salvo.'); render();
}
async function trocarFoto(file) {
  try {
    const blob = await reduzirFoto(file);
    const path = `${S.uid}/avatar.jpg`;
    const { error } = await sb.storage.from('fotos').upload(path, blob, { upsert: true, contentType: 'image/jpeg' });
    if (error) throw error;
    const url = sb.storage.from('fotos').getPublicUrl(path).data.publicUrl + '?v=' + Date.now();
    const { error: e2 } = await sb.from('profiles').update({ foto_url: url }).eq('id', S.uid);
    if (e2) throw e2;
    S.perfil.foto_url = url; render();
  } catch (e) { toast('Não consegui enviar a foto: ' + msgErro(e)); }
}

/* ---- cadastro de motorista (veículo, documentos, cláusulas) ---- */
const PLACA_OK = /^[A-Z]{3}\d[A-Z0-9]\d{2}$/;

async function enviarOnboarding() {
  const modelo = $('#vModelo').value.trim(), cor = $('#vCor').value.trim(), ano = parseInt($('#vAno').value, 10);
  const placa = $('#vPlaca').value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const cnh = digits($('#cnhNum').value), cnhVal = $('#cnhVal').value, segVal = $('#segVal').value;
  const hoje = new Date().toISOString().slice(0, 10);
  if (!modelo || !cor) return setErro('Informe o modelo e a cor do carro.');
  if (!(ano >= 2000 && ano <= new Date().getFullYear() + 1)) return setErro('Ano do veículo inválido.');
  if (!PLACA_OK.test(placa)) return setErro('Placa inválida. Use o formato ABC1D23 ou ABC1234.');
  if (cnh.length < 9) return setErro('Número da CNH inválido.');
  if (!cnhVal || cnhVal < hoje) return setErro('A CNH precisa estar dentro da validade.');
  if (!$('#ear').checked) return setErro('A CNH precisa ter a observação EAR (atividade remunerada).');
  if (!segVal || segVal < hoje) return setErro('O seguro APP precisa estar dentro da validade.');
  for (const [k, n] of DOCS) if (!S.arquivos[k]) return setErro(`Envie o documento: ${n}.`);
  if (!$('#aceiteCl').checked) return setErro('Para continuar, aceite as Cláusulas do Motorista Parceiro.');

  const b = $('#bEnviar'); b.disabled = true; b.textContent = 'Enviando…'; setErro('');
  try {
    const caminhos = {};
    for (const [k] of DOCS) {
      const f = S.arquivos[k];
      const ext = (f.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
      const path = `${S.uid}/${k}.${ext}`;
      const { error } = await sb.storage.from('documentos').upload(path, f, { upsert: true, contentType: f.type || undefined });
      if (error) throw error;
      caminhos[k] = path;
    }
    let r = await sb.from('motoristas').upsert({ id: S.uid, veiculo_modelo: modelo, veiculo_cor: cor, veiculo_ano: ano, placa });
    if (r.error) throw r.error.code === '23505' ? new Error('Essa placa já está cadastrada.') : r.error;
    r = await sb.from('motoristas_docs').upsert({
      id: S.uid, cnh_numero: cnh, cnh_validade: cnhVal, cnh_ear: true, seguro_app_validade: segVal,
      doc_cnh: caminhos.cnh, doc_crlv: caminhos.crlv, doc_seguro: caminhos.seguro, doc_antecedentes: caminhos.antecedentes, doc_selfie: caminhos.selfie,
    });
    if (r.error) throw r.error;
    r = await sb.rpc('aceitar_clausulas_motorista', { p_versao: VERSAO_TERMOS });
    if (r.error) throw r.error;
    S.arquivos = {};
    await iniciarSessao(true);
  } catch (e) {
    setErro('Não foi possível enviar: ' + msgErro(e));
    b.disabled = false; b.textContent = 'Enviar para análise';
  }
}

/* ---- login / cadastro ---- */
function setErro(msg) {
  const el = $('#erro');
  if (el) { el.textContent = msg; el.hidden = !msg; }
}
const msgCad = (e) => (/CPF|senha|nome/i.test(e.message || '') && !/function|schema|permission/i.test(e.message || '')) ? e.message : msgAuth(e);
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

async function fazerLogin() {
  const ident = $('#ident').value.trim(), senha = $('#senha').value;
  if (!ident || !senha) return setErro('Preencha CPF ou e-mail e a senha.');
  const b = $('#bEnviar'); b.disabled = true; setErro('');
  try {
    let email = ident;
    if (!ident.includes('@')) {
      if (!isValidCpf(ident)) throw new Error('CPF inválido.');
      email = digits(ident) + '@cpf.rotajusta.app';   // nada de consultar o banco: não revela se o CPF existe
    }
    const { error } = await sb.auth.signInWithPassword({ email, password: senha });
    if (error) throw new Error(msgAuth(error, 'login'));
  } catch (e) { setErro(msgErro(e)); b.disabled = false; }
}

async function fazerCadastro() {
  const nome = $('#nome').value.trim(), cpf = $('#cpf').value, tel = digits($('#tel').value);
  const senha = $('#senha').value;
  if (nome.split(/\s+/).length < 2 || nome.length < 5) return setErro('Informe seu nome completo.');
  if (!isValidCpf(cpf)) return setErro('CPF inválido. Confira os números.');
  if (tel.length < 10) return setErro('Informe o celular com DDD.');
  if (senha.length < 8) return setErro('A senha precisa ter pelo menos 8 caracteres.');
  if (!$('#aceite').checked) return setErro('Para criar a conta, aceite os Termos de Uso e a Política de Privacidade.');
  const b = $('#bEnviar'); b.disabled = true; setErro('');
  const r = await sb.rpc('cadastrar_conta', { p_cpf: digits(cpf), p_senha: senha, p_nome: nome, p_telefone: tel, p_role: 'motorista', p_termos: VERSAO_TERMOS });
  if (r.error) { setErro(msgCad(r.error)); b.disabled = false; return; }
  if (typeof r.data === 'string' && r.data !== 'ok') { setErro(r.data); b.disabled = false; return; }
  // conta criada: entra direto (o "e-mail" interno é o CPF)
  const { error } = await sb.auth.signInWithPassword({ email: digits(cpf) + '@cpf.rotajusta.app', password: senha });
  if (error) { setErro(msgAuth(error, 'login')); b.disabled = false; }
}

/* ---- início ---- */
async function iniciarSessao(forcar = false) {
  if (iniciando && !forcar) return;
  iniciando = true;
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { S.tela = 'auth'; return render(); }
    S.uid = session.user.id;
    const { data: perfil } = await sb.from('profiles').select('*').eq('id', S.uid).maybeSingle();
    if (!perfil) { await sb.auth.signOut(); return toast('Conta não encontrada.'); }
    if (perfil.role !== 'motorista' && perfil.role !== 'admin') {
      await sb.auth.signOut();
      S.aba = 'login'; S.tela = 'auth'; render();
      return toast('Esta conta é de passageiro. Use o app do passageiro.');
    }
    S.perfil = perfil;
    const [{ data: priv }, { data: mot }, { data: docs }] = await Promise.all([
      sb.from('dados_privados').select('*').eq('id', S.uid).maybeSingle(),
      sb.from('motoristas').select('*').eq('id', S.uid).maybeSingle(),
      sb.from('motoristas_docs').select('*').eq('id', S.uid).maybeSingle(),
    ]);
    S.privado = priv; S.mot = mot; S.docs = docs;
    if (!mot) return ir('onboarding');
    if (mot.status !== 'aprovado') return ir('pendente');
    S.online = !!mot.online;
    if (chat) chat.parar();
    chat = criarChat({
      sb, uid: S.uid,
      rapidas: ['Estou chegando', 'Cheguei, estou na frente', 'Pode me enviar o ponto exato?'],
      aoNova: (m) => { toast((S.passageiro ? S.passageiro.nome.split(' ')[0] : 'Passageiro') + ': ' + String(m.texto).slice(0, 80), 6000); aviso(); pintarBtnChat(); },
      aoAtualizar: () => { if (S.tela === 'chat') chat.pintarLista(); pintarBtnChat(); },
    });
    if (estadoPush() === 'ativo') ativarPush(sb, true);
    if (tCalor) clearInterval(tCalor);
    tCalor = setInterval(carregarCalor, 60000);
    await carregarGanhos();
    await carregarCorridaAtiva();
    if (S.online || S.corrida) iniciarGps();   // com corrida em andamento o GPS também precisa ligar (navegação)
    if (S.corrida) return;
    if (S.online) { assinarPedidos(); await carregarPedidos(); }
    ir('painel');
  } finally {
    iniciando = false;
  }
}

if (sb) carregarConfig(sb);
ouvir(sheet, acao);
ouvir(pbtn, acao);
sheet.addEventListener('submit', (e) => {
  e.preventDefault();
  if (e.target.id === 'fLogin') fazerLogin();
  if (e.target.id === 'fCad') fazerCadastro();
  if (e.target.id === 'fOnb') enviarOnboarding();
});
sheet.addEventListener('input', (e) => {
  if (e.target.id === 'cpf') e.target.value = formatCpf(e.target.value);
  if (['tel', 'pTel'].includes(e.target.id)) e.target.value = formatTel(e.target.value);
});
sheet.addEventListener('change', (e) => {
  const t = e.target;
  if (t.id === 'foto' && t.files[0]) trocarFoto(t.files[0]);
  if (t.dataset && t.dataset.doc && t.files[0]) {
    S.arquivos[t.dataset.doc] = t.files[0];
    const box = t.closest('.filefield');
    box.classList.add('ok');
    const nome = box.querySelector('[data-nome]');
    if (nome) nome.textContent = t.files[0].name;
  }
});
sheet.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.id === 'chatTxt') { e.preventDefault(); acao('chat-enviar', {}); }
  if (e.key === 'Enter' && e.target.id === 'codeIn') { e.preventDefault(); iniciar(); }
});

(async function boot() {
  render();
  if (!configured || !sb) { S.tela = 'setup'; return render(); }
  sb.auth.onAuthStateChange((ev, session) => {
    if (ev === 'SIGNED_OUT') setTimeout(() => { pararTudo(); S.uid = null; S.perfil = null; S.mot = null; S.corrida = null; S.online = false; S.aba = 'login'; S.tela = 'auth'; render(); }, 0);
    else if (ev === 'SIGNED_IN' && session && session.user.id !== S.uid) setTimeout(() => iniciarSessao(), 0);
  });
  await iniciarSessao();
})();
