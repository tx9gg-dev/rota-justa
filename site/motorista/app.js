import { sb, configured } from '../shared/supabase.js';
import { CENTER, VERSAO_TERMOS } from '../shared/config.js';
import { carregarConfig } from '../shared/tema.js';
import { msgAuth, $, esc, brl, km1, toast, avatar, fmtData, ouvir, reduzirFoto, LOGO } from '../shared/ui.js';
import { isValidCpf, formatCpf, formatTel, digits, maskCpf } from '../shared/cpf.js';
import { hav } from '../shared/pricing.js';
import { rotaRuas } from '../shared/geo.js';
import { iniciarAudio, tocarChamada, pararChamada, estadoAudio, emMudo, alternarMudo } from '../shared/som.js';
import { criarMapa, limpar, ponto, destino as pinoDestino, linha, enquadrar, moverCarro, removerCarro, seguir } from '../shared/map.js';
import { obterRotaDetalhada, passoAtual, resumoRota } from '../shared/nav-runtime.js';
import { projetar } from '../shared/nav.js';
import { falar, calarVoz, manterTela } from '../shared/voz.js';
import { lerPrefs, salvarPref } from '../shared/prefs.js';
import { htmlAuth, campoSenha } from '../shared/auth-ui.js';
import { IC } from '../shared/icones.js';
import { lerAparencia, definirAparencia } from '../shared/tema.js';

const sheet = $('#sheet');
const pbtn = $('#pbtn');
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
  online: false, pos: null, rumo: null, pedidos: [], corrida: null, passageiro: null,
  rotaPts: null, navAtiva: false, navRota: null, navPasso: 0, navAlvo: null, navCarregando: false, navForaDesde: 0, navUltimoAviso: -1, prefs: lerPrefs(), tok: 0, estrelas: 0, dispensados: new Set(), vistos: new Set(), erroCodigo: '', ganhosHoje: 0, historico: [], arquivos: {},
};
const mp = criarMapa($('#map'));
let canal = null, canalMeu = null, poll = null, watchId = null, ultimoEnvio = 0, iniciando = false;
const msgErro = (e) => (e && e.message) || 'Algo deu errado. Tente de novo.';
const primeiroNome = () => ((S.perfil && S.perfil.nome) || '').split(' ')[0] || '';

/* ------------------------------------------------------------------ telas */
const TELAS = {
  boot: { full: true, html: () => `<div class="authhead">${LOGO}<h1>Rota Justa</h1><p>Carregando…</p></div>` },
  setup: {
    full: true,
    html: () => `<div class="authhead">${LOGO}<h1>Falta configurar</h1></div>
      <div class="note">Abra <b>site/shared/config.js</b> e cole o endereço (URL) e a chave <b>anon</b> do seu projeto Supabase. O passo a passo está no README.</div>`,
  },
  auth: {
    full: true,
    html: () => htmlAuth({ papel: 'motorista', aba: S.aba, formulario: S.aba === 'cadastro' ? formCadastro() : formLogin() }),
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
  perfil: { full: true, html: htmlPerfil },
};

function formLogin() {
  return `<form id="fLogin" novalidate>
    <label class="field"><span>CPF</span><input id="ident" autocomplete="username" autocapitalize="none"></label>
    ${campoSenha('Senha', 'current-password')}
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
    ${campoSenha('Senha (mínimo 8 caracteres)', 'new-password')}
    <label class="check"><input type="checkbox" id="aceite"><span>Li e aceito os <a href="../termos/passageiro.html" target="_blank" rel="noopener">Termos de Uso</a> e a <a href="../termos/privacidade.html" target="_blank" rel="noopener">Política de Privacidade</a>. As cláusulas do motorista vêm no próximo passo.</span></label>
    <div class="err" id="erro" hidden></div>
    <button class="btn teal" type="submit" id="bEnviar">Criar minha conta</button>
  </form>`;
}

function cabecalho() {
  const m = S.mot;
  return `<div class="driver">${avatar(S.perfil, 46)}<div style="flex:1;min-width:0"><b>${esc(S.perfil.nome)}</b><small>${esc(m.veiculo_modelo)} ${esc(String(m.veiculo_cor).toLowerCase())} · ${esc(m.placa)}</small></div>
    <button class="sino" data-act="mudo" aria-label="${emMudo() ? 'Ativar som' : 'Silenciar'}">${emMudo() ? IC.sinoOff : IC.sino}</button></div>
    <button class="online-btn ${S.online ? 'on' : ''}" data-act="online" aria-pressed="${S.online}"><i></i><span>${S.online ? 'Você está online' : 'Ficar online'}</span><small>${S.online ? 'Toque para parar de receber pedidos' : 'Toque para começar a receber pedidos'}</small></button>
    <div class="stats quatro"><div><small>Hoje</small><b>${brl(S.ganhosHoje)}</b></div><div><small>Semana</small><b>${brl(S.ganhosSemana || 0)}</b></div><div><small>Corridas</small><b>${m.total_corridas}</b></div><div><small>Nota</small><b>${Number(m.nota_media).toFixed(1).replace('.', ',')}</b></div></div>`;
}

function htmlPainel() {
  let corpo;
  if (!S.online) {
    corpo = `<div class="vazio">${IC.carro}<h2>Você está offline</h2><p class="hint">Ligue o botão acima para começar a receber pedidos. Vamos usar a sua localização enquanto você estiver online.</p></div>`;
  } else if (!S.pedidos.length) {
    corpo = '<div class="radar"><i></i><i></i><i></i></div><h2 style="text-align:center">Aguardando pedidos…</h2><p class="hint" style="text-align:center">Mantenha o app aberto. Você será avisado com som.</p>';
  } else {
    corpo = `${estadoAudio() !== 'running' && !emMudo() ? '<div class="note">Toque em qualquer lugar da tela para ativar o toque de chamada.</div>' : ''}<h4>Pedidos perto de você</h4>${S.pedidos.map((c) => {
      const dist = S.pos ? hav(S.pos, [c.origem_lat, c.origem_lng]) * 1.3 : null;
      return `<article class="req oferta"><div class="of-topo"><div class="big">${brl(c.preco)}</div><div class="of-chips">${dist != null ? `<span class="pill">${IC.navegar} ${km1(dist.toFixed(1))} km até o embarque</span>` : ''}${c.distancia_km ? `<span class="pill">${km1(Number(c.distancia_km).toFixed(1))} km de corrida</span>` : ''}</div></div>
        <div class="trip-rota"><i class="o"></i><i class="d"></i><u></u><p><small>Embarque</small><b>${esc(c.origem_nome)}</b></p><p><small>Destino</small><b>${esc(c.destino_nome)}${c.cidade_destino ? ' (' + esc(c.cidade_destino) + ')' : ''}</b></p></div>
        <p class="hint" style="margin:6px 0 10px"><b>Pagamento:</b> ${PAG[c.pagamento]}, direto com você${c.dividida ? ' · carro dividido' : ''}</p>
        <button class="btn" data-act="aceitar" data-id="${esc(c.id)}">Aceitar corrida</button>
        <button class="ghostbtn" data-act="dispensar" data-id="${esc(c.id)}">Agora não</button></article>`;
    }).join('')}`;
  }
  return cabecalho() + corpo;
}

function painelNavegacao() {
  if (!S.navAtiva) return `<div class="nav-start"><div><b>GPS integrado ao Rota Justa</b><small>Orientações na tela e por voz, sem abrir outro aplicativo</small></div><button class="btn teal" data-act="nav-start" ${S.navCarregando?'disabled':''}>${S.navCarregando?'Calculando…':'Iniciar navegação'}</button></div>`;
  const r=resumoRota(S.navRota,S.navPasso,S.pos);
  return `<section class="nav-guidance"><div class="nav-kicker">PRÓXIMA ORIENTAÇÃO</div><b class="nav-turn">${esc(r.instrucao)}</b><div class="nav-road">${esc(r.rua||'Siga pela rota')}</div><div class="nav-meta"><span>${esc(r.distancia)}</span><span>${Math.max(1,Math.ceil((S.navRota?.duracao||0)/60))} min estimados</span></div><div class="nav-actions"><button class="ghostbtn" data-act="nav-recenter">Centralizar</button><button class="ghostbtn" data-act="nav-stop">Encerrar GPS</button></div></section>`;
}

function htmlCorrida() {
  const c = S.corrida;
  const p = S.passageiro;
  const quem = `<div class="driver">${avatar(p, 52)}<div><b>${esc(p ? p.nome : 'Passageiro')}</b><small>${esc(c.origem_nome)} → ${esc(c.destino_nome)}</small></div></div>`;
  const valor = `<p class="paga-direto">Valor travado <b>${brl(c.preco)}</b> · ${PAG[c.pagamento]}, direto com você${c.dividida ? ' · carro dividido' : ''}.</p>`;
  const ETAPAS = [['aceita', 'Ir ao embarque'], ['chegou', 'Código'], ['em_andamento', 'Em viagem']];
  const ei = ETAPAS.findIndex((e) => e[0] === c.status);
  const etapas = ei < 0 ? '' : `<ol class="passos" aria-label="Etapas">${ETAPAS.map(([k, n], k2) => `<li class="${k2 < ei ? 'ok' : k2 === ei ? 'on' : ''}"><i></i><span>${n}</span></li>`).join('')}</ol>`;
  if (c.status === 'aceita') {
    return `${etapas}${quem}<h2>Vá até o embarque</h2>${valor}${painelNavegacao()}
      <button class="btn" data-act="cheguei">Cheguei no embarque</button>
      <button class="ghostbtn" data-act="desistir">Desistir da corrida</button>`;
  }
  if (c.status === 'chegou') {
    return `${etapas}${quem}<h2>Peça o código ao passageiro</h2>
      <p class="hint">Confira a foto e o nome. O passageiro vê um código de 4 dígitos no app dele.</p>
      <input class="codein" id="codeIn" maxlength="4" inputmode="numeric" placeholder="0000" autocomplete="off">
      ${S.erroCodigo ? `<div class="err">${esc(S.erroCodigo)}</div>` : ''}
      <button class="btn" data-act="iniciar">Iniciar corrida</button>
      <button class="ghostbtn" data-act="desistir">Desistir da corrida</button>`;
  }
  if (c.status === 'em_andamento') {
    return `${etapas}${quem}<h2>Corrida em andamento</h2>${valor}${painelNavegacao()}
      <button class="btn" data-act="finalizar">Finalizar corrida</button>`;
  }
  if (c.status === 'finalizada') {
    return `<h2>Corrida finalizada</h2>
      <div class="price"><span>Receber de ${esc(p ? p.nome.split(' ')[0] : 'passageiro')} em ${PAG[c.pagamento]}</span><strong>${brl(c.preco)}</strong><small>Igual ao valor que o passageiro viu.</small></div>
      <p class="hint">Avalie o passageiro:</p>
      <div class="stars">${[1, 2, 3, 4, 5].map((n) => `<button class="${S.estrelas >= n ? 'on' : ''}" data-act="estrela" data-v="${n}">★</button>`).join('')}</div>
      <button class="btn teal" data-act="recebi">Recebi</button>`;
  }
  return `<h2>Corrida cancelada</h2><p class="hint">O passageiro cancelou a corrida.</p><button class="btn teal" data-act="recebi">Voltar</button>`;
}

const htmlAparencia = () => `<div class="seg tres" role="group" aria-label="Aparência do app">${[['auto', 'Automático', IC.auto], ['claro', 'Claro', IC.sol], ['escuro', 'Escuro', IC.lua]].map(([v, n, ic]) => `<button class="${lerAparencia() === v ? 'on' : ''}" data-act="aparencia" data-v="${v}" aria-pressed="${lerAparencia() === v}"><i>${ic}</i>${n}</button>`).join('')}</div>
  <p class="hint">Automático segue o modo claro/escuro do seu celular. Bom para dirigir à noite.</p>`;
function htmlPerfil() {
  const m = S.mot, d = S.docs || {}, v = S.privado || {};
  const hoje = new Date().toISOString().slice(0, 10);
  const venc = (data) => (data && data < hoje ? '<b style="color:var(--al-fg)">Vencido</b>' : data ? `<b>Até ${data.split('-').reverse().join('/')}</b>` : '<b>—</b>');
  return `<button class="back" data-act="perfil-voltar">‹ Voltar</button><h2>Meu perfil</h2>
    <div class="pf">${avatar(S.perfil, 88)}<label class="up">${S.perfil.foto_url ? 'Trocar foto' : 'Adicionar foto'}<input type="file" accept="image/*" id="foto" hidden></label></div>
    <label class="field"><span>Nome</span><input id="pNome" value="${esc(S.perfil.nome)}"></label>
    <label class="field"><span>CPF</span><input value="${esc(maskCpf(v.cpf))}" disabled></label>
    <label class="field"><span>Celular</span><input id="pTel" inputmode="tel" value="${esc(formatTel(v.telefone))}"></label>
    <button class="btn teal" data-act="salvar-perfil">Salvar</button>
    <h4>Veículo</h4>
    <div class="docs"><div>${esc(m.veiculo_modelo)} ${esc(m.veiculo_cor)}<b>${esc(m.placa)}</b></div></div>
    <p class="hint">Para trocar de veículo, fale com o suporte (precisa de nova aprovação).</p>
    <h4>Aparência</h4>
    ${htmlAparencia()}
    <h4>Preferências do aplicativo</h4>
    <div class="pref-list">
      ${[['som','Sons de novos pedidos'],['voz','Orientação por voz'],['nav_auto','Anunciar novas manobras automaticamente'],['manter_tela','Manter tela ligada durante navegação'],['vibrar','Vibração em avisos (quando suportada)']].map(([k,n])=>`<label class="pref-row"><span>${n}</span><input type="checkbox" data-pref="${k}" ${S.prefs[k]?'checked':''}></label>`).join('')}
    </div>
    <h4>Documentos</h4>
    <div class="docs"><div>CNH${venc(d.cnh_validade)}</div><div>Seguro APP${venc(d.seguro_app_validade)}</div></div>
    <h4>Histórico de corridas</h4>
    ${S.historico.length ? `<div class="list">${S.historico.map((h) => `<div class="row"><span><b>${esc(h.destino_nome)}</b><small>${fmtData(h.criado_em)} · ${PAG[h.pagamento]}</small></span><em>${brl(h.preco)}</em></div>`).join('')}</div>` : '<p class="hint">Suas corridas aparecem aqui.</p>'}
    <a class="linkbtn" href="../termos/motorista.html" target="_blank" rel="noopener">Ver as cláusulas do motorista</a>
    <button class="ghostbtn" data-act="sair">Sair da conta</button>`;
}

/* ------------------------------------------------------------------ mapa */
function desenhar() {
  if (!mp) return;
  limpar(mp);
  const c = S.corrida;
  if (S.tela === 'corrida' && c) {
    const o = [c.origem_lat, c.origem_lng], d = [c.destino_lat, c.destino_lng];
    ponto(mp, o);
    pinoDestino(mp, d, c.destino_nome);
    const rotaVisivel = S.navAtiva && S.navRota ? S.navRota.pontos : S.rotaPts;
    linha(mp, rotaVisivel);
    if (S.pos) { moverCarro(mp, S.pos, S.rumo); if (S.navAtiva) seguir(mp, S.pos, {zoom:17,forcar:true}); }
    enquadrar(mp, S.pos ? [S.pos, o, d] : [o, d], { chave: `r|${c.id}|${c.status}` });
  } else {
    if (S.pos) { moverCarro(mp, S.pos); enquadrar(mp, [S.pos], { chave: 'p|' + (S.online ? 1 : 0) }); }
    else { removerCarro(mp); enquadrar(mp, [CENTER], { chave: 'centro' }); }
    S.pedidos.forEach((p) => ponto(mp, [p.origem_lat, p.origem_lng], { raio: 7 }));
  }
}

/* ------------------------------------------------------------------ fluxo */
function render() {
  pbtn.hidden = !S.perfil;
  if (S.perfil) pbtn.innerHTML = avatar(S.perfil, 40);
  const t = TELAS[S.tela] || TELAS.boot;
  sheet.className = 'sheet' + (t.full ? ' full' : '');
  sheet.innerHTML = t.html();
  desenhar();
  atualizarSom();
}
function ir(t) { S.tela = t; render(); }

/** Toca a chamada enquanto houver pedido esperando e o motorista estiver livre. */
function atualizarSom() {
  const temPedido = S.online && S.prefs.som && !S.corrida && S.pedidos.length > 0;
  if (temPedido && !emMudo()) tocarChamada();
  else pararChamada();
}

async function acao(a, d) {
  switch (a) {
    case 'aparencia': definirAparencia(d.v); render(); break;
    case 'aba': S.aba = d.v; ir('auth'); break;
    case 'sair': pararTudo(); await sb.auth.signOut(); break;
    case 'atualizar': iniciarSessao(true); break;
    case 'perfil': S.tela === 'perfil' ? voltarDoPerfil() : abrirPerfil(); break;
    case 'perfil-voltar': voltarDoPerfil(); break;
    case 'online': iniciarAudio(); alternarOnline(); break;
    case 'mudo': iniciarAudio(); alternarMudo(); render(); break;
    case 'dispensar': S.dispensados.add(d.id); S.pedidos = S.pedidos.filter((c) => c.id !== d.id); render(); break;
    case 'aceitar': iniciarAudio(); pararChamada(); aceitar(d.id); break;
    case 'cheguei': pararNavegacao(); await rpcCorrida('motorista_chegou'); break;
    case 'nav-start': await iniciarNavegacao(); break;
    case 'nav-stop': pararNavegacao(); render(); break;
    case 'nav-recenter': if(S.pos) seguir(mp,S.pos,{zoom:17,forcar:true}); break;
    case 'iniciar': iniciar(); break;
    case 'finalizar': await rpcCorrida('finalizar_corrida'); break;
    case 'desistir': if (confirm('Desistir desta corrida? Ela volta para a fila.')) { await rpcCorrida('cancelar_corrida'); } break;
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

async function iniciarNavegacao() {
  const c=S.corrida; if(!c) return;
  if(!S.pos) return toast('Aguardando localização GPS. Ative a localização do celular.');
  const alvo=c.status==='aceita'?[+c.origem_lat,+c.origem_lng]:[+c.destino_lat,+c.destino_lng];
  S.navCarregando=true; render();
  try {
    const rota=await obterRotaDetalhada(S.pos,alvo);
    S.navRota=rota; S.navAlvo=alvo; S.navPasso=0; S.navAtiva=true; S.navUltimoAviso=-1; S.navForaDesde=0;
    manterTela(true); render(); anunciarPasso(true);
  } catch(e) { toast('Não consegui calcular a rota agora. Confira a internet e tente novamente.'); }
  finally { S.navCarregando=false; if(S.tela==='corrida')render(); }
}
function pararNavegacao() { S.navAtiva=false; S.navRota=null; S.navAlvo=null; S.navPasso=0; S.navCarregando=false; calarVoz(); manterTela(false); }
function anunciarPasso(forcar=false) {
  if(!S.navRota)return;
  const r=resumoRota(S.navRota,S.navPasso,S.pos);
  if(forcar||S.navUltimoAviso!==S.navPasso){ const primeira=S.navUltimoAviso===-1; S.navUltimoAviso=S.navPasso; if(primeira||S.prefs.nav_auto) falar(`${r.instrucao}. ${r.rua}. Em ${r.distancia}.`); }
}
async function atualizarNavegacao() {
  if(!S.navAtiva||!S.navRota||!S.pos)return;
  const proj=projetar(S.pos,S.navRota.geometria);
  if(proj && proj.dist>85 && Date.now()-S.navForaDesde>12000) {
    S.navForaDesde=Date.now();
    try { const atual=await obterRotaDetalhada(S.pos,S.navAlvo); S.navRota=atual; S.navPasso=0; anunciarPasso(true); if(S.tela==='corrida')render(); } catch(e) { /* mantém rota anterior se o serviço falhar */ }
    return;
  }
  const novo=passoAtual(S.pos,S.navRota,S.navPasso);
  if(novo!==S.navPasso){S.navPasso=novo;anunciarPasso();if(S.tela==='corrida')render();}
  const fim=S.navRota.passos[S.navRota.passos.length-1]?.coord;
  if(fim && Math.hypot(S.pos[0]-fim[0],S.pos[1]-fim[1])<0.00015){ pararNavegacao(); toast('Você chegou ao destino.'); if(S.tela==='corrida')render(); }
}

let semRumoNoBanco = false;   // vira true se o banco ainda não tem as colunas do v6.sql
function enviarPosicao(vel) {
  const base = { lat: S.pos[0], lng: S.pos[1], loc_atualizada_em: new Date().toISOString() };
  if (semRumoNoBanco) { sb.from('motoristas').update(base).eq('id', S.uid).then(() => {}); return; }
  const extra = {};
  if (Number.isFinite(S.rumo)) extra.rumo = Math.round(((S.rumo % 360) + 360) % 360) % 360;
  if (vel != null) extra.vel_kmh = Math.min(300, vel);
  Promise.resolve(sb.from('motoristas').update({ ...base, ...extra }).eq('id', S.uid)).then((r) => {
    if (r && r.error) { semRumoNoBanco = true; sb.from('motoristas').update(base).eq('id', S.uid).then(() => {}); }   // sem o v6.sql: manda só a posição
  });
}
function iniciarGps() {
  if (watchId != null || !navigator.geolocation) return;
  watchId = navigator.geolocation.watchPosition(
    (g) => {
      S.pos = [g.coords.latitude, g.coords.longitude];
      if (Number.isFinite(g.coords.heading)) S.rumo = g.coords.heading;
      const vel = Number.isFinite(g.coords.speed) && g.coords.speed >= 0 ? Math.round(g.coords.speed * 3.6) : null;
      const agora = Date.now();
      if (agora - ultimoEnvio > (S.corrida ? 3000 : 5000) && S.online) {   // na corrida o passageiro vê o carro mais fluido
        ultimoEnvio = agora;
        enviarPosicao(vel);
      }
      if (S.navAtiva) atualizarNavegacao();
      if (S.tela === 'corrida' || S.tela === 'painel') desenhar();
    },
    () => {}, { enableHighAccuracy: true, maximumAge: 4000 });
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
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      try { new Notification('Nova corrida', { body: `${brl(c.preco)} · ${c.origem_nome} → ${c.destino_nome}`, tag: 'corrida-' + c.id }); } catch (e) { /* ignora */ }
    }
  }
}
function assinarPedidos() {
  pararPedidos();
  canal = sb.channel('pedidos').on('postgres_changes', { event: '*', schema: 'public', table: 'corridas' }, () => carregarPedidos()).subscribe();
  poll = setInterval(carregarPedidos, 8000);
}
function pararPedidos() {
  if (canal) { sb.removeChannel(canal); canal = null; }
  if (poll) { clearInterval(poll); poll = null; }
}
function pararTudo() {
  pararNavegacao();
  pararGps(); pararPedidos();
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
  if (mudouStatus && S.navAtiva) pararNavegacao();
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
    const tentar = (n) => rotaRuas(de, para).then((r) => {
      if (tok !== S.tok) return;
      if (!r.reta) { S.rotaPts = r.pts; desenhar(); }                                   // só caminho por ruas; nunca uma reta
      else if (n < 3) setTimeout(() => tentar(n + 1), [4000, 10000, 20000][n]);
    });
    tentar(0);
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
  pararNavegacao(); S.corrida = null; S.passageiro = null; S.rotaPts = null; S.estrelas = 0;
  const { data } = await sb.from('motoristas').select('*').eq('id', S.uid).maybeSingle();
  if (data) S.mot = data;
  await carregarGanhos();
  if (S.online) { assinarPedidos(); await carregarPedidos(); }
  ir('painel');
}

async function carregarGanhos() {
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const semana = new Date(hoje); semana.setDate(semana.getDate() - 6);
  const { data } = await sb.from('corridas').select('preco,finalizada_em').eq('motorista_id', S.uid).eq('status', 'finalizada').gte('finalizada_em', semana.toISOString());
  const lista = data || [];
  S.ganhosSemana = lista.reduce((t, c) => t + Number(c.preco), 0);
  S.ganhosHoje = lista.filter((c) => !c.finalizada_em || new Date(c.finalizada_em) >= hoje).reduce((t, c) => t + Number(c.preco), 0);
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
    await carregarGanhos();
    await carregarCorridaAtiva();
    if (S.corrida) return;
    if (S.online) { iniciarGps(); assinarPedidos(); await carregarPedidos(); }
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
  if (t.dataset && t.dataset.pref) { S.prefs = salvarPref(t.dataset.pref, t.checked); manterTela(S.navAtiva && !!S.prefs.manter_tela); atualizarSom(); toast('Preferência salva neste aparelho.'); }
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
