import { sb, configured } from '../shared/supabase.js';
import { CENTER, CIDADE_BASE, VERSAO_TERMOS, ESTILOS } from '../shared/config.js';
import { marcaGrande, confirmar, msgAuth, msgAmigavel, $, esc, brl, km1, toast, avatar, fmtData, ouvir, reduzirFoto, LOGO } from '../shared/ui.js';
import { isValidCpf, formatCpf, formatTel, digits, maskCpf } from '../shared/cpf.js';
import { TARIFAS_PADRAO, LOCAL, calcularPreco, hav } from '../shared/pricing.js';
import { mostrarIntro } from '../shared/intro.js';
import { iniciarAudio, aviso, emMudo, alternarMudo, avisoChegou, vibracaoLigada, setVibracao } from '../shared/som.js';
import { buscarEndereco, buscarLugares, buscarNaCidade, reverso, rota, setBaseEnderecos } from '../shared/geo.js';
import { carregarConfig, configLocal, lerModo, setModo, lerFonte, setFonte } from '../shared/tema.js';
import { criarMapa, limpar, ponto, destino as pinoDestino, linha, enquadrar, moverCarro, removerCarro, numerado, frota } from '../shared/map.js';
import { rotaPassos, fmtMin, fmtDist, restante } from '../shared/nav.js';
import { criarChat } from '../shared/chat.js';
import { estadoPush, ativarPush, desativarPush, textoPush, testarAviso } from '../shared/push.js';
import { ic, setaNav } from '../shared/icones.js';
import { htmlExcluir, excluirConta } from '../shared/excluir.js';

const sheet = $('#sheet');
const pbtn = $('#pbtn');
const PAG = { pix: 'Pix', debito: 'Débito', credito: 'Crédito', dinheiro: 'Dinheiro' };
// O embarque começa VAZIO: a pessoa escolhe (favorito, endereço, mapa ou "Minha localização"). Nada é preenchido sozinho.
const ORIGEM_VAZIA = { nome: '', lat: CENTER[0], lng: CENTER[1], semGps: true };
const ORIGEM_PADRAO = { nome: 'Centro de ' + CIDADE_BASE, lat: CENTER[0], lng: CENTER[1] };

/* preferências do aparelho (Ajustes) */
const PREF_PADRAO = { pay: 'pix', carros: true };
function lerPref() {
  try { return { ...PREF_PADRAO, ...JSON.parse(localStorage.getItem('rj-pref') || '{}'), hub: true }; } catch (e) { return { ...PREF_PADRAO, hub: true }; }
}
function salvarPref() { try { localStorage.setItem('rj-pref', JSON.stringify(S.pref)); } catch (e) { /* sem armazenamento */ } }
const iconeFav = (r) => { const t = String(r).toLowerCase(); return ic(/casa|lar/.test(t) ? 'casa' : /trabalho|servi|empresa/.test(t) ? 'maleta' : /escola|facul|estudo/.test(t) ? 'capelo' : 'estrela'); };

const S = {
  pref: lerPref(), frota: [], nOnline: null, favs: [], recentes: [], favRot: '', bFav: { msg: '', itens: [] },
  eta: null, etaRef: null, motLugar: '', motLugarRef: null,
  outra: false, paraNome: '', compartilhando: false, denMotivo: 'comportamento', denBloq: true, denMsg: '', nBloq: 0,
  tela: 'boot', aba: 'login', uid: null, perfil: null, privado: null, tarifas: TARIFAS_PADRAO,
  origem: { ...ORIGEM_VAZIA }, destPendente: null, voltarOrigem: 'home', aba2: 'destino', bDest: { msg: '', itens: [] }, cfg: configLocal(),
  cidade: null, destino: null, orc: null, dividida: false, pay: lerPref().pay,
  bOutro: { msg: '', itens: [] }, bRua: { msg: '', itens: [] }, bOrigem: { msg: '', itens: [] },
  rotaPts: null, corrida: null, codigo: null, mot: null, motPerfil: null,
  estrelas: 0, gorjeta: 0, sos: false, historico: [], recibo: null, tok: 0,
};
const mp = criarMapa($('#map'), aoClicarMapa);
let canal = null, canalMot = null, poll = null, iniciando = false, tFrota = null, chat = null;

const tarifaDe = (cidade) => (cidade && S.tarifas[cidade]) || null;
const primeiroNome = () => ((S.perfil && S.perfil.nome) || '').split(' ')[0] || '';
const msgErro = (e) => msgAmigavel(e);

/* ------------------------------------------------------------------ telas */
const TELAS = {
  boot: { full: true, html: () => `<div class="authhead">${marcaGrande()}<p>Carregando…</p></div>` },

  setup: {
    full: true,
    html: () => `<div class="authhead">${LOGO}<h1>Falta configurar</h1></div>
      <div class="note">Abra <b>site/shared/config.js</b> e cole o endereço (URL) e a chave <b>anon</b> do seu projeto Supabase. O passo a passo está no README.</div>`,
  },

  auth: {
    full: true,
    html: () => {
      const cad = S.aba === 'cadastro';
      return `<div class="authhead">${marcaGrande()}<p>Corrida rápida na sua cidade, com preço fechado.</p></div>
      <div class="tabs"><button data-act="aba" data-v="login" class="${cad ? '' : 'on'}">Entrar</button><button data-act="aba" data-v="cadastro" class="${cad ? 'on' : ''}">Criar conta</button></div>
      ${cad ? formCadastro() : formLogin()}`;
    },
  },

  confirme: {
    full: true,
    html: () => `<div class="authhead">${LOGO}<h1>Quase lá</h1><p>Enviamos um e-mail de confirmação. Abra o e-mail, confirme e volte aqui para entrar.</p></div>
      <button class="btn teal" data-act="aba" data-v="login">Ir para o login</button>`,
  },

  home: { html: () => htmlHome() },

  precos: {
    html: () => `<button class="back" data-act="voltar-home">‹ Voltar</button><h2>Preços por cidade</h2>
      <p class="hint">Preço fechado antes de chamar. A tarifa vale até o raio indicado; depois soma-se o km extra.</p>
      <table class="tabela"><tr><th>Cidade</th><th>Tarifa</th><th>Até</th><th>Km extra</th></tr>
      ${Object.values(S.tarifas).sort((a, b) => a.base - b.base).map((t) => `<tr><td><b>${esc(t.cidade)}</b></td><td>${brl(t.base)}</td><td>${km1(t.raio_km)} km</td><td>${brl(t.km_extra)}</td></tr>`).join('')}</table>
      <div class="note" style="background:var(--mint);color:var(--ink)">Em ${esc(CIDADE_BASE)} e destinos sem tarifa própria: R$ ${String(localCfg().base).replace('.', ',')} até ${String(localCfg().franquia).replace('.', ',')} km, depois ${brl(localCfg().km)} por km.</div>`,
  },

  embarque: {
    html: () => `<button class="back" data-act="voltar-origem">‹ Voltar</button><h2>Onde você embarca?</h2>
      <div class="ai"><input id="qOrigem" placeholder="Digite o endereço de embarque" autocomplete="off"><button data-act="buscar-origem" aria-label="Buscar">${ic('lupa')}</button></div>
      ${listaLugares(S.bOrigem, 'pick-origem')}
      ${S.bOrigem.itens.length || S.bOrigem.msg ? '' : blocoFavs('fav-origem')}
      <button class="ghostbtn" data-act="gps">${ic('pino')} Usar minha localização</button>
      <button class="ghostbtn" style="margin-top:0" data-act="marcar-origem">${ic('mapa')} Marcar no mapa</button>`,
  },

  'mapa-origem': {
    html: () => `<button class="back" data-act="embarque-voltar">‹ Cancelar</button><h2>Toque no mapa</h2><div class="note">Dê zoom e toque no ponto exato.</div>`,
  },
  'mapa-destino': {
    html: () => S.ajustando
      ? `<button class="back" data-act="cidade-voltar">‹ Cancelar</button><h2>Toque na casa certa</h2><div class="note">O mapa abriu perto de <b>${esc(S.ajustando.nome)}</b>. Dê zoom e toque na porta exata; o endereço fica como você digitou.</div>`
      : `<button class="back" data-act="cidade-voltar">‹ Cancelar</button><h2>Toque no mapa</h2><div class="note">Dê zoom e toque na casa ou no lugar exato em ${esc(S.cidade ? S.cidade.cidade : 'destino')}.</div>`,
  },

  cidade: {
    html: () => {
      const c = S.cidade;
      const t = tarifaDe(c.cidade);
      return `<button class="back" data-act="voltar-home">‹ Voltar</button><h2>${esc(c.cidade)}</h2>
      ${t
        ? `<div class="note" style="background:var(--mint);color:var(--ink)">Tarifa: <b>${brl(t.base)}</b> até ${km1(t.raio_km)} km do centro, depois <b>${brl(t.km_extra)}/km</b>.</div>
           <button class="row" data-act="centro-cidade"><span><b>Centro de ${esc(c.cidade)}</b></span><em>${brl(t.base)}</em></button>`
        : `<div class="note" style="background:var(--mint);color:var(--ink)">Preço pela distância (mínimo ${brl(8)}).</div>`}
      <h4>Rua ou local em ${esc(c.cidade)}</h4>
      <div class="ai"><input id="qRua" placeholder="Ex: Rua Ramiro da Silva Rocha, 66" autocomplete="off"><button data-act="buscar-rua" aria-label="Buscar">${ic('lupa')}</button></div>
      ${blocoBusca(S.bRua, 'pick-rua', true)}
      <button class="ghostbtn" data-act="marcar-destino">${ic('mapa')} Marcar no mapa</button>`;
    },
  },

  confirmar: {
    html: () => {
      const o = S.orc;
      return `<button class="back" data-act="voltar-destino">‹ Voltar</button>
      <div class="shortcut">${rpOrigem()}
        <button class="rp" data-act="voltar-destino"><i class="dot sq"></i><span><small>Destino</small><b>${esc(S.destino.nome)}</b></span><u>alterar</u></button>
      </div>
      ${S.destino.semNumero ? `<div class="note">${S.destino.aprox ? 'Posição aproximada.' : 'Sem o número exato no mapa.'} <b>Confira o ponto.</b></div>` : ''}
      <button class="ghostbtn" style="margin:0 0 8px${S.destino.semNumero ? ';border-color:var(--coral);color:var(--coral);font-weight:800' : ''}" data-act="ajustar-ponto">${ic('pino')} ${S.destino.semNumero ? 'Conferir e ajustar o ponto no mapa' : 'Ajustar ponto no mapa'}</button>
      ${chipBox()}
      <div class="price"><span>Preço travado</span><strong>${brl(o.precoFinal)}</strong><small>${km1(o.km)} km · não muda com o trânsito</small></div>
      <div class="conta">${linhasConta(o)}</div>
      ${o.podeDividir ? `<div class="share"><span><b>Dividir o carro</b><small>Até 3 pessoas, 35% menos cada</small></span><button class="sw ${S.dividida ? 'on' : ''}" data-act="dividir" aria-label="Dividir"><i></i></button></div>` : ''}
      <div class="share"><span><b>É para outra pessoa?</b></span><button class="sw ${S.outra ? 'on' : ''}" data-act="outra" aria-label="Para outra pessoa"><i></i></button></div>
      ${S.outra ? `<label class="field"><span>Nome de quem vai no carro</span><input id="paraNome" maxlength="60" value="${esc(S.paraNome)}" placeholder="Ex.: Dona Maria"></label>` : ''}
      <div class="chips">${Object.entries(PAG).map(([k, v]) => `<button class="chip ${S.pay === k ? 'on' : ''}" data-act="pay" data-v="${k}">${v}</button>`).join('')}</div>
      <p class="hint">Pagamento direto ao motorista, no fim da corrida.</p>
      <button class="btn" id="bChamar" data-act="chamar">Chamar motorista · ${brl(o.precoFinal)}</button>`;
    },
  },

  corrida: { html: htmlCorrida },
  inicio: { full: true, html: htmlInicio },
  ajustes: { full: true, html: htmlAjustes },
  chat: { html: () => chat.html(S.motPerfil ? S.motPerfil.nome.split(' ')[0] : 'Motorista') },
  denunciar: { html: htmlDenunciar },
  'mapa-fav': {
    html: () => `<button class="back" data-act="ajustes">‹ Cancelar</button><h2>Toque no mapa</h2><div class="note">Dê zoom e toque no lugar que você quer salvar como <b>${esc(S.favRot || 'favorito')}</b>.</div>`,
  },
  perfil: { full: true, html: htmlPerfil },
  excluir: { full: true, html: htmlExcluir },
  recibo: { full: true, html: htmlRecibo },
};

function rpOrigem() {
  return `<button class="rp" data-act="trocar-origem"><i class="dot"></i><span><small>Embarque</small><b>${esc(S.origem.nome)}</b></span><u>alterar</u></button>`;
}

const normN = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
/** Descobre se o lugar está numa cidade com tarifa própria (pelo nome da cidade ou por estar perto do centro dela). */
function cidadeTarifa(r) {
  const c = normN(r.cidade);
  if (c) {
    const k = Object.keys(S.tarifas).find((n) => normN(n) === c);
    if (k) return k;
    return null; // o endereço diz que é outra cidade (ex.: Jandaia do Sul): preço local, por distância
  }
  // sem nome de cidade (ponto marcado no mapa): vale a cidade de centro mais próximo,
  // e a cidade base (Jandaia do Sul) também concorre, para não cair na cidade vizinha por engano.
  const daBase = hav(CENTER, [r.lat, r.lng]);
  let melhor = null, dist = Infinity;
  for (const t of Object.values(S.tarifas)) { const d = hav([t.lat, t.lng], [r.lat, r.lng]); if (d < dist) { dist = d; melhor = t; } }
  if (!melhor || daBase <= dist) return null;
  return dist <= melhor.raio_km + 4 ? melhor.cidade : null;
}
/** Preço da corrida dentro da cidade: vem do banco (Admin > Ajustes); o padrão é R$ 12 até 1,5 km + R$ 2,50/km. */
const localCfg = () => {
  const c = S.cfg || {};
  return { base: Number(c.local_base) || LOCAL.base, franquia: c.local_franquia_km != null ? Number(c.local_franquia_km) : LOCAL.franquia, km: Number(c.local_km) || LOCAL.km };
};
const pctAgora = () => (S.ajuste && Number(S.ajuste.pct)) || 0;
/** Pergunta ao servidor o ajuste de agora (noite, festa, chuva, demanda). Se mudar, o preço na tela é refeito. */
async function atualizarAjuste() {
  if (!sb) return;
  try {
    const { data, error } = await sb.rpc('ajuste_agora');
    if (error || !data || typeof data !== 'object') return;
    const mudou = !S.ajuste || S.ajuste.pct !== data.pct;
    S.ajuste = data;
    if (mudou && S.destino && S.tela === 'confirmar') { orcar(); render(); }
  } catch (e) { /* sem ajuste: vale o preço base */ }
}

/* ------------------------------------------------------------------ tela de início (hub, estilo app de corrida) */
const telaInicial = () => (S.pref.hub ? 'inicio' : 'home');
const saudacao = () => { const h = new Date().getHours(); return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'; };
function viagemHtml(h, i, mostrarBotao = true) {
  return `<div class="viagem"><button class="main" data-act="recibo" data-i="${i}"><span class="ic">${ic('carro')}</span><span><b>${esc(h.destino_nome)}</b><small>${fmtData(h.criado_em)} · ${brl(h.preco)} · ${PAG[h.pagamento]}</small></span></button>${mostrarBotao ? `<button class="de-novo" data-act="pedir-de-novo" data-i="${i}">Pedir de novo</button>` : ''}</div>`;
}
/** Cartões de "Explorar": outras cidades com a tarifa, convidar amigos e suporte. */
function tilesExplorar() {
  const cidades = Object.values(S.tarifas || {}).filter((t) => t && t.cidade && t.cidade !== CIDADE_BASE && t.ativa !== false).sort((a, b) => a.base - b.base).slice(0, 6);
  const zap = S.cfg && S.cfg.whatsapp ? digits(S.cfg.whatsapp) : '';
  const tiles = [
    ...cidades.map((t) => `<button class="hub-tile" data-act="cidade" data-c="${esc(t.cidade)}"><i>${ic('mapa', { tam: 22 })}</i><b>${esc(t.cidade)}</b><small>a partir de ${brl(t.base)}</small></button>`),
    `<button class="hub-tile" data-act="convidar"><i>${ic('compartilhar', { tam: 22 })}</i><b>Convidar amigos</b><small>Mande o link</small></button>`,
    zap.length >= 10 ? `<a class="hub-tile" href="https://wa.me/${zap.startsWith('55') ? zap : '55' + zap}" target="_blank" rel="noopener"><i>${ic('chat', { tam: 22 })}</i><b>Ajuda</b><small>Falar com a gente</small></a>` : '',
  ].filter(Boolean);
  const seta = (act, rot, rot2) => `<button class="hub-seta" data-act="${act}" aria-label="${rot2}">${ic('seta', { tam: 18, rot })}</button>`;
  return `<div class="hub-sec"><h4>Explorar</h4><span class="hub-setas">${seta('tiles-esq', -90, 'Ver anteriores')}${seta('tiles-dir', 90, 'Ver mais')}</span></div>
    <div class="hub-tiles-wrap"><div class="hub-tiles" id="hubTiles">${tiles.join('')}</div></div>`;
}
/** Deixa claro que os cartões rolam: balança uma vez ao abrir, esmaece a ponta e liga/desliga as setas. */
function dicaTiles() {
  const el = document.getElementById('hubTiles');
  if (!el) return;
  const wrap = el.parentElement, sec = wrap.previousElementSibling;
  const atualizar = () => {
    const fim = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
    wrap.classList.toggle('fim', fim);
    const b = sec && sec.querySelectorAll('.hub-seta');
    if (b && b.length === 2) { b[0].disabled = el.scrollLeft <= 4; b[1].disabled = fim; }
  };
  el.addEventListener('scroll', atualizar, { passive: true });
  atualizar();
  if (el.scrollWidth <= el.clientWidth + 8) { if (sec) sec.querySelector('.hub-setas').hidden = true; return; }
  if (S.dicaTiles || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
  S.dicaTiles = true;
  setTimeout(() => { if (document.getElementById('hubTiles') === el) el.scrollTo({ left: 96, behavior: 'smooth' }); }, 700);
  setTimeout(() => { if (document.getElementById('hubTiles') === el) el.scrollTo({ left: 0, behavior: 'smooth' }); }, 1500);
}
async function convidarAmigos() {
  const url = location.origin + '/';
  const texto = `Peça corridas pela ${(S.cfg && S.cfg.nome) || 'Rush Corridas'}: ${url}`;
  try {
    if (navigator.share) { await navigator.share({ title: (S.cfg && S.cfg.nome) || 'Rush Corridas', text: 'Peça corridas pelo app', url }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(texto); toast('Link copiado. É só colar na conversa.'); } catch (e) { toast(url, 8000); }
}
function htmlInicio() {
  const aba = S.hubAba || 'inicio';
  const p = S.perfil || {};
  const top = `<div class="hub-top"><div><small>${saudacao()}</small><h2>${esc(primeiroNome())}</h2></div><button class="hub-av" data-act="hub-aba" data-v="conta" aria-label="Minha conta">${avatar(p, 46)}</button></div>`;
  let corpo = '';
  if (aba === 'inicio') {
    const aviso = S.cfg && S.cfg.aviso ? `<div class="aviso">${esc(S.cfg.aviso)}</div>` : '';
    corpo = `${aviso}<button class="hub-pedir" data-act="pedir"><span class="lupa">${ic('lupa', { tam: 22 })}</span><span><small>Pedir corrida</small><b>Para onde vamos?</b></span><i>›</i></button>
      ${chipBox(false)}
      ${S.favs.length ? `<h4>Seus lugares</h4>${blocoFavs()}` : `<button class="hub-add" data-act="ajustes">${ic('estrela')} Salvar Casa e Trabalho</button>`}
      <div class="hub-trust"><span>${ic('cadeado', { tam: 16 })} Preço fechado</span><span>${ic('escudo', { tam: 16 })} Verificados</span></div>
      ${tilesExplorar()}
      <div class="hub-sec"><h4>Últimas corridas</h4>${S.historico.length > 3 ? '<button class="linkbtn" style="margin:0" data-act="hub-aba" data-v="corridas">Ver tudo</button>' : ''}</div>
      ${S.historico.length ? S.historico.slice(0, 3).map((h, i) => viagemHtml(h, i)).join('') : '<p class="hint">Suas corridas aparecem aqui.</p>'}`;
  } else if (aba === 'corridas') {
    corpo = `<h3>Suas corridas</h3>${S.historico.length ? S.historico.map((h, i) => viagemHtml(h, i)).join('') : '<p class="hint">Suas corridas aparecem aqui.</p>'}`;
  } else {
    const tg = (on, act) => `<button class="tgl ${on ? 'on' : ''}" data-act="${act}" aria-label="alternar"></button>`;
    corpo = `<div class="hub-conta">${avatar(p, 84)}<b>${esc(p.nome)}</b><small>Passageiro</small></div>
      <button class="mrow" data-act="perfil"><span class="ic">${ic('pessoa')}</span><span><b>Meu perfil</b></span><em>›</em></button>
      <button class="mrow" data-act="ajustes"><span class="ic">${ic('ajustes')}</span><span><b>Lugares favoritos e ajustes</b></span><em>›</em></button>
      <div class="mrow nolink"><span class="ic">${ic('lua')}</span><span><b>Tema escuro</b></span>${tg(lerModo(), 'p-escuro')}</div>
      <button class="mrow sair" data-act="sair"><span class="ic">${ic('sair')}</span><span><b>Sair da conta</b></span></button>`;
  }
  const tab = (v, icone, nome) => `<button class="${aba === v ? 'on' : ''}" data-act="hub-aba" data-v="${v}"><i>${ic(icone, { tam: 24 })}</i>${nome}</button>`;
  return `<div class="hub">${top}${corpo}</div><nav class="hub-tabs">${tab('inicio', 'casa', 'Início')}${tab('corridas', 'relogio', 'Corridas')}${tab('conta', 'pessoa', 'Conta')}</nav>`;
}
async function carregarHist() {
  if (!sb || !S.uid) return;
  const { data } = await sb.from('corridas').select('*').eq('passageiro_id', S.uid).eq('status', 'finalizada').order('criado_em', { ascending: false }).limit(20);
  S.historico = data || [];
  if (S.tela === 'inicio') render();
}

function htmlHome() {
  const aviso = S.cfg && S.cfg.aviso ? `<div class="aviso">${esc(S.cfg.aviso)}</div>` : '';
  const ep = estadoPush();
  const dica = (ep === 'inativo' || ep === 'ios-instalar') && !dicaPushNao()
    ? `<div class="note">${ic('sino')} ${ep === 'inativo' ? 'Ative os avisos para saber quando o motorista aceitar e chegar.' : esc(textoPush[ep])} ${ep === 'inativo' ? '<button class="linkbtn" style="margin:0 8px 0 0" data-act="p-push">Ativar</button>' : ''}<button class="linkbtn" style="margin:0" data-act="push-nao">Agora não</button></div>` : '';
  return `<div class="hirow">${S.pref.hub ? '<button class="hub-volta" data-act="inicio" aria-label="Voltar ao início">‹ Início</button>' : `<p class="hi">Oi, ${esc(primeiroNome())}</p>`}${chipBox(true)}<button class="gear" data-act="ajustes" aria-label="Ajustes">${ic('ajustes')}</button></div>${aviso}${dica}
    <button class="emb ${S.origem.semGps ? 'vazio' : ''}" data-act="trocar-origem"><i class="dot"></i><span><small>Embarque</small><b>${S.origem.semGps ? 'De onde você sai?' : esc(S.origem.nome)}</b></span><u>${S.origem.semGps ? 'escolher' : 'trocar'}</u></button>
    <div class="ai big"><input id="qDest" placeholder="Para onde vamos?" autocomplete="off"><button data-act="buscar-dest" aria-label="Buscar">${ic('lupa')}</button></div>
    ${listaLugares(S.bDest, 'pick-dest', true)}
    ${S.bDest.itens.length || S.bDest.msg ? '' : blocoFavs()}
    <button class="linkbtn mapabtn" data-act="marcar-destino">${ic('mapa')} Escolher no mapa</button>`;
}
const dicaPushNao = () => { try { return localStorage.getItem('rj-push-no') === '1'; } catch (e) { return false; } };
function chipOnline(mini) {
  if (!S.pref.carros || S.nOnline == null) return '';
  const m = mini ? ' mini' : '';
  if (S.nOnline > 0) return `<div class="chip-on${m}"><i></i>${mini ? `${S.nOnline} online` : `${S.nOnline} motorista${S.nOnline > 1 ? 's' : ''} online perto de você`}</div>`;
  return `<div class="chip-on off${m}"><i></i>${mini ? 'Sem motoristas' : 'Nenhum motorista online agora'}</div>`;
}
const chipBox = (mini) => `<div id="chipOn" ${mini ? 'data-mini="1"' : ''}>${chipOnline(mini)}</div>`;
function pintarChip() { const el = $('#chipOn'); if (el) el.innerHTML = chipOnline(!!el.dataset.mini); }

function blocoFavs(acao = 'fav-ir') {
  const ordem = (r) => (/casa|lar/i.test(r) ? 0 : /trabalho|servi|empresa/i.test(r) ? 1 : 2);
  const f = S.favs.map((x, i) => ({ x, i })).sort((p, q) => ordem(p.x.rotulo) - ordem(q.x.rotulo))
    .map(({ x, i }) => `<button class="fav" data-act="${acao}" data-i="${i}">${iconeFav(x.rotulo)} ${esc(x.rotulo)}</button>`).join('');
  return `<div class="favs">${f}<button class="fav add" data-act="ajustes">＋ Favorito</button></div>`;
}

/** Lista de resultados com número (o mesmo número aparece no pino do mapa). */
function listaLugares(b, act, comPreco = false) {
  const msg = b.msg ? `<p class="hint">${esc(b.msg)}</p>` : '';
  if (!b.itens.length) return msg;
  return `${msg}<div class="list">${b.itens.map((r, i) => {
    const preco = comPreco ? `<em>${brl(calcularPreco({ origem: S.origem, destino: r, tarifa: tarifaDe(cidadeTarifa(r)), ajustePct: pctAgora(), local: localCfg() }).preco)}</em>` : '';
    const sub = [r.tipo ? `<span class="tipo">${esc(r.tipo)}</span>` : '', esc(r.sub), r.aprox ? 'posição aproximada' : r.semNumero ? 'sem número exato' : ''].filter(Boolean).join(' · ');
    return `<button class="row lugar" data-act="${act}" data-i="${i}"><span class="num">${i + 1}</span><span><b>${esc(r.nome)}</b><small>${sub}</small></span>${preco}</button>`;
  }).join('')}</div>`;
}

function blocoBusca(b, act, comPreco = false) {
  const msg = b.msg ? `<p class="hint">${esc(b.msg)}</p>` : '';
  if (!b.itens.length) return msg;
  const t = comPreco && S.cidade ? tarifaDe(S.cidade.cidade) : null;
  return `${msg}<div class="list">${b.itens.map((r, i) => {
    const preco = comPreco ? `<em>${brl(calcularPreco({ origem: S.origem, destino: r, tarifa: t, ajustePct: pctAgora(), local: localCfg() }).preco)}</em>` : '';
    return `<button class="row" data-act="${act}" data-i="${i}"><span><b>${esc(r.nome)}</b><small>${esc([r.sub, r.aprox ? 'posição aproximada' : r.semNumero ? 'sem número exato' : ''].filter(Boolean).join(' · '))}</small></span>${preco}</button>`;
  }).join('')}</div>`;
}

function linhasConta(o) {
  const d = o.detalhe;
  const l = [];
  if (d.tipo === 'cidade') {
    l.push(`<div><span>Tarifa de ${esc(d.cidade)} (até ${km1(d.raio_km)} km do centro)</span><span>${brl(d.base)}</span></div>`);
    if (d.km_extra > 0) l.push(`<div><span>${km1(d.km_extra)} km além do raio × ${brl(d.valor_km_extra)}</span><span>${brl(Math.round(d.base + d.valor_extra) - d.base)}</span></div>`);
    else l.push(`<div><span>Destino a ${km1(d.km_do_centro)} km do centro</span><span>sem adicional</span></div>`);
  } else {
    const d2 = o.detalhe;
    l.push(`<div><span>Corrida de até ${km1(d2.franquia_km)} km</span><span>${brl(d2.base)}</span></div>`);
    if (d2.extra_km > 0) l.push(`<div><span>${km1(d2.extra_km)} km a mais × ${brl(d2.valor_km)}</span><span>${brl((d2.preco_base || o.preco) - d2.base)}</span></div>`);
  }
  if (o.detalhe.ajuste_pct) {
    const mot = (S.ajuste && S.ajuste.motivos || []).map((m) => `${esc(m.txt)} ${m.pct > 0 ? '+' : ''}${m.pct}%`).join(' · ');
    const v = o.preco - o.detalhe.preco_base;
    l.push(`<div><span>${o.detalhe.ajuste_pct > 0 ? 'Ajuste de agora' : 'Desconto de agora'}${mot ? ` <small>(${mot})</small>` : ''}</span><span>${v > 0 ? '+' : '−'} ${brl(Math.abs(v))}</span></div>`);
  }
  if (S.dividida && o.podeDividir) l.push(`<div><span>Carro dividido (−35%)</span><span>− ${brl(o.preco - o.precoFinal)}</span></div>`);
  l.push(`<div><span>Total</span><span>${brl(o.precoFinal)}</span></div>`);
  return l.join('');
}

function formLogin() {
  return `<form id="fLogin" novalidate>
    <label class="field"><span>CPF</span><input id="ident" autocomplete="username" autocapitalize="none" inputmode="text"></label>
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
    <label class="check"><input type="checkbox" id="aceite"><span>Li e aceito os <a href="../termos/passageiro.html" target="_blank" rel="noopener">Termos de Uso</a> e a <a href="../termos/privacidade.html" target="_blank" rel="noopener">Política de Privacidade</a>.</span></label>
    <div class="err" id="erro" hidden></div>
    <button class="btn teal" type="submit" id="bEnviar">Criar minha conta</button>
  </form>`;
}

function htmlCorrida() {
  const c = S.corrida;
  const pag = PAG[c.pagamento];
  const nomeMot = S.motPerfil ? S.motPerfil.nome : 'Motorista';
  const m = S.mot;
  const nota = m ? Number(m.nota_media).toFixed(1).replace('.', ',') : '';
  const placa = m ? `<div class="placa-br"><i>BRASIL</i><b>${esc(m.placa)}</b></div>` : '';
  const motCard = m ? `<div class="mot-card">
      <div class="mot-av">${avatar(S.motPerfil, 64)}<span class="mot-nota">${ic('estrela', { tam: 13, cheio: true })} ${nota}</span></div>
      <div class="mot-info"><b>${esc(nomeMot)}${m.status === 'aprovado' ? `<i class="selo" title="Motorista verificado pela Rush Corridas" aria-label="Motorista verificado">${ic('escudo', { tam: 15 })}</i>` : ''}</b><span><i class="cor" style="background:${corCss(m.veiculo_cor)}"></i>${esc(m.veiculo_modelo)} ${esc(String(m.veiculo_cor).toLowerCase())}</span><small>${Number(m.total_corridas || 0)} corridas</small></div>
      ${placa}</div>` : '';

  if (c.status === 'buscando') {
    return `<div class="busca"><div class="estrada" aria-hidden="true"><span class="carrinho">${ic('carro', { tam: 30 })}</span></div>
      <h2>Chamando motoristas<span class="pontos"></span></h2></div>
      ${chipBox()}
      <div class="preco-lin"><span>Preço fechado</span><b>${brl(c.preco)}</b><em>${pag}</em></div>
      ${c.para_nome ? `<div class="note">Corrida para <b>${esc(c.para_nome)}</b>.</div>` : ''}
      <div class="acoes3"><button data-act="compartilhar"><i>${ic('compartilhar')}</i><span>Compartilhar</span></button><button data-act="cancelar" class="perigo"><i>${ic('x')}</i><span>Cancelar</span></button></div>`;
  }
  if (c.status === 'cancelada') {
    return `<div class="fim"><div class="fim-ic cancel">${ic('x', { tam: 34 })}</div><h2>Corrida cancelada</h2><p class="hint">Quando quiser, é só pedir de novo.</p></div><button class="btn teal" data-act="fim">Voltar ao início</button>`;
  }
  if (c.status === 'finalizada') {
    return `<div class="fim"><div class="fim-ic ok">${ic('ok', { tam: 34 })}</div><h2>Chegou bem!</h2></div>${motCard}
      <div class="price"><span>Pague a ${esc(nomeMot.split(' ')[0])} em ${pag}</span><strong>${brl(c.preco + S.gorjeta)}</strong>${S.gorjeta ? `<small>${brl(c.preco)} + ${brl(S.gorjeta)} de gorjeta</small>` : ''}</div>
      <div class="stars big">${[1, 2, 3, 4, 5].map((n) => `<button class="${S.estrelas >= n ? 'on' : ''}" data-act="estrela" data-v="${n}" aria-label="${n} estrelas">${ic('estrela', { tam: 34, cheio: S.estrelas >= n })}</button>`).join('')}</div>
      <div class="gorj" role="group" aria-label="Gorjeta opcional"><span>Gorjeta</span>${[2, 5, 10].map((v) => `<button class="${S.gorjeta === v ? 'on' : ''}" data-act="gorjeta" data-v="${v}">R$ ${v}</button>`).join('')}</div>
      <button class="btn teal" data-act="concluir">Concluir</button>
      <button class="linkbtn" data-act="denunciar">Denunciar ou bloquear este motorista</button>`;
  }
  if (S.sos) return htmlSos();
  const st = { aceita: ['a caminho', 'Motorista a caminho'], chegou: ['chegou', 'Seu motorista chegou'], em_andamento: ['em viagem', `Indo para ${esc(c.destino_nome)}`] }[c.status];
  const codigo = (c.status === 'aceita' || c.status === 'chegou') && S.codigo
    ? `<div class="codigo"><span>Seu código de segurança</span><b>${esc(S.codigo).split('').map((d) => `<i>${d}</i>`).join('')}</b><small>${c.status === 'chegou' ? 'Diga ao motorista para ele iniciar a corrida.' : 'Só diga ao motorista quando entrar no carro.'}</small></div>` : '';
  return `<div class="stt"><span class="selo-st ${c.status}">${st[0]}</span><h2>${st[1]}</h2></div>
    ${c.status === 'chegou' ? '<p class="hint" style="margin:0 0 6px">Confira a placa e entre no carro.</p>' : `<div id="etaBox">${etaHtml()}</div>`}
    ${motCard}${codigo}
    ${c.para_nome ? `<div class="note">Corrida para <b>${esc(c.para_nome)}</b>.</div>` : ''}
    <div class="acoes3"><button id="btnChat" data-act="chat-abrir">${chatLabel()}</button><button data-act="compartilhar"><i>${ic('compartilhar')}</i><span>${S.compartilhando ? 'Compartilhando' : 'Compartilhar'}</span></button><button data-act="sos" class="perigo"><i class="sos-sel">SOS</i><span>Emergência</span></button></div>
    ${S.compartilhando ? '<button class="linkbtn" data-act="parar-comp">Parar de compartilhar</button>' : ''}
    <div class="preco-lin"><span>Preço fechado</span><b>${brl(c.preco)}</b><em>${pag}</em></div>
    <div class="rodape-links">${c.status !== 'em_andamento' ? '<button data-act="cancelar">Cancelar corrida</button>' : ''}<button data-act="denunciar">Denunciar ou bloquear</button></div>`;
}

const CORES = { branco: '#ffffff', branca: '#ffffff', preto: '#111111', preta: '#111111', prata: '#c0c4c8', cinza: '#808890', vermelho: '#d32f2f', vermelha: '#d32f2f', azul: '#1e56c8', verde: '#2e7d32', amarelo: '#f9c80e', amarela: '#f9c80e', laranja: '#ef6c00', marrom: '#6d4c41', bege: '#d9c3a0', dourado: '#c9a227', dourada: '#c9a227', vinho: '#7b1e3a' };
const corCss = (c) => CORES[String(c || '').trim().toLowerCase()] || '#9aa5a8';
const chatLabel = () => { const n = chat ? chat.naoLidas() : 0; return `<i>${ic('chat')}</i><span>Mensagem</span>${n ? `<em class="badge">${n}</em>` : ''}`; };
function pintarBtnChat() { const el = $('#btnChat'); if (el) el.innerHTML = chatLabel(); }
function sincChat() {
  if (!chat) return;
  const c = S.corrida;
  if (c && ['aceita', 'chegou', 'em_andamento'].includes(c.status)) chat.iniciar(c.id);
  else { chat.parar(); if (S.tela === 'chat') S.tela = 'corrida'; }
}
async function compartilhar() {
  const c = S.corrida;
  if (!c) return;
  const { data: tok, error } = await sb.rpc('criar_link_viagem', { p_corrida: c.id });
  if (error || !tok) return toast('Não consegui criar o link agora. Tente de novo.');
  const url = `${location.origin}/viagem/#${tok}`;
  const texto = `Estou em uma corrida pelo Rush Corridas. Acompanhe minha viagem ao vivo: ${url}`;
  S.compartilhando = true;
  if (navigator.share) {
    try { await navigator.share({ title: 'Minha viagem', text: texto }); render(); return; } catch (e) { if (e && e.name === 'AbortError') { render(); return; } }
  }
  try { await navigator.clipboard.writeText(texto); toast('Link copiado. Cole no WhatsApp para quem você quiser.', 6000); }
  catch (e) { window.open('https://wa.me/?text=' + encodeURIComponent(texto), '_blank', 'noopener'); }
  render();
}
async function pararCompartilhar() {
  if (!S.corrida) return;
  await sb.rpc('parar_compartilhar', { p_corrida: S.corrida.id });
  S.compartilhando = false; toast('Compartilhamento encerrado.'); render();
}

const MOTIVOS = { comportamento: 'Comportamento', seguranca: 'Segurança', cobranca: 'Cobrança', veiculo: 'Veículo', outro: 'Outro' };
function htmlDenunciar() {
  const nome = S.motPerfil ? S.motPerfil.nome.split(' ')[0] : 'motorista';
  return `<button class="back" data-act="den-voltar">‹ Voltar</button><h2>Denunciar ou bloquear</h2>
    <p class="hint">Conte o que aconteceu com ${esc(nome)}.</p>
    <div class="chips">${Object.entries(MOTIVOS).map(([k, v]) => `<button class="chip ${S.denMotivo === k ? 'on' : ''}" data-act="den-motivo" data-v="${k}">${v}</button>`).join('')}</div>
    <label class="field"><span>O que aconteceu (opcional)</span><textarea id="denTxt" maxlength="500" rows="3" placeholder="Descreva em poucas palavras"></textarea></label>
    <div class="share"><span><b>Bloquear também</b><small>${esc(nome)} não poderá aceitar suas corridas</small></span><button class="sw ${S.denBloq ? 'on' : ''}" data-act="den-bloq" aria-label="Bloquear também"><i></i></button></div>
    ${S.denMsg ? `<div class="note">${esc(S.denMsg)}</div>` : ''}
    <button class="btn" data-act="den-enviar">Enviar denúncia</button>
    <button class="ghostbtn" data-act="bloquear">Só bloquear, sem denunciar</button>`;
}
async function enviarDenuncia() {
  const c = S.corrida;
  if (!c || !c.motorista_id) return;
  const { error } = await sb.rpc('denunciar', { p_contra: c.motorista_id, p_corrida: c.id, p_motivo: S.denMotivo, p_texto: ($('#denTxt') || {}).value || '', p_bloquear: S.denBloq });
  if (error) { S.denMsg = /várias denúncias/.test(error.message || '') ? 'Você já enviou várias denúncias hoje. Aguarde a análise.' : 'Não consegui enviar agora. Tente de novo.'; return render(); }
  S.denMsg = ''; toast(S.denBloq ? 'Denúncia enviada e motorista bloqueado.' : 'Denúncia enviada. Obrigado por avisar.', 6000);
  ir('corrida');
}
async function bloquearMotorista() {
  const c = S.corrida;
  if (!c || !c.motorista_id) return;
  const { error } = await sb.rpc('bloquear_usuario', { p_alvo: c.motorista_id });
  if (error) return toast('Não consegui bloquear agora.');
  toast('Motorista bloqueado. Ele não poderá aceitar suas corridas.', 6000);
  ir('corrida');
}
async function carregarBloqueios() {
  try { const { data } = await sb.from('bloqueios').select('alvo_id'); S.nBloq = (data || []).length; } catch (e) { /* ignora */ }
}

function etaHtml() {
  const c = S.corrida;
  if (!c || !['aceita', 'em_andamento'].includes(c.status)) return '';
  if (!S.mot || S.mot.lat == null) return '<div class="eta"><span><b>Localizando o motorista…</b><small>Assim que ele mandar o GPS, mostramos o tempo.</small></span></div>';
  if (!S.eta || S.eta.status !== c.status) return '<div class="eta"><span><b>Calculando o tempo…</b></span></div>';
  const e = S.eta;
  if (!S.eta0 || S.eta0.status !== c.status || e.km > S.eta0.km) S.eta0 = { status: c.status, km: e.km };
  const pct = Math.max(4, Math.min(100, Math.round((1 - e.km / Math.max(S.eta0.km, 0.05)) * 100)));
  const hora = new Date(Date.now() + e.min * 60000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const onde = S.motLugar && c.status === 'aceita' ? ` · perto de ${esc(S.motLugar)}` : '';
  return `<div class="eta2"><div><strong>${fmtMin(e.min)}</strong><span>${c.status === 'aceita' ? 'chega' : 'chegada'} às ${hora}${onde}</span></div><div class="eta2-r"><b>${fmtDist(e.km * 1000)}</b><small>${c.status === 'aceita' ? 'de você' : 'até o destino'}</small></div></div><div class="prog"><i style="width:${pct}%"></i></div>`;
}
function pintarEta() { const el = $('#etaBox'); if (el) el.innerHTML = etaHtml(); }

/** Tempo até o motorista chegar (ou até o destino). Refaz a rota no máximo a cada 15 s ou se ele andou mais de 120 m. */
async function atualizarEta(forcar) {
  const c = S.corrida;
  if (!c || !S.mot || S.mot.lat == null || !['aceita', 'em_andamento'].includes(c.status)) { if (S.eta) { S.eta = null; pintarEta(); } return; }
  const me = [+S.mot.lat, +S.mot.lng];
  const alvo = c.status === 'aceita' ? [c.origem_lat, c.origem_lng] : [c.destino_lat, c.destino_lng];
  const u = S.etaRef, agora = Date.now();
  if (!forcar && u && u.status === c.status && agora - u.t < 15000 && hav(u.de, me) < 0.12) return;
  S.etaRef = { t: agora, de: me, status: c.status };
  const r = await rotaPassos(me, alvo, { passos: false });
  if (!S.corrida || S.corrida.id !== c.id || S.corrida.status !== c.status) return;
  if (r) S.eta = { min: r.min, km: r.km, pts: r.pts, status: c.status };
  else { const km = hav(me, alvo) * 1.3; S.eta = { min: Math.max(1, Math.round(km / 25 * 60)), km, pts: null, status: c.status }; }
  pintarEta();
  desenhar();
  // lugar aproximado do motorista (só quando ele andou bem)
  if (c.status === 'aceita' && (!S.motLugarRef || hav(S.motLugarRef, me) > 0.3)) {
    S.motLugarRef = me;
    const n = await reverso(me[0], me[1]);
    if (n && S.corrida && S.corrida.id === c.id) { S.motLugar = String(n).split(',')[0]; pintarEta(); }
  }
}

function htmlSos() {
  const loc = S.mot && S.mot.lat != null ? [S.mot.lat, S.mot.lng] : [S.corrida.origem_lat, S.corrida.origem_lng];
  const m = S.mot || {};
  const msg = `Preciso de ajuda. Estou numa corrida pelo app Rush Corridas, no carro ${m.veiculo_modelo || ''} ${m.veiculo_cor || ''}, placa ${m.placa || ''}, motorista ${S.motPerfil ? S.motPerfil.nome : ''}. Minha localização: https://www.openstreetmap.org/?mlat=${loc[0].toFixed(5)}&mlon=${loc[1].toFixed(5)}#map=17/${loc[0].toFixed(5)}/${loc[1].toFixed(5)}`;
  const ph = digits(S.privado && S.privado.emergencia_telefone);
  const wa = ph.length >= 10 ? `https://wa.me/${ph.length <= 11 ? '55' + ph : ph}?text=${encodeURIComponent(msg)}` : '';
  return `<button class="back" data-act="sos-off">‹ Voltar à corrida</button><h2>Emergência</h2>
    <p class="hint">Compartilhe sua localização, o carro e a placa com alguém de confiança.</p>
    ${wa ? `<a class="btn" href="${wa}" target="_blank" rel="noopener">Enviar localização para ${esc((S.privado && S.privado.emergencia_nome) || 'o contato')}</a>` : '<div class="note">Cadastre um contato de emergência (com celular) no seu perfil para enviar por WhatsApp.</div>'}
    <a class="btn teal" href="tel:190">Ligar para a polícia (190)</a>`;
}

function htmlPerfil() {
  const p = S.perfil || {};
  const v = S.privado || {};
  return `<button class="back" data-act="perfil-voltar">‹ Voltar</button><h2>Meu perfil</h2>
    <button class="ghostbtn" style="margin-top:0" data-act="ajustes">${ic('ajustes')} Ajustes do app e lugares favoritos</button>
    <div class="pf">${avatar(p, 88)}<label class="up">${p.foto_url ? 'Trocar foto' : 'Adicionar foto'}<input type="file" accept="image/*" id="foto" hidden></label></div>
    <label class="field"><span>Nome</span><input id="pNome" value="${esc(p.nome)}"></label>
    <label class="field"><span>CPF</span><input value="${esc(maskCpf(v.cpf))}" disabled></label>
    <label class="field"><span>Celular</span><input id="pTel" inputmode="tel" value="${esc(formatTel(v.telefone))}"></label>
    <h4>Contato de emergência</h4>
    <label class="field"><span>Nome</span><input id="pEmNome" value="${esc(v.emergencia_nome)}"></label>
    <label class="field"><span>Celular</span><input id="pEmTel" inputmode="tel" value="${esc(formatTel(v.emergencia_telefone))}"></label>
    <button class="btn teal" data-act="salvar-perfil">Salvar</button>
    <h4>Histórico de corridas</h4>
    ${S.historico.length ? `<div class="list">${S.historico.map((h, i) => `<button class="row" data-act="recibo" data-i="${i}"><span><b>${esc(h.destino_nome)}</b><small>${fmtData(h.criado_em)} · ${PAG[h.pagamento]}</small></span><em>${brl(h.preco)}</em></button>`).join('')}</div>` : '<p class="hint">Suas corridas vão aparecer aqui, com o recibo.</p>'}
    <button class="ghostbtn" data-act="sair">Sair da conta</button>
    <button class="linkbtn" style="color:#C2412D" data-act="excluir-abrir">Excluir minha conta</button>`;
}

function htmlRecibo() {
  const h = S.historico[S.recibo];
  if (!h) return '<button class="back" data-act="recibo-voltar">‹ Voltar</button>';
  return `<button class="back" data-act="recibo-voltar">‹ Voltar</button><h2>Recibo da corrida</h2>
    <div class="receipt">
      <div class="rrow"><span>Número</span><b>#${esc(h.id.slice(0, 8))}</b></div>
      <div class="rrow"><span>Data</span><b>${fmtData(h.criado_em)}</b></div>
      <div class="rrow"><span>Saída</span><b>${esc(h.origem_nome)}</b></div>
      <div class="rrow"><span>Destino</span><b>${esc(h.destino_nome)}</b></div>
      <div class="rrow"><span>Distância</span><b>~${km1(h.distancia_km)} km</b></div>
      <div class="rrow"><span>Pagamento</span><b>${PAG[h.pagamento]}${h.dividida ? ' · carro dividido' : ''}</b></div>
      <div class="rrow"><span>Total</span><b style="font-size:18px">${brl(h.preco)}</b></div>
    </div>
    <p class="hint">Pago direto ao motorista.</p>`;
}

/* ------------------------------------------------------------------ mapa */
function desenhar() {
  if (!mp) return;
  limpar(mp);
  const t = S.tela;
  if (t === 'confirmar' && S.destino) {
    const o = [S.origem.lat, S.origem.lng], d = [S.destino.lat, S.destino.lng];
    ponto(mp, o);
    pinoDestino(mp, d, S.destino.nome);
    linha(mp, S.rotaPts || [o, d], { tracejada: true });
    enquadrar(mp, S.rotaPts || [o, d], { chave: `c|${o}|${d}|${!!S.rotaPts}` });
  } else if ((t === 'corrida' || t === 'chat' || t === 'denunciar') && S.corrida) {
    const c = S.corrida;
    const o = [c.origem_lat, c.origem_lng], d = [c.destino_lat, c.destino_lng];
    const me = S.mot && S.mot.lat != null && ['aceita', 'chegou', 'em_andamento'].includes(c.status) ? [+S.mot.lat, +S.mot.lng] : null;
    const vindo = !!me && c.status === 'aceita';
    ponto(mp, o);
    pinoDestino(mp, d, c.destino_nome);
    linha(mp, (c.status === 'em_andamento' && me ? restante(me, S.rotaPts) : S.rotaPts) || [o, d], vindo ? { tracejada: true, opacidade: 0.55 } : {});
    if (vindo && S.eta && S.eta.pts && S.eta.status === 'aceita') linha(mp, restante(me, S.eta.pts), { cor: '#0E9F8E', largura: 6 });
    if (me) moverCarro(mp, me, S.msCarro); else removerCarro(mp);
    enquadrar(mp, vindo ? [me, o] : (S.rotaPts || [o, d]), { chave: `r|${c.id}|${c.status}|${me ? 1 : 0}|${!!S.rotaPts}` });
  } else if (t === 'cidade' || t === 'mapa-destino') {
    removerCarro(mp);
    if (S.ajustando) {
      pinoDestino(mp, [S.ajustando.lat, S.ajustando.lng], S.ajustando.nome);
      enquadrar(mp, [[S.ajustando.lat, S.ajustando.lng]], { chave: 'aj|' + S.ajustando.lat + '|' + S.ajustando.lng, zoom: 18 });
    } else if (S.cidade) enquadrar(mp, [[S.cidade.lat, S.cidade.lng]], { chave: 'cid|' + S.cidade.cidade });
  } else {
    removerCarro(mp);
    const o = [S.origem.lat, S.origem.lng];
    ponto(mp, o);
    const busca = t === 'home' ? (S.aba2 === 'embarque' ? S.bOrigem : S.bDest) : t === 'embarque' ? S.bOrigem : null;
    const act = t === 'embarque' || S.aba2 === 'embarque' ? 'pick-origem' : 'pick-dest';
    if (busca && busca.itens.length) {
      const pts = busca.itens.map((r) => [r.lat, r.lng]);
      busca.itens.forEach((r, i) => numerado(mp, [r.lat, r.lng], i + 1, { aoTocar: (n) => acao(act, { i: String(n - 1) }) }));
      enquadrar(mp, [o, ...pts], { chave: `res|${act}|${busca.itens.map((r) => r.lat + ',' + r.lng).join(';')}|${o}`, baixo: 380 });
    } else enquadrar(mp, [o], { chave: `h|${o}` });
  }
  mostrarFrota();
}

/** Carrinhos dos motoristas online (só onde faz sentido: início, confirmar e buscando). */
function mostrarFrota() {
  if (!mp) return;
  const ok = S.pref.carros && (['home', 'confirmar', 'embarque'].includes(S.tela) || (S.tela === 'corrida' && S.corrida && S.corrida.status === 'buscando'));
  frota(mp, ok ? S.frota : []);
}
async function atualizarFrota() {
  if (!sb || !S.uid) return;
  if (S.corrida && ['aceita', 'chegou', 'em_andamento'].includes(S.corrida.status)) return;   // com motorista a caminho não precisa
  try {
    const { data, error } = await sb.rpc('motoristas_proximos', { p_lat: S.origem.lat, p_lng: S.origem.lng, p_raio_km: 12 });
    if (error || !Array.isArray(data)) return;  // v5.sql ainda não rodou: sem carros, sem erro
    S.frota = data.map((x) => [+x.lat, +x.lng]);
    S.nOnline = data.length;
    pintarChip();
    mostrarFrota();
  } catch (e) { /* sem rede: mantém o que tinha */ }
}
function iniciarFrota() {
  if (tFrota) clearInterval(tFrota);
  atualizarFrota();
  tFrota = setInterval(atualizarFrota, 20000);
}

/* ------------------------------------------------------------------ favoritos e recentes */
async function carregarFavs() {
  try {
    const { data, error } = await sb.from('locais_favoritos').select('*').order('criado_em');
    if (!error && data) S.favs = data;
  } catch (e) { /* tabela ainda não existe */ }
}
async function salvarFav(nome, lat, lng) {
  const rotulo = (S.favRot || '').trim();
  if (!rotulo) return toast('Dê um nome ao lugar (ex.: Casa).');
  if (rotulo.length > 24) return toast('Nome muito grande (máximo 24 letras).');
  const dados = { nome: String(nome || 'Lugar salvo').slice(0, 160), lat, lng };
  const ja = S.favs.find((x) => x.rotulo.toLowerCase() === rotulo.toLowerCase());
  const { error } = ja
    ? await sb.from('locais_favoritos').update(dados).eq('id', ja.id)
    : await sb.from('locais_favoritos').insert({ rotulo, ...dados });
  if (error) return toast(/row-level|policy/i.test(error.message || '') ? 'Limite de 10 lugares favoritos.' : 'Não consegui salvar agora. Tente de novo.');
  await carregarFavs();
  S.favRot = ''; S.bFav = { msg: '', itens: [] };
  toast('Lugar salvo.');
  ir('ajustes');
}

function htmlAjustes() {
  const escuro = lerModo();
  const tg = (on, act) => `<button class="tgl ${on ? 'on' : ''}" data-act="${act}" aria-label="alternar"></button>`;
  const favs = S.favs.length
    ? `<div class="list">${S.favs.map((x, i) => `<div class="row"><span><b>${iconeFav(x.rotulo)} ${esc(x.rotulo)}</b><small>${esc(x.nome)}</small></span><button class="linkbtn" style="margin:0" data-act="fav-del" data-i="${i}">remover</button></div>`).join('')}</div>`
    : '<p class="hint">Salve Casa, Trabalho ou outros lugares e chame o carro com um toque.</p>';
  const busca = S.bFav.msg ? `<p class="hint">${esc(S.bFav.msg)}</p>` : '';
  const res = S.bFav.itens.length ? `<div class="list">${S.bFav.itens.map((r, i) => `<button class="row" data-act="fav-pick" data-i="${i}"><span><b>${esc(r.nome)}</b><small>${esc(r.sub || '')}</small></span></button>`).join('')}</div>` : '';
  return `<button class="back" data-act="ajustes-voltar">‹ Voltar</button><h2>Ajustes</h2>
    <div class="sec">Lugares favoritos</div>${favs}
    <div class="sec">Salvar um novo lugar</div>
    <label class="field"><span>Nome do lugar</span><input id="fRot" maxlength="24" placeholder="Casa, Trabalho, Mãe…" value="${esc(S.favRot)}"></label>
    <div class="favs"><button class="fav" data-act="fav-rot" data-v="Casa">${ic('casa')} Casa</button><button class="fav" data-act="fav-rot" data-v="Trabalho">${ic('maleta')} Trabalho</button></div>
    <div class="ai"><input id="qFav" placeholder="Buscar o endereço" autocomplete="off"><button data-act="fav-buscar" aria-label="Buscar">${ic('lupa')}</button></div>
    ${busca}${res}
    <button class="ghostbtn" data-act="fav-aqui">${ic('pino')} Usar onde estou agora</button>
    <button class="ghostbtn" style="margin-top:0" data-act="fav-embarque">Usar meu embarque: ${esc(S.origem.nome)}</button>
    <button class="ghostbtn" style="margin-top:0" data-act="fav-mapa">${ic('mapa')} Marcar no mapa</button>
    <div class="sec">Mapa e corrida</div>
    <div class="opc"><span>Tema escuro</span>${tg(escuro, 'p-escuro')}</div>
    <div class="opc" style="display:block"><span>Estilo do mapa</span><div class="seg" style="margin-top:8px">${Object.entries(ESTILOS).map(([k, v]) => `<button class="${mp && mp.estilo() === k ? 'on' : ''}" data-act="p-estilo" data-v="${k}">${v.nome}</button>`).join('')}</div></div>
    <div class="opc"><span>Vibração</span>${tg(vibracaoLigada(), 'p-vibrar')}</div>
    <div class="opc"><span>Carros online no mapa</span>${tg(S.pref.carros, 'p-carros')}</div>
    <div class="opc"><span>Sons de aviso</span>${tg(!emMudo(), 'p-som')}</div>
    <div class="sec">Avisos e segurança</div>
    ${(() => { const e = estadoPush(); return `<div class="opc"><span>Avisos no celular${e === 'ativo' ? '' : `<small>${esc(textoPush[e] || '')}</small>`}</span><button class="tgl ${e === 'ativo' ? 'on' : ''}" data-act="p-push" aria-label="alternar"></button></div>`; })()}
    <div class="opc"><span>Testar som e aviso</span><button class="linkbtn" style="margin:0" data-act="p-testar">testar</button></div>
    <div class="opc"><span>Motoristas bloqueados<small>${S.nBloq ? `${S.nBloq} bloqueado${S.nBloq > 1 ? 's' : ''}` : 'Ninguém bloqueado'}</small></span>${S.nBloq ? '<button class="linkbtn" style="margin:0" data-act="desbloquear-todos">desbloquear</button>' : ''}</div>
    <div class="sec">Conta</div>
    <button class="ghostbtn" data-act="perfil">${ic('pessoa')} Meu perfil e histórico</button>
    <a class="ghostbtn" style="margin-top:0" href="../termos/passageiro.html" target="_blank" rel="noopener">Termos de uso</a>
    <a class="ghostbtn" style="margin-top:0" href="../termos/privacidade.html" target="_blank" rel="noopener">Política de privacidade</a>
    <button class="ghostbtn" style="margin-top:0" data-act="sair">Sair da conta</button>`;
}

async function carregarRota(de, para) {
  const tok = ++S.tok;
  S.rotaPts = null;
  const pts = await rota(de, para);
  if (tok === S.tok) {
    S.rotaPts = pts;
    desenhar();
  }
}

async function aoClicarMapa(ll) {
  if (S.tela === 'mapa-origem') {
    definirOrigem('Ponto marcado no mapa', ll[0], ll[1]);
    const n = await reverso(ll[0], ll[1]);
    if (n && S.origem.lat === ll[0]) { S.origem.nome = n; render(); }
  } else if (S.tela === 'mapa-fav') {
    const n = await reverso(ll[0], ll[1]);
    salvarFav(n || 'Ponto marcado no mapa', ll[0], ll[1]);
  } else if (S.tela === 'mapa-destino' && S.ajustando) {
    // ajuste fino: mantém o endereço digitado, só troca o ponto
    const a = S.ajustando;
    S.ajustando = null;
    escolherDestino({ nome: a.nome, lat: ll[0], lng: ll[1], cidade: a.cidade || cidadeTarifa({ lat: ll[0], lng: ll[1] }) });
  } else if (S.tela === 'mapa-destino') {
    const d = { nome: 'Ponto marcado no mapa', lat: ll[0], lng: ll[1] };
    d.cidade = cidadeTarifa(d);
    escolherDestino(d);
    const n = await reverso(ll[0], ll[1]);
    if (n && S.destino && S.destino.lat === ll[0]) { S.destino.nome = n; render(); }
  }
}

/* ------------------------------------------------------------------ fluxo */
function render() {
  sincChat();
  pbtn.hidden = !S.perfil;
  if (S.perfil) pbtn.innerHTML = avatar(S.perfil, 40);
  const t = TELAS[S.tela] || TELAS.boot;
  sheet.className = 'sheet' + (t.full ? ' full' : '') + (S.tela === 'inicio' ? ' hubsheet' : '');
  sheet.innerHTML = (t.full ? '' : '<div class="alca" role="button" tabindex="0" aria-label="Recolher ou abrir o painel"></div>') + t.html();
  posFolha(!!S.folhaMin && !t.full);
  desenhar();
  if (S.tela === 'inicio') dicaTiles();
}
function ir(tela) { S.tela = tela; S.folhaMin = false; render(); }

/* ---- painel que o dedo arrasta: para baixo esconde (mais mapa), para cima abre ---- */
function alturaVisivel() {
  const alvo = sheet.querySelector('.emb') || sheet.querySelector('.hirow, h2');
  const y = alvo ? alvo.offsetTop + alvo.offsetHeight + 16 : 90;
  return Math.max(84, Math.min(y, sheet.offsetHeight - 40));
}
function posFolha(min) {
  S.folhaMin = min;
  sheet.classList.toggle('min', min);
  sheet.style.transform = min ? `translateY(${Math.max(0, sheet.offsetHeight - alturaVisivel())}px)` : '';
}
(function arrastarFolha() {
  let ini = null;
  sheet.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.alca') || sheet.classList.contains('full')) return;
    ini = { y: e.clientY, t: performance.now(), ult: e.clientY, tUlt: performance.now(), v: 0, mov: false, base: S.folhaMin ? Math.max(0, sheet.offsetHeight - alturaVisivel()) : 0 };
    sheet.classList.add('arrastando');
    try { e.target.setPointerCapture(e.pointerId); } catch (x) { /* ignora */ }
  });
  sheet.addEventListener('pointermove', (e) => {
    if (!ini) return;
    const agora = performance.now();
    ini.v = (e.clientY - ini.ult) / Math.max(1, agora - ini.tUlt);
    ini.ult = e.clientY; ini.tUlt = agora;
    const max = Math.max(0, sheet.offsetHeight - alturaVisivel());
    const dy = Math.max(0, Math.min(max, ini.base + (e.clientY - ini.y)));
    if (Math.abs(e.clientY - ini.y) > 5) ini.mov = true;
    sheet.style.transform = `translateY(${dy}px)`;
  });
  const fim = (e) => {
    if (!ini) return;
    const max = Math.max(0, sheet.offsetHeight - alturaVisivel());
    const dy = Math.max(0, Math.min(max, ini.base + (e.clientY - ini.y)));
    sheet.classList.remove('arrastando');
    let min;
    if (!ini.mov) min = !S.folhaMin;                      // toque na barrinha: alterna
    else if (Math.abs(ini.v) > 0.4) min = ini.v > 0;       // arrastada rápida: vai para o lado do gesto
    else min = dy > max / 2;                              // devagar: fica do lado mais perto
    ini = null;
    posFolha(min);
  };
  sheet.addEventListener('pointerup', fim);
  sheet.addEventListener('pointercancel', fim);
  sheet.addEventListener('keydown', (e) => { if (e.target.classList && e.target.classList.contains('alca') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); posFolha(!S.folhaMin); } });
  // escrever num campo com o painel escondido: abre de volta
  sheet.addEventListener('focusin', (e) => { if (S.folhaMin && e.target.matches && e.target.matches('input, textarea, select')) posFolha(false); });
})();

// Base de endereços com número (IBGE). Se o banco ainda não tem a tabela ou ela está vazia, a busca segue só com o mapa.
if (sb) {
  setBaseEnderecos(async ({ rua, numero, lat, lng }) => {
    const { data, error } = await sb.rpc('buscar_endereco', { p_rua: rua, p_numero: numero, p_lat: lat, p_lng: lng });
    if (error) throw error;
    return data;
  });
}

function escolherDestino(d) {
  if (S.origem.semGps) { S.destPendente = d; toast('Agora escolha de onde você sai.'); S.voltarOrigem = 'home'; S.bOrigem = { msg: '', itens: [] }; ir('embarque'); return; }
  S.destino = d;
  S.dividida = false;
  orcar();
  ir('confirmar');
  carregarRota([S.origem.lat, S.origem.lng], [d.lat, d.lng]);
}
function orcar() {
  S.orc = calcularPreco({ origem: S.origem, destino: S.destino, tarifa: tarifaDe(S.destino.cidade), dividida: S.dividida, ajustePct: pctAgora(), local: localCfg() });
}

async function buscar(inputId, alvo, fn) {
  const q = ($(inputId) || {}).value;
  if (!q || !q.trim()) { alvo.msg = 'Digite um endereço.'; alvo.itens = []; return render(); }
  const id = (alvo.seq = (alvo.seq || 0) + 1);   // ignora respostas de uma busca antiga
  alvo.msg = 'Buscando…'; alvo.itens = []; render();
  // a primeira fonte que responder já aparece; o resto melhora a lista quando chega
  const parcial = (itens) => { if (alvo.seq !== id) return; alvo.itens = itens; alvo.msg = ''; render(); const el = $(inputId); if (el) el.value = q; };
  try {
    const itens = await fn(q.trim(), parcial);
    if (alvo.seq !== id) return;
    alvo.itens = itens;
    alvo.msg = alvo.itens.length ? '' : 'Não achei esse lugar. Tente incluir a cidade.';
  } catch (e) {
    if (alvo.seq !== id) return;
    alvo.msg = 'Não consegui buscar agora. Verifique a internet e tente de novo.';
    alvo.itens = [];
  }
  render();
  const el = $(inputId); if (el) el.value = q;
}

async function acao(a, d) {
  switch (a) {
    case 'aba': S.aba = d.v; ir('auth'); break;
    case 'perfil': S.tela === 'perfil' ? ir(S.corrida && S.corrida.status !== 'cancelada' ? 'corrida' : telaInicial()) : abrirPerfil(); break;
    case 'inicio': ir('inicio'); break;
    case 'hub-aba': S.hubAba = d.v; render(); break;
    case 'pedir': ir('home'); setTimeout(() => { const i = $('#qDest'); if (i) i.focus(); }, 90); break;
    case 'pedir-de-novo': { const h = S.historico[+d.i]; if (h) escolherDestino({ nome: h.destino_nome, lat: +h.destino_lat, lng: +h.destino_lng, cidade: cidadeTarifa({ lat: +h.destino_lat, lng: +h.destino_lng }) }); break; }
    case 'p-hub': S.pref.hub = !S.pref.hub; salvarPref(); if (S.tela === 'inicio' && !S.pref.hub) ir('home'); else render(); break;
    case 'perfil-voltar': ir(S.corrida && ['buscando', 'aceita', 'chegou', 'em_andamento', 'finalizada'].includes(S.corrida.status) ? 'corrida' : telaInicial()); break;
    case 'sair': await sb.auth.signOut(); break;
    case 'excluir-abrir': ir('excluir'); break;
    case 'excluir-voltar': ir('perfil'); break;
    case 'excluir-ok': { const err = await excluirConta(sb, $('#exTxt')); if (err) return toast(err, 6000); toast('Conta excluída.', 4000); await sb.auth.signOut(); break; }

    // ajustes e favoritos
    case 'p-estilo': if (mp) mp.setEstilo(d.v); render(); break;
    case 'convidar': convidarAmigos(); break;
    case 'tiles-esq': case 'tiles-dir': { const el = $('#hubTiles'); if (el) el.scrollBy({ left: (act === 'tiles-dir' ? 1 : -1) * 260, behavior: 'smooth' }); break; }
    case 'p-testar': iniciarAudio(); avisoChegou(); toast(await testarAviso(sb), 9000); break;
    case 'p-push': {
      const e = estadoPush();
      if (e === 'ativo') await desativarPush(sb);
      else if (e === 'inativo') { const r = await ativarPush(sb); if (r !== 'ativo') toast(textoPush[r] || textoPush.erro, 6000); else toast('Avisos ativados neste aparelho.'); }
      else toast(textoPush[e] || textoPush.erro, 7000);
      render(); break;
    }
    case 'push-nao': try { localStorage.setItem('rj-push-no', '1'); } catch (e) { /* ignora */ } render(); break;
    case 'chat-abrir': chat.abrir(); ir('chat'); setTimeout(() => { chat.pintarLista(); const i = $('#chatTxt'); if (i) i.focus(); }, 60); break;
    case 'chat-voltar': chat.fechar(); ir('corrida'); break;
    case 'chat-enviar': { const i = $('#chatTxt'); if (i && (await chat.enviar(i.value))) { i.value = ''; i.focus(); } break; }
    case 'chat-rapida': await chat.enviar(d.v); break;
    case 'compartilhar': compartilhar(); break;
    case 'parar-comp': pararCompartilhar(); break;
    case 'outra': S.outra = !S.outra; render(); break;
    case 'denunciar': S.denMsg = ''; ir('denunciar'); break;
    case 'den-voltar': ir('corrida'); break;
    case 'den-motivo': S.denMotivo = d.v; render(); break;
    case 'den-bloq': S.denBloq = !S.denBloq; render(); break;
    case 'den-enviar': enviarDenuncia(); break;
    case 'bloquear': bloquearMotorista(); break;
    case 'desbloquear-todos': if (await confirmar('Desbloquear todos os motoristas?', '', { ok: 'Desbloquear' })) { await sb.from('bloqueios').delete().eq('user_id', S.uid); await carregarBloqueios(); render(); } break;
    case 'ajustes': S.bFav = { msg: '', itens: [] }; ir('ajustes'); break;
    case 'ajustes-voltar': ir(S.corrida && ['buscando', 'aceita', 'chegou', 'em_andamento', 'finalizada'].includes(S.corrida.status) ? 'corrida' : telaInicial()); break;
    case 'p-escuro': if (mp) mp.setEscuro(!lerModo()); else setModo(!lerModo()); render(); break;
    case 'p-fonte': setFonte(!lerFonte()); render(); break;
    case 'p-vibrar': setVibracao(!vibracaoLigada()); render(); break;
    case 'p-carros': S.pref.carros = !S.pref.carros; salvarPref(); render(); break;
    case 'p-som': alternarMudo(); render(); break;
    case 'p-pay': S.pref.pay = d.v; S.pay = d.v; salvarPref(); render(); break;
    case 'fav-rot': S.favRot = d.v; render(); break;
    case 'fav-buscar': { const q = ($('#qFav') || {}).value; if (!q || !q.trim()) { S.bFav = { msg: 'Digite um endereço.', itens: [] }; render(); break; }
      S.bFav = { msg: 'Buscando…', itens: [] }; render();
      try { const it = await buscarLugares(q.trim(), { perto: [S.origem.lat, S.origem.lng] }); S.bFav = { msg: it.length ? '' : 'Não achei esse lugar. Tente incluir a cidade.', itens: it.slice(0, 5) }; }
      catch (e) { S.bFav = { msg: 'Não consegui buscar agora.', itens: [] }; }
      render(); const el = $('#qFav'); if (el) el.value = q; break; }
    case 'fav-pick': { const r = S.bFav.itens[+d.i]; if (r) salvarFav(r.nome, r.lat, r.lng); break; }
    case 'fav-embarque': salvarFav(S.origem.nome, S.origem.lat, S.origem.lng); break;
    case 'fav-aqui':
      if (!navigator.geolocation) return toast('Este navegador não oferece localização.');
      navigator.geolocation.getCurrentPosition(async (pos) => {
        const la = +pos.coords.latitude.toFixed(5), lo = +pos.coords.longitude.toFixed(5);
        salvarFav((await reverso(la, lo)) || 'Minha localização', la, lo);
      }, () => toast('Não consegui pegar a localização. Libere o acesso no navegador.'), { enableHighAccuracy: true, timeout: 8000 });
      break;
    case 'fav-mapa': if (!(S.favRot || '').trim()) return toast('Dê um nome ao lugar primeiro (ex.: Casa).'); ir('mapa-fav'); break;
    case 'fav-del': { const x = S.favs[+d.i]; if (x && await confirmar(`Remover "${x.rotulo}"?`, '', { ok: 'Remover', perigo: true })) { await sb.from('locais_favoritos').delete().eq('id', x.id); await carregarFavs(); render(); } break; }
    case 'fav-ir': { const x = S.favs[+d.i]; if (x) escolherDestino({ nome: x.nome, lat: +x.lat, lng: +x.lng, cidade: cidadeTarifa({ lat: +x.lat, lng: +x.lng }) }); break; }

    // embarque
    case 'trocar-origem': S.voltarOrigem = S.tela; S.bOrigem = { msg: '', itens: [] }; ir('embarque'); break;
    case 'voltar-origem': S.destPendente = null; ir(S.voltarOrigem); break;
    case 'fav-origem': { const x = S.favs[+d.i]; if (x) definirOrigem(x.nome, +x.lat, +x.lng); break; }
    case 'embarque-voltar': ir('embarque'); break;
    case 'marcar-origem': ir('mapa-origem'); break;
    case 'buscar-origem': buscar('#qOrigem', S.bOrigem, (q, ap) => buscarLugares(q, { perto: [S.origem.lat, S.origem.lng], aoParcial: ap })); break;
    case 'pick-origem': { const r = S.bOrigem.itens[+d.i]; if (r) definirOrigem(r.nome, r.lat, r.lng); break; }
    case 'origem-padrao': definirOrigem(ORIGEM_PADRAO.nome, ORIGEM_PADRAO.lat, ORIGEM_PADRAO.lng); break;
    case 'gps': pegarGps(); break;

    // destino
    case 'cidade': {
      const nome = d.c;
      S.cidade = nome === CIDADE_BASE ? { cidade: nome, lat: CENTER[0], lng: CENTER[1] } : { ...S.tarifas[nome] };
      S.bRua = { msg: '', itens: [] };
      ir('cidade');
      break;
    }
    case 'voltar-home': ir('home'); break;
    case 'cidade-voltar': if (S.ajustando) { S.ajustando = null; ir('confirmar'); } else ir('home'); break;
    case 'aba2': S.aba2 = d.v; ir('home'); break;
    case 'precos': ir('precos'); break;
    case 'buscar-dest': buscar('#qDest', S.bDest, (q, ap) => buscarLugares(q, { perto: [S.origem.lat, S.origem.lng], aoParcial: ap })); break;
    case 'pick-dest': { const r = S.bDest.itens[+d.i]; if (r) escolherDestino({ nome: r.nome, lat: r.lat, lng: r.lng, cidade: cidadeTarifa(r), semNumero: r.semNumero, aprox: r.aprox }); break; }
    case 'centro-cidade': { const t = tarifaDe(S.cidade.cidade); escolherDestino({ nome: 'Centro de ' + t.cidade, lat: t.lat, lng: t.lng, cidade: t.cidade }); break; }
    case 'buscar-rua': buscar('#qRua', S.bRua, (q, ap) => buscarNaCidade(q, S.cidade, { aoParcial: ap })); break;
    case 'pick-rua': { const r = S.bRua.itens[+d.i]; if (r) escolherDestino({ nome: r.nome, lat: r.lat, lng: r.lng, cidade: S.cidade.cidade, semNumero: r.semNumero, aprox: r.aprox }); break; }
    case 'marcar-destino': ir('mapa-destino'); break;
    case 'buscar-outro': buscar('#qOutro', S.bOutro, (q) => buscarEndereco(q)); break;
    case 'pick-outro': { const r = S.bOutro.itens[+d.i]; if (r) escolherDestino({ nome: r.nome, lat: r.lat, lng: r.lng, cidade: null, semNumero: r.semNumero, aprox: r.aprox }); break; }
    case 'voltar-destino': S.rotaPts = null; S.aba2 = 'destino'; ir('home'); break;
    case 'ajustar-ponto': S.ajustando = { nome: S.destino.nome, lat: S.destino.lat, lng: S.destino.lng, cidade: S.destino.cidade }; S.cidade = S.cidade || { cidade: S.destino.cidade || CIDADE_BASE, lat: S.destino.lat, lng: S.destino.lng }; ir('mapa-destino'); break;

    // confirmação
    case 'pay': S.pay = d.v; S.pref.pay = d.v; salvarPref(); render(); break;
    case 'dividir': S.dividida = !S.dividida; orcar(); render(); break;
    case 'chamar': chamar(); break;

    // corrida
    case 'cancelar': cancelar(); break;
    case 'sos': S.sos = true; render(); break;
    case 'sos-off': S.sos = false; render(); break;
    case 'estrela': S.estrelas = +d.v; render(); break;
    case 'gorjeta': S.gorjeta = S.gorjeta === +d.v ? 0 : +d.v; render(); break;
    case 'concluir': concluir(); break;
    case 'fim': fimDaCorrida(); break;

    // perfil
    case 'salvar-perfil': salvarPerfil(); break;
    case 'recibo': S.reciboVolta = S.tela === 'inicio' ? 'inicio' : 'perfil'; S.recibo = +d.i; ir('recibo'); break;
    case 'recibo-voltar': S.reciboVolta === 'inicio' ? ir('inicio') : abrirPerfil(); break;
  }
}

function definirOrigem(nome, lat, lng) {
  S.origem = { nome, lat, lng };
  if (S.destPendente && S.voltarOrigem === 'home') {   // a pessoa já tinha escolhido o destino: segue direto para o preço
    const d = S.destPendente; S.destPendente = null; S.bOrigem = { msg: '', itens: [] };
    atualizarFrota(); escolherDestino(d); return;
  }
  if (S.voltarOrigem === 'home') S.aba2 = 'destino';
  S.bOrigem = { msg: '', itens: [] };
  ir(S.voltarOrigem);
  atualizarFrota();
  if (S.voltarOrigem === 'confirmar' && S.destino) { orcar(); render(); carregarRota([lat, lng], [S.destino.lat, S.destino.lng]); }
}
function pegarGps() {
  if (!navigator.geolocation) return toast('Este navegador não oferece localização.');
  S.bOrigem.msg = 'Pegando sua localização…'; render();
  navigator.geolocation.getCurrentPosition(
    (pos) => definirOrigem('Minha localização', +pos.coords.latitude.toFixed(5), +pos.coords.longitude.toFixed(5)),
    () => { S.bOrigem.msg = 'Não consegui pegar a localização. Libere o acesso no navegador ou busque o endereço.'; render(); },
    { enableHighAccuracy: true, timeout: 8000 });
}

async function chamar() {
  iniciarAudio();
  if (S.outra && !S.paraNome.trim()) return toast('Digite o nome de quem vai no carro.');
  const b = $('#bChamar');
  if (b) b.disabled = true;
  // O preço pode ter mudado desde que a tela abriu (noite, chuva, demanda). Se mudou, mostra o novo e pede para confirmar.
  const visto = S.orc.precoFinal;
  await atualizarAjuste(); orcar();
  if (S.orc.precoFinal !== visto) {
    render();
    toast(`O preço mudou para ${brl(S.orc.precoFinal)}. Confira e toque em chamar de novo.`, 6000);
    return;
  }
  try {
    const { data: id, error } = await sb.rpc('criar_corrida', {
      p_origem_nome: S.origem.nome, p_origem_lat: S.origem.lat, p_origem_lng: S.origem.lng,
      p_destino_nome: S.destino.nome, p_destino_lat: S.destino.lat, p_destino_lng: S.destino.lng,
      p_cidade_destino: tarifaDe(S.destino.cidade) ? S.destino.cidade : null,
      p_pagamento: S.pay, p_dividida: S.dividida && S.orc.podeDividir, p_preco_visto: S.orc.precoFinal,
    });
    if (error) {
      if (/PRECO_MUDOU/.test(error.message || '')) {
        await atualizarAjuste(); orcar(); render();
        toast(`O preço mudou para ${brl(S.orc.precoFinal)}. Confira e toque em chamar de novo.`, 6000);
        if (b) b.disabled = false;
        return;
      }
      throw error;
    }
    if (S.outra && S.paraNome.trim()) await sb.rpc('definir_para_quem', { p_corrida: id, p_nome: S.paraNome.trim() });
    const { data: c, error: e2 } = await sb.from('corridas').select('*').eq('id', id).single();
    if (e2) throw e2;
    S.compartilhando = false;
    S.corrida = c; S.estrelas = 0; S.gorjeta = 0; S.sos = false; S.mot = null; S.motPerfil = null;
    if (Number(c.preco) !== Number(S.orc.precoFinal)) toast(`O preço final ficou ${brl(c.preco)} (calculado no servidor).`);
    await carregarParceiro();
    assinar();
    ir('corrida');
  } catch (e) {
    toast(msgErro(e));
    if (b) b.disabled = false;
  }
}

async function cancelar() {
  if (!(await confirmar('Cancelar a corrida?', '', { ok: 'Cancelar corrida', cancelar: 'Continuar', perigo: true }))) return;
  const { error } = await sb.rpc('cancelar_corrida', { p_id: S.corrida.id });
  if (error) return toast(msgErro(error));
  const { data } = await sb.from('corridas').select('*').eq('id', S.corrida.id).single();
  if (data) S.corrida = data;
  render();
}

async function concluir() {
  if (S.estrelas) await sb.rpc('avaliar_corrida', { p_id: S.corrida.id, p_nota: S.estrelas });
  if (S.gorjeta) {
    const { error } = await sb.rpc('dar_gorjeta', { p_id: S.corrida.id, p_valor: S.gorjeta });
    if (error) toast(error.message && error.message.includes('dar_gorjeta') ? 'A gorjeta ainda não está ligada neste app.' : 'Não consegui registrar a gorjeta. Combine direto com o motorista.', 5000);
    else toast(`Gorjeta de ${brl(S.gorjeta)} avisada ao motorista.`, 4000);
  }
  fimDaCorrida();
}
function fimDaCorrida() {
  pararAssinaturas();
  S.corrida = null; S.mot = null; S.motPerfil = null; S.codigo = null; S.rotaPts = null; S.destino = null; S.origem = { ...ORIGEM_VAZIA }; S.destPendente = null; S.sos = false; S.eta = null; S.etaRef = null; S.motLugar = ''; S.motLugarRef = null; S.outra = false; S.paraNome = ''; S.compartilhando = false;
  atualizarFrota();
  carregarHist();
  ir(telaInicial());
}

/* ------------------------------------------------------------------ tempo real */
async function carregarParceiro() {
  const c = S.corrida;
  if (!c) return;
  const { data: k } = await sb.from('corrida_codigos').select('codigo').eq('corrida_id', c.id).maybeSingle();
  S.codigo = k ? k.codigo : null;
  if (c.motorista_id) {
    const [{ data: p }, { data: m }] = await Promise.all([
      sb.from('profiles').select('nome,foto_url').eq('id', c.motorista_id).maybeSingle(),
      sb.from('motoristas').select('veiculo_modelo,veiculo_cor,placa,nota_media,lat,lng,status,total_corridas').eq('id', c.motorista_id).maybeSingle(),
    ]);
    S.motPerfil = p; S.mot = m;
    assinarMotorista(c.motorista_id);
    atualizarEta(true);
  } else {
    S.mot = null; S.motPerfil = null;
  }
}

function pararAssinaturas() {
  if (canal) { sb.removeChannel(canal); canal = null; }
  if (canalMot) { sb.removeChannel(canalMot); canalMot = null; }
  if (poll) { clearInterval(poll); poll = null; }
}

function assinar() {
  pararAssinaturas();
  const id = S.corrida.id;
  canal = sb.channel('corrida-' + id)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'corridas', filter: 'id=eq.' + id }, (p) => aoMudar(p.new))
    .subscribe();
  // plano B: se o tempo real cair, confere a cada 5 s
  poll = setInterval(async () => {
    if (!S.corrida) return;
    const { data } = await sb.from('corridas').select('*').eq('id', S.corrida.id).maybeSingle();
    if (data) aoMudar(data);
    if (S.mot && S.corrida && S.corrida.motorista_id) {
      const { data: m } = await sb.from('motoristas').select('lat,lng').eq('id', S.corrida.motorista_id).maybeSingle();
      if (m && (m.lat !== S.mot.lat || m.lng !== S.mot.lng)) { S.mot = { ...S.mot, ...m }; desenhar(); atualizarEta(); }
    }
  }, 5000);
}

function assinarMotorista(motId) {
  if (canalMot) sb.removeChannel(canalMot);
  canalMot = sb.channel('mot-' + motId)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'motoristas', filter: 'id=eq.' + motId }, (p) => {
      if (S.mot) {
        // o carro desliza durante o mesmo tempo que levou entre uma posição e outra: movimento contínuo, sem pulos nem paradas
        const agora = performance.now();
        S.msCarro = S.tPosMot ? Math.max(900, Math.min(4500, agora - S.tPosMot)) : undefined;
        S.tPosMot = agora;
        S.mot = { ...S.mot, lat: p.new.lat, lng: p.new.lng }; desenhar(); atualizarEta();
      }
    })
    .subscribe();
}

async function aoMudar(nova) {
  const antes = S.corrida;
  if (!antes || nova.id !== antes.id) return;
  const mudouMot = nova.motorista_id !== antes.motorista_id;
  const mudouStatus = nova.status !== antes.status;
  if (!mudouMot && !mudouStatus) return;
  S.corrida = nova;
  if (mudouMot) await carregarParceiro();
  if (mudouStatus && (nova.status === 'finalizada' || nova.status === 'cancelada')) pararAssinaturas();
  if (mudouStatus && nova.status === 'chegou') avisoChegou(); else if (mudouStatus && nova.status === 'aceita') aviso();
  if (mudouStatus) { S.eta = null; S.etaRef = null; }
  if (S.tela === 'chat' && ['finalizada', 'cancelada'].includes(nova.status)) S.tela = 'corrida';
  if (S.tela === 'corrida') render();
  if (mudouStatus) atualizarEta(true);
}

/* ------------------------------------------------------------------ perfil */
async function abrirPerfil() {
  ir('perfil');
  const { data } = await sb.from('corridas').select('*').eq('passageiro_id', S.uid).eq('status', 'finalizada').order('criado_em', { ascending: false }).limit(10);
  S.historico = data || [];
  if (S.tela === 'perfil') render();
}

async function salvarPerfil() {
  const nome = $('#pNome').value.trim();
  if (nome.length < 3) return toast('Informe seu nome completo.');
  const tel = digits($('#pTel').value), emTel = digits($('#pEmTel').value);
  if (tel && tel.length < 10) return toast('Celular inválido.');
  if (emTel && emTel.length < 10) return toast('Celular de emergência inválido.');
  const [a, b] = await Promise.all([
    sb.from('profiles').update({ nome }).eq('id', S.uid),
    sb.from('dados_privados').update({ telefone: tel || null, emergencia_nome: $('#pEmNome').value.trim() || null, emergencia_telefone: emTel || null }).eq('id', S.uid),
  ]);
  if (a.error || b.error) return toast('Não consegui salvar. Tente de novo.');
  S.perfil.nome = nome;
  S.privado = { ...S.privado, telefone: tel, emergencia_nome: $('#pEmNome').value.trim(), emergencia_telefone: emTel };
  toast('Perfil salvo.');
  render();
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
    S.perfil.foto_url = url;
    render();
  } catch (e) {
    toast('Não consegui enviar a foto: ' + msgErro(e));
  }
}

/* ------------------------------------------------------------------ login / cadastro */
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
  } catch (e) {
    setErro(msgErro(e));
    b.disabled = false;
  }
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
  const r = await sb.rpc('cadastrar_conta', { p_cpf: digits(cpf), p_senha: senha, p_nome: nome, p_telefone: tel, p_role: 'passageiro', p_termos: VERSAO_TERMOS });
  if (r.error) { setErro(msgCad(r.error)); b.disabled = false; return; }
  if (typeof r.data === 'string' && r.data !== 'ok') { setErro(r.data); b.disabled = false; return; }
  // conta criada: entra direto (o "e-mail" interno é o CPF)
  const { error } = await sb.auth.signInWithPassword({ email: digits(cpf) + '@cpf.rotajusta.app', password: senha });
  if (error) { setErro(msgAuth(error, 'login')); b.disabled = false; }
}

/* ------------------------------------------------------------------ início */
function resetar() {
  pararAssinaturas();
  if (chat) { chat.parar(); chat = null; }
  if (tFrota) { clearInterval(tFrota); tFrota = null; }
  Object.assign(S, { frota: [], nOnline: null, favs: [], recentes: [], eta: null, etaRef: null, motLugar: '', uid: null, perfil: null, privado: null, corrida: null, mot: null, motPerfil: null, codigo: null, destino: null, rotaPts: null, historico: [], origem: { ...ORIGEM_VAZIA }, destPendente: null });
}

async function iniciarSessao() {
  if (iniciando) return;
  iniciando = true;
  try {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { S.tela = 'auth'; return render(); }
    S.uid = session.user.id;
    const { data: perfil } = await sb.from('profiles').select('*').eq('id', S.uid).maybeSingle();
    if (!perfil) { await sb.auth.signOut(); return toast('Conta não encontrada.'); }
    if (perfil.role !== 'passageiro' && perfil.role !== 'admin') {
      await sb.auth.signOut();
      S.aba = 'login'; S.tela = 'auth'; render();
      return toast('Esta conta é de motorista. Use o app do motorista.');
    }
    S.perfil = perfil;
    const [{ data: tar }, { data: priv }, { data: ativas }] = await Promise.all([
      sb.from('tarifas_cidades').select('*').eq('ativa', true),
      sb.from('dados_privados').select('*').eq('id', S.uid).maybeSingle(),
      sb.from('corridas').select('*').eq('passageiro_id', S.uid).in('status', ['buscando', 'aceita', 'chegou', 'em_andamento']).order('criado_em', { ascending: false }).limit(1),
    ]);
    if (tar && tar.length) S.tarifas = Object.fromEntries(tar.map((t) => [t.cidade, { ...t, lat: +t.lat, lng: +t.lng, base: +t.base, raio_km: +t.raio_km, km_extra: +t.km_extra }]));
    S.privado = priv;
    if (chat) chat.parar();
    chat = criarChat({
      sb, uid: S.uid,
      rapidas: ['Estou na porta', 'Já estou saindo', 'Pode esperar um pouco?'],
      aoNova: (m) => { toast((S.motPerfil ? S.motPerfil.nome.split(' ')[0] : 'Motorista') + ': ' + String(m.texto).slice(0, 80), 6000); aviso(); pintarBtnChat(); },
      aoAtualizar: () => { if (S.tela === 'chat') chat.pintarLista(); pintarBtnChat(); },
    });
    carregarBloqueios();
    if (estadoPush() === 'ativo') ativarPush(sb, true);
    carregarFavs().then(() => { if (S.tela === 'home' || S.tela === 'inicio') render(); });
    iniciarFrota();
    if (ativas && ativas[0]) {
      S.corrida = ativas[0];
      await carregarParceiro();
      assinar();
      carregarRota([S.corrida.origem_lat, S.corrida.origem_lng], [S.corrida.destino_lat, S.corrida.destino_lng]);
      S.tela = 'corrida';
    } else {
      S.tela = telaInicial();
    }
    render();
    carregarHist();
  } finally {
    iniciando = false;
  }
}

if (sb) { atualizarAjuste(); setInterval(atualizarAjuste, 60000); }
if (sb) carregarConfig(sb).then((c) => { S.cfg = c || {}; if (S.destino && S.tela === 'confirmar') orcar(); if (S.tela === 'home' || S.tela === 'inicio' || S.tela === 'confirmar') render(); });
ouvir(sheet, acao);
ouvir(pbtn, acao);
sheet.addEventListener('submit', (e) => {
  e.preventDefault();
  if (e.target.id === 'fLogin') fazerLogin();
  if (e.target.id === 'fCad') fazerCadastro();
});
sheet.addEventListener('input', (e) => {
  if (e.target.id === 'cpf') e.target.value = formatCpf(e.target.value);
  if (e.target.id === 'fRot') S.favRot = e.target.value;
  if (e.target.id === 'paraNome') S.paraNome = e.target.value;
  if (['tel', 'pTel', 'pEmTel'].includes(e.target.id)) e.target.value = formatTel(e.target.value);
});
sheet.addEventListener('change', (e) => {
  if (e.target.id === 'foto' && e.target.files[0]) trocarFoto(e.target.files[0]);
});
sheet.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  const m = { qOutro: 'buscar-outro', qRua: 'buscar-rua', qOrigem: 'buscar-origem', qDest: 'buscar-dest', chatTxt: 'chat-enviar' }[e.target.id];
  if (m) { e.preventDefault(); acao(m, {}); }
});

(async function boot() {
  render();
  mostrarIntro();   // só na primeira vez neste aparelho
  if (!configured || !sb) { S.tela = 'setup'; return render(); }
  sb.auth.onAuthStateChange((ev, session) => {
    // não faça chamadas ao Supabase direto aqui dentro (trava); agende
    if (ev === 'SIGNED_OUT') { setTimeout(() => { resetar(); S.aba = 'login'; S.tela = 'auth'; render(); }, 0); }
    else if (ev === 'SIGNED_IN' && session && session.user.id !== S.uid) setTimeout(iniciarSessao, 0);
  });
  await iniciarSessao();
})();
