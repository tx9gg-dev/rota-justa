import { sb, configured } from '../shared/supabase.js';
import { CENTER, CIDADE_BASE, VERSAO_TERMOS } from '../shared/config.js';
import { msgAuth, $, esc, brl, km1, toast, avatar, fmtData, ouvir, reduzirFoto, LOGO } from '../shared/ui.js';
import { isValidCpf, formatCpf, formatTel, digits, maskCpf } from '../shared/cpf.js';
import { TARIFAS_PADRAO, LOCAL, calcularPreco, hav } from '../shared/pricing.js';
import { iniciarAudio, aviso } from '../shared/som.js';
import { buscarEndereco, buscarLugares, buscarNaCidade, reverso, rotaRuas } from '../shared/geo.js';
import { carregarConfig, configLocal } from '../shared/tema.js';
import { criarMapa, limpar, ponto, destino as pinoDestino, linha, enquadrar, moverCarro, removerCarro, numerado, encurtarLinha, rotaDoCarro, frotaNoMapa, limparFrota, pulso, pontoVoce } from '../shared/map.js';
import { prepararRota, projetar, minutosAte, fmtDist, fmtMin } from '../shared/nav.js';
import { lerAparencia, definirAparencia } from '../shared/tema.js';
import { carregar as carregarFavoritos, salvar as salvarFavorito, apagar as apagarFavorito, recentesDe } from '../shared/favoritos.js';
import { IC } from '../shared/icones.js';
import { lerPrefs, salvarPref } from '../shared/prefs.js';
import { htmlAuth, campoSenha } from '../shared/auth-ui.js';
import { manterTela } from '../shared/voz.js';

const sheet = $('#sheet');
const pbtn = $('#pbtn');
const PAG = { pix: 'Pix', debito: 'Débito', credito: 'Crédito', dinheiro: 'Dinheiro' };
const ORIGEM_PADRAO = { nome: 'Centro de ' + CIDADE_BASE, lat: CENTER[0], lng: CENTER[1] };

const S = {
  tela: 'boot', aba: 'login', uid: null, perfil: null, privado: null, tarifas: TARIFAS_PADRAO,
  origem: { ...ORIGEM_PADRAO }, voltarOrigem: 'home', aba2: 'destino', campo: 'destino', txtOrigem: null, txtDest: null, gerFav: false, bDest: { msg: '', itens: [] }, cfg: configLocal(),
  cidade: null, destino: null, orc: null, dividida: false, pay: 'pix',
  bOutro: { msg: '', itens: [] }, bRua: { msg: '', itens: [] }, bOrigem: { msg: '', itens: [] },
  rotaPts: null, rotaFalhou: false, rotaBuscando: false, corrida: null, codigo: null, mot: null, motPerfil: null,
  estrelas: 0, sos: false, historico: [], recibo: null, tok: 0,
  prox: [], proxOff: false, rotaMot: null, rotaMotFase: '', rotaMotEm: 0, tokMot: 0, avisouPerto: false,
  recentes: [], salvarAberto: false, definirFav: null, favoritos: [], favoritosLocal: false, favoritosErro: false, prefs: lerPrefs(),
};
const mp = criarMapa($('#map'), aoClicarMapa);
let canal = null, canalMot = null, poll = null, iniciando = false;

const tarifaDe = (cidade) => (cidade && S.tarifas[cidade]) || null;
const primeiroNome = () => ((S.perfil && S.perfil.nome) || '').split(' ')[0] || '';
const msgErro = (e) => (e && e.message) || 'Algo deu errado. Tente de novo.';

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
    html: () => htmlAuth({ papel: 'passageiro', aba: S.aba, formulario: S.aba === 'cadastro' ? formCadastro() : formLogin() }),
  },

  confirme: {
    full: true,
    html: () => `<div class="authhead">${LOGO}<h1>Quase lá</h1><p>Enviamos um e-mail de confirmação. Abra o e-mail, confirme e volte aqui para entrar.</p></div>
      <button class="btn teal" data-act="aba" data-v="login">Ir para o login</button>`,
  },

  home: { html: () => htmlHome() },

  precos: {
    html: () => `<button class="back" data-act="voltar-home">‹ Voltar</button><h2>Preços por cidade</h2>
      <p class="hint">O preço é fechado antes de você chamar. A tarifa cobre até o raio indicado, a partir do centro da cidade. Depois disso soma-se o valor por km extra.</p>
      <table class="tabela"><tr><th>Cidade</th><th>Tarifa</th><th>Até</th><th>Km extra</th></tr>
      ${Object.values(S.tarifas).sort((a, b) => a.base - b.base).map((t) => `<tr><td><b>${esc(t.cidade)}</b></td><td>${brl(t.base)}</td><td>${km1(t.raio_km)} km</td><td>${brl(t.km_extra)}</td></tr>`).join('')}</table>
      <div class="note" style="background:var(--mint);color:var(--ink)">Dentro de ${esc(CIDADE_BASE)} e em destinos sem tarifa própria, o preço é pela distância (R$ ${String(localCfg().base).replace('.', ',')} até ${String(localCfg().franquia).replace('.', ',')} km, depois ${brl(localCfg().km)} por km).</div>`,
  },

  embarque: {
    html: () => `<button class="back" data-act="voltar-origem">‹ Voltar</button><h2>Onde você embarca?</h2>
      <div class="ai"><input id="qOrigem" placeholder="Buscar endereço de embarque" autocomplete="off"><button data-act="buscar-origem" aria-label="Buscar">⌕</button></div>
      ${listaLugares(S.bOrigem, 'pick-origem')}
      <button class="ghostbtn" data-act="gps">📍 Usar minha localização</button>
      <button class="ghostbtn" style="margin-top:0" data-act="marcar-origem">🗺 Marcar no mapa</button>
      <button class="ghostbtn" style="margin-top:0" data-act="origem-padrao">Centro de ${esc(CIDADE_BASE)}</button>`,
  },

  'mapa-origem': {
    html: () => `<button class="back" data-act="embarque-voltar">‹ Cancelar</button><h2>Toque no mapa</h2><div class="note">Dê zoom e toque no ponto exato onde você quer embarcar.</div>`,
  },
  'mapa-destino': {
    html: () => `<button class="back" data-act="cidade-voltar">‹ Cancelar</button><h2>Toque no mapa</h2><div class="note">Dê zoom e toque na casa ou no lugar exato em ${esc(S.cidade ? S.cidade.cidade : 'destino')}.</div>`,
  },

  cidade: {
    html: () => {
      const c = S.cidade;
      const t = tarifaDe(c.cidade);
      return `<button class="back" data-act="voltar-home">‹ Voltar</button><h2>${esc(c.cidade)}</h2>
      ${t
        ? `<div class="note" style="background:var(--mint);color:var(--ink)">Tarifa de ${esc(c.cidade)}: <b>${brl(t.base)}</b> até ${km1(t.raio_km)} km do centro. Depois disso, <b>${brl(t.km_extra)} por km extra</b>. Rua mais longe do centro, tarifa um pouco maior.</div>
           <button class="row" data-act="centro-cidade"><span><b>Centro de ${esc(c.cidade)}</b><small>Preço fixo</small></span><em>${brl(t.base)}</em></button>`
        : `<div class="note" style="background:var(--mint);color:var(--ink)">Dentro da cidade o preço é pela distância (mínimo ${brl(8)}).</div>`}
      <h4>Digite a rua ou o local em ${esc(c.cidade)}</h4>
      <div class="ai"><input id="qRua" placeholder="Ex: Rua Ramiro da Silva Rocha, 66" autocomplete="off"><button data-act="buscar-rua" aria-label="Buscar">⌕</button></div>
      ${blocoBusca(S.bRua, 'pick-rua', true)}
      <button class="ghostbtn" data-act="marcar-destino">🗺 Marcar no mapa</button>`;
    },
  },

  confirmar: {
    html: () => {
      const o = S.orc;
      const [reais, cent] = brl(o.precoFinal).replace('R$', '').trim().split(',');
      const PAGIC = { pix: IC.pix, debito: IC.cartao, credito: IC.cartao, dinheiro: IC.dinheiro };
      return `<div class="barra"><button class="vlt" data-act="voltar-destino" aria-label="Voltar">${IC.voltar}</button><h2>Sua corrida</h2>
          <button class="vlt ${S.salvarAberto ? 'on' : ''}" data-act="salvar-abrir" aria-label="Salvar este destino" aria-expanded="${S.salvarAberto}">${IC.estrela}</button></div>
      ${S.salvarAberto ? `<div class="salvar-linha"><button data-act="salvar-fav" data-v="casa"><i>${IC.casa}</i>Casa</button><button data-act="salvar-fav" data-v="trabalho"><i>${IC.maleta}</i>Trabalho</button><button data-act="salvar-fav" data-v="outro"><i>${IC.estrela}</i>Outro nome</button></div>` : ''}
      <div class="trajeto">
        <i class="tr-o"></i><u></u><i class="tr-d"></i>
        <button class="t-o" data-act="trocar-origem"><small>Saindo de</small><b>${esc(S.origem.nome)}</b></button>
        <button class="t-d" data-act="voltar-destino"><small>Indo para</small><b>${esc(S.destino.nome)}</b></button>
      </div>
      <div id="avisoRota">${htmlAvisoRota()}</div>
      ${S.destino.semNumero ? '<p class="aviso-num">Esse endereço não tem o número exato no mapa.</p>' : ''}
      <button class="linkbtn miudo ajuste" data-act="ajustar-ponto">${IC.pino} Ajustar o ponto no mapa</button>
      <div class="ticket">
        <div class="tk-topo">
          <span class="selo">${IC.cadeado} Preço fechado</span>
          <div class="valor"><sup>R$</sup>${reais}<sub>,${cent || '00'}</sub></div>
          <p>${km1(o.km)} km · não muda no caminho, nem com trânsito</p>
        </div>
        <div class="perf"></div>
        <details class="tk-base"><summary>Como chegamos nesse valor</summary><div class="conta">${linhasConta(o)}</div></details>
      </div>
      ${o.podeDividir ? `<div class="share"><span><b>Dividir o carro</b><small>Até 3 pessoas, cada uma paga 35% menos</small></span><button class="sw ${S.dividida ? 'on' : ''}" data-act="dividir" aria-label="Dividir"><i></i></button></div>` : ''}
      <div class="seg" role="radiogroup" aria-label="Como você vai pagar">${Object.entries(PAG).map(([k, v]) => `<button role="radio" aria-checked="${S.pay === k}" class="${S.pay === k ? 'on' : ''}" data-act="pay" data-v="${k}"><i>${PAGIC[k]}</i>${v}</button>`).join('')}</div>
      <p class="paga-direto">Você paga direto ao motorista, no fim da corrida.</p>
      <button class="btn" id="bChamar" data-act="chamar">Chamar motorista</button>`;
    },
  },

  corrida: { html: htmlCorrida },
  perfil: { full: true, html: htmlPerfil },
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

const saudacao = () => { const h = new Date().getHours(); return h < 5 ? 'Boa madrugada' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'; };
const ROTULO_DEF = { casa: 'casa', trabalho: 'o trabalho' };

function htmlHome() {
  const aviso = S.cfg && S.cfg.aviso ? `<div class="aviso">${esc(S.cfg.aviso)}</div>` : '';
  const o = S.campo === 'origem';
  const vDest = S.txtDest || '';
  const placeholder = S.definirFav ? `Endereço d${S.definirFav === 'casa' ? 'e casa' : 'o trabalho'}` : 'Para onde vamos?';
  const campo = o
    ? `<label class="busca on" id="cOrigem"><i class="bi">${IC.pino}</i>
         <input id="qOrigem" value="${esc(S.txtOrigem || '')}" placeholder="De onde você sai?" autocomplete="off" autocapitalize="words" enterkeyhint="search" aria-label="Embarque">
         <button class="acao" data-act="campo-destino" aria-label="Cancelar troca de embarque" type="button">${IC.fechar}</button></label>`
    : `<label class="busca on" id="cDest"><i class="bi">${IC.lupa}</i>
         <input id="qDest" value="${esc(vDest)}" placeholder="${placeholder}" autocomplete="off" autocapitalize="words" enterkeyhint="search" aria-label="Para onde">
         ${vDest ? `<button class="acao" data-act="limpar-campo" data-c="destino" aria-label="Limpar" type="button">${IC.fechar}</button>` : `<button class="acao" data-act="marcar-destino" aria-label="Escolher no mapa" type="button">${IC.mapa}</button>`}</label>`;
  const saindo = o ? '<p class="saindo-dica">Digite o endereço de embarque</p>'
    : `<button class="saindo" data-act="editar-origem" type="button"><i class="pt"></i><span>Saindo de <b id="origemNome">${esc(S.origem.nome)}</b></span><u>trocar</u></button>`;
  return `<div class="grab"></div>${aviso}
    <p class="oi"><span>${saudacao()}, ${esc(primeiroNome())}</span><span class="prox" id="proxinfo">${textoProx()}</span></p>
    ${campo}${saindo}
    <div id="res">${htmlResultados()}</div>`;
}
/** O que aparece embaixo da busca: resultados enquanto digita; senão, lugares salvos, recentes e a promessa do app. */
function htmlResultados() {
  const o = S.campo === 'origem';
  const b = o ? S.bOrigem : S.bDest;
  if (b.itens.length || b.msg) return listaLugares(b, o ? 'pick-origem' : 'pick-dest', !o);
  if (o) {
    return `<div class="lista-ac">
      <button data-act="gps"><i>${IC.alvo}</i><span><b>Minha localização</b><small>Usar o GPS do celular</small></span></button>
      <button data-act="marcar-origem"><i>${IC.mapa}</i><span><b>Escolher no mapa</b><small>Tocar no ponto exato</small></span></button>
      <button data-act="origem-padrao"><i>${IC.pino}</i><span><b>Centro de ${esc(CIDADE_BASE)}</b><small>Ponto de referência</small></span></button></div>`;
  }
  return `${htmlFavoritos()}${htmlRecentes()}
    <p class="promessa"><i>${IC.cadeado}</i><span>Preço fechado antes de chamar. Você paga direto ao motorista. <button class="linkbtn miudo" data-act="precos">Ver tabela</button></span></p>`;
}
function atualizarResultados() {
  const el = $('#res');
  if (el) el.innerHTML = htmlResultados();
  desenhar();
}
let tBusca = null, tokBusca = 0;
/** Busca enquanto a pessoa digita (espera 0,5 s parada), sem refazer a tela e sem perder o cursor. */
function digitando(campo, texto) {
  S.campo = campo;
  if (campo === 'origem') S.txtOrigem = texto; else S.txtDest = texto;
  const alvo = campo === 'origem' ? S.bOrigem : S.bDest;
  clearTimeout(tBusca);
  if (texto.trim().length < 3) { tokBusca++; alvo.itens = []; alvo.msg = ''; atualizarCampos(); return atualizarResultados(); }
  atualizarCampos();
  tBusca = setTimeout(() => buscaAoVivo(campo), 500);
}
async function buscaAoVivo(campo) {
  clearTimeout(tBusca);
  const alvo = campo === 'origem' ? S.bOrigem : S.bDest;
  const q = ((campo === 'origem' ? S.txtOrigem : S.txtDest) || '').trim();
  if (q.length < 2) { alvo.msg = 'Digite o endereço.'; alvo.itens = []; return atualizarResultados(); }
  const tok = ++tokBusca;
  alvo.msg = 'Buscando…'; alvo.itens = []; atualizarResultados();
  try {
    const itens = await buscarLugares(q, { perto: [S.origem.lat, S.origem.lng] });
    if (tok !== tokBusca) return;
    alvo.itens = itens;
    alvo.msg = itens.length ? '' : 'Não achei esse endereço. Confira o nome da rua ou acrescente a cidade.';
  } catch (e) {
    if (tok !== tokBusca) return;
    alvo.msg = 'Não consegui buscar agora. Verifique a internet e tente de novo.'; alvo.itens = [];
  }
  atualizarResultados();
}
/** Mostra ou esconde o botão de limpar do campo de destino (sem refazer a tela). */
function atualizarCampos() {
  const d = $('#cDest');
  if (!d) return;
  const x = d.querySelector('.acao');
  const tem = !!S.txtDest;
  if (x && x.dataset.act === 'marcar-destino' && tem) { x.dataset.act = 'limpar-campo'; x.dataset.c = 'destino'; x.setAttribute('aria-label', 'Limpar'); x.innerHTML = IC.fechar; }
  else if (x && x.dataset.act === 'limpar-campo' && !tem) { x.dataset.act = 'marcar-destino'; delete x.dataset.c; x.setAttribute('aria-label', 'Escolher no mapa'); x.innerHTML = IC.mapa; }
}
const ICONE_FAV = { casa: IC.casa, trabalho: IC.maleta, outro: IC.estrela };
function htmlFavoritos() {
  const itens = S.favoritos || [];
  const tem = (t) => itens.some((f) => f.tipo === t);
  const salvos = itens.map((f) => `<button class="fav" data-act="usar-fav" data-id="${esc(f.id)}"><i>${ICONE_FAV[f.tipo] || IC.estrela}</i><b>${esc(f.rotulo || f.nome)}</b></button>`).join('');
  const vazios = ['casa', 'trabalho'].filter((t) => !tem(t)).map((t) => `<button class="fav vazio" data-act="def-fav" data-v="${t}"><i>${t === 'casa' ? IC.casa : IC.maleta}</i><b>${t === 'casa' ? 'Casa' : 'Trabalho'}</b></button>`).join('');
  const ger = S.gerFav && itens.length ? `<div class="fav-list">${itens.map((f) => `<div class="fav-item"><span class="fav-use"><i>${ICONE_FAV[f.tipo] || IC.estrela}</i><span><b>${esc(f.rotulo || f.nome)}</b><small>${esc(f.nome)}</small></span></span><button class="fav-del" data-act="apagar-fav" data-id="${esc(f.id)}" aria-label="Excluir ${esc(f.rotulo || f.nome)}">${IC.fechar}</button></div>`).join('')}</div>` : '';
  const editar = itens.length ? `<button class="linkbtn miudo editar" data-act="fav-ger">${S.gerFav ? 'Fechar' : 'Editar'}${S.favoritosLocal ? ' · neste aparelho' : ''}</button>` : '';
  return `<div class="favs">${salvos}${vazios}</div>${editar}${ger}`;
}
function htmlRecentes() {
  const r = S.recentes || [];
  if (!r.length) return '';
  return `<div class="recentes">${r.map((x, i) => `<button class="rec" data-act="usar-recente" data-i="${i}"><i>${IC.relogio}</i><span><b>${esc(x.nome)}</b>${x.cidade ? `<small>${esc(x.cidade)}</small>` : ''}</span></button>`).join('')}</div>`;
}

async function atualizarFavoritos() {
  if (!S.uid || !sb) return;
  const r = await carregarFavoritos(sb, S.uid);
  S.favoritos = r.lista || [];
  S.favoritosLocal = !!r.local;
  S.favoritosErro = !!r.erro;
}

/** "Casa" ou "Trabalho" ainda vazios: o próximo lugar escolhido na busca é salvo direto, sem pedir corrida. */
async function definirFavoritoDireto(tipo, lugar) {
  S.definirFav = null; S.txtDest = ''; S.bDest = { msg: '', itens: [] };
  const rotulo = tipo === 'casa' ? 'Casa' : 'Trabalho';
  const r = await salvarFavorito(sb, S.uid, { tipo, rotulo, nome: lugar.nome, lat: lugar.lat, lng: lugar.lng, cidade: lugar.cidade || null }, S.favoritosLocal);
  if (!r.ok) toast(r.msg || 'Não foi possível salvar o endereço.');
  else { await atualizarFavoritos(); toast(`${rotulo} salva.`); }
  ir('home');
}
async function gravarFavorito(tipo) {
  if (!S.destino || !S.uid) return toast('Escolha um destino primeiro.');
  let rotulo = tipo === 'casa' ? 'Casa' : tipo === 'trabalho' ? 'Trabalho' : (window.prompt('Nome deste favorito (ex.: Academia):', 'Favorito') || '').trim();
  if (tipo === 'outro' && !rotulo) return;
  const r = await salvarFavorito(sb, S.uid, { tipo, rotulo, nome: S.destino.nome, lat: S.destino.lat, lng: S.destino.lng, cidade: S.destino.cidade || null }, S.favoritosLocal);
  if (!r.ok) return toast(r.msg || 'Não foi possível salvar o endereço.');
  await atualizarFavoritos();
  toast(r.local ? 'Endereço salvo neste aparelho.' : 'Endereço salvo na sua conta.');
  if (S.tela === 'confirmar') render();
}

async function usarFavorito(id) {
  const f = S.favoritos.find((x) => String(x.id) === String(id));
  if (!f) return toast('Favorito não encontrado. Atualize a tela.');
  S.cidade = f.cidade ? { cidade: f.cidade, lat: f.lat, lng: f.lng } : null;
  escolherDestino({ nome: f.nome, lat: +f.lat, lng: +f.lng, cidade: f.cidade || null });
}

async function removerFavorito(id) {
  if (!confirm('Excluir este endereço salvo?')) return;
  const r = await apagarFavorito(sb, S.uid, id, S.favoritosLocal);
  if (!r.ok) return toast(r.msg || 'Não foi possível excluir.');
  await atualizarFavoritos();
  render();
  toast('Endereço excluído.');
}

/** Lista de resultados com número (o mesmo número aparece no pino do mapa). */
function listaLugares(b, act, comPreco = false) {
  const msg = b.msg ? `<p class="hint">${esc(b.msg)}</p>` : '';
  if (!b.itens.length) return msg;
  return `${msg}<div class="list">${b.itens.map((r, i) => {
    const preco = comPreco ? `<em>${brl(calcularPreco({ origem: S.origem, destino: r, tarifa: tarifaDe(cidadeTarifa(r)), ajustePct: pctAgora(), local: localCfg() }).preco)}</em>` : '';
    const sub = [r.tipo ? `<span class="tipo">${esc(r.tipo)}</span>` : '', esc(r.sub), r.aprox ? '<span class="aprox">posição aproximada do número</span>' : (r.semNumero ? 'sem número exato' : '')].filter(Boolean).join(' · ');
    return `<button class="row lugar" data-act="${act}" data-i="${i}"><span class="num">${i + 1}</span><span><b>${esc(r.nome)}</b><small>${sub}</small></span>${preco}</button>`;
  }).join('')}</div>`;
}

function blocoBusca(b, act, comPreco = false) {
  const msg = b.msg ? `<p class="hint">${esc(b.msg)}</p>` : '';
  if (!b.itens.length) return msg;
  const t = comPreco && S.cidade ? tarifaDe(S.cidade.cidade) : null;
  return `${msg}<div class="list">${b.itens.map((r, i) => {
    const preco = comPreco ? `<em>${brl(calcularPreco({ origem: S.origem, destino: r, tarifa: t, ajustePct: pctAgora(), local: localCfg() }).preco)}</em>` : '';
    return `<button class="row" data-act="${act}" data-i="${i}"><span><b>${esc(r.nome)}</b><small>${esc([r.sub, r.semNumero ? 'sem número exato' : ''].filter(Boolean).join(' · '))}</small></span>${preco}</button>`;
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
    <label class="check"><input type="checkbox" id="aceite"><span>Li e aceito os <a href="../termos/passageiro.html" target="_blank" rel="noopener">Termos de Uso</a> e a <a href="../termos/privacidade.html" target="_blank" rel="noopener">Política de Privacidade</a>.</span></label>
    <div class="err" id="erro" hidden></div>
    <button class="btn teal" type="submit" id="bEnviar">Criar minha conta</button>
  </form>`;
}

function htmlCorrida() {
  const c = S.corrida;
  const pag = PAG[c.pagamento];
  const nomeMot = S.motPerfil ? S.motPerfil.nome : 'Motorista';
  const carro = S.mot ? `${esc(S.mot.veiculo_modelo)} ${esc(String(S.mot.veiculo_cor).toLowerCase())} · ${esc(S.mot.placa)}` : '';
  const cartao = S.mot ? `<div class="driver">${avatar(S.motPerfil, 56)}<div><b>${esc(nomeMot)}</b><small>★ ${Number(S.mot.nota_media).toFixed(1).replace('.', ',')} · ${carro}</small></div></div>` : '';

  if (c.status === 'buscando') {
    return `<div class="radar"><i></i><i></i><i></i></div><h2 style="text-align:center">Chamando motoristas…</h2>
      <p class="hint" style="text-align:center">Preço travado ${brl(c.preco)} · ${pag}, direto ao motorista.</p>
      <button class="ghostbtn" data-act="cancelar">Cancelar</button>`;
  }
  if (c.status === 'cancelada') {
    return `<h2>Corrida cancelada</h2><button class="btn teal" data-act="fim">Voltar ao início</button>`;
  }
  if (c.status === 'finalizada') {
    return `${cartao}<h2>Chegou bem!</h2>
      <div class="price"><span>Pague a ${esc(nomeMot.split(' ')[0])} em ${pag}</span><strong>${brl(c.preco)}</strong><small>O mesmo valor combinado antes da corrida.</small></div>
      <p class="hint">Como foi a viagem?</p>
      <div class="stars">${[1, 2, 3, 4, 5].map((n) => `<button class="${S.estrelas >= n ? 'on' : ''}" data-act="estrela" data-v="${n}" aria-label="${n} estrelas">★</button>`).join('')}</div>
      <button class="btn teal" data-act="concluir">Concluir</button>`;
  }
  if (S.sos) return htmlSos();
  const PASSOS = [['aceita', 'A caminho'], ['chegou', 'No embarque'], ['em_andamento', 'Em viagem']];
  const idx = PASSOS.findIndex((p) => p[0] === c.status);
  const titulo = { aceita: 'Motorista a caminho', chegou: 'Seu motorista chegou', em_andamento: 'Em viagem' }[c.status];
  const passos = `<ol class="passos" aria-label="Etapas da corrida">${PASSOS.map(([k, n], k2) => `<li class="${k2 < idx ? 'ok' : k2 === idx ? 'on' : ''}"><i></i><span>${n}</span></li>`).join('')}</ol>`;
  const eta = c.status === 'chegou' ? '' : `<div class="eta" id="eta" aria-live="polite">${htmlEta()}</div><div class="prog" aria-hidden="true"><i id="prog" style="width:${Math.round(((infoEta() || {}).prog || 0) * 100)}%"></i></div>`;
  const mot = S.mot ? `<div class="mot">${avatar(S.motPerfil, 52)}<div class="mot-nome"><b>${esc(nomeMot)}</b><small><span class="estrela">${IC.estrela}</span> ${Number(S.mot.nota_media).toFixed(1).replace('.', ',')}</small></div>
      <div class="placa"><small>${esc(S.mot.veiculo_modelo)} ${esc(String(S.mot.veiculo_cor).toLowerCase())}</small><b>${esc(S.mot.placa)}</b></div></div>` : '';
  const codigo = (c.status === 'aceita' || c.status === 'chegou') && S.codigo
    ? `<div class="code"><small>Seu código de segurança</small><b>${esc(S.codigo)}</b><small>${c.status === 'chegou' ? 'Diga ao motorista para ele iniciar a corrida.' : 'Só diga ao motorista quando entrar no carro.'}</small></div>` : '';
  return `${passos}<h2 class="trip-h">${titulo}</h2>${eta}${mot}${codigo}
    <div class="trip-rota"><i class="o"></i><i class="d"></i><u></u><p><small>Embarque</small><b>${esc(c.origem_nome)}</b></p><p><small>Destino</small><b>${esc(c.destino_nome)}</b></p></div>
    <p class="paga-direto">Preço travado <b>${brl(c.preco)}</b> · ${pag}, direto ao motorista.</p>
    <div class="acoes"><button class="acao-sec" data-act="compartilhar">${IC.compartilhar}<span>Compartilhar</span></button><button class="acao-sec sos" data-act="sos">${IC.alerta}<span>Emergência</span></button></div>
    ${c.status !== 'em_andamento' ? '<button class="ghostbtn" data-act="cancelar">Cancelar corrida</button>' : ''}`;
}

/* ---- acompanhamento do motorista no mapa: rota até o embarque/destino, tempo de chegada e carro animado ---- */
const faseAlvo = (c) => (c.status === 'aceita' ? [c.origem_lat, c.origem_lng] : c.status === 'em_andamento' ? [c.destino_lat, c.destino_lng] : null);
function infoEta() {
  const c = S.corrida;
  if (!c || !S.mot || S.mot.lat == null || !S.rotaMot || S.rotaMotFase !== c.status) return null;
  const p = projetar([+S.mot.lat, +S.mot.lng], S.rotaMot);
  if (!p) return null;
  const falta = Math.max(0, S.rotaMot.total - p.percorrido);
  const kmh = Math.min(45, Math.max(18, Number(S.mot.vel_kmh) || 25));   // velocidade usada na estimativa: estável, sem oscilar com o GPS
  return { falta, min: minutosAte(falta, kmh), prog: S.rotaMot.total > 0 ? Math.min(1, p.percorrido / S.rotaMot.total) : 0, proj: p };
}
function htmlEta() {
  const c = S.corrida;
  if (!S.mot || S.mot.lat == null) return '<span class="eta-msg">Aguardando a localização do motorista…</span>';
  const i = infoEta();
  if (!i) return '<span class="eta-msg">Calculando o trajeto…</span>';
  if (c.status === 'aceita') return i.falta < 80 ? '<b>Chegando</b><span>Seu motorista está quase aí</span>' : `<b>${fmtMin(i.min)}</b><span>${fmtDist(i.falta)} de distância</span>`;
  const hora = new Date(Date.now() + i.min * 60000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return `<b>${fmtMin(i.min)}</b><span>${fmtDist(i.falta)} até o destino · chega às ${hora}</span>`;
}
function atualizarEta() {
  const e = $('#eta'); if (e) e.innerHTML = htmlEta();
  const i = infoEta(), g = $('#prog'); if (g && i) g.style.width = Math.round(i.prog * 100) + '%';
}
async function calcularRotaMotorista(forcar = false) {
  const c = S.corrida;
  if (!c || !S.mot || S.mot.lat == null) return;
  const alvo = faseAlvo(c);
  if (!alvo) { S.rotaMot = null; S.rotaMotFase = ''; rotaDoCarro(mp, null); return; }
  const agora = Date.now();
  if (!forcar && agora - S.rotaMotEm < 15000) return;   // não pede rota toda hora
  S.rotaMotEm = agora;
  const tok = ++S.tokMot, fase = c.status;
  const r = await rotaRuas([+S.mot.lat, +S.mot.lng], alvo);
  if (tok !== S.tokMot || !S.corrida || S.corrida.status !== fase) return;
  if (r.reta) { S.rotaMotEm = Date.now() - 10000; return; }   // sem serviço de rotas: não inventa reta; tenta de novo em ~5 s
  const pts = r.pts;
  S.rotaMot = prepararRota(pts); S.rotaMotFase = fase;
  rotaDoCarro(mp, pts);
  if (S.tela === 'corrida') { desenhar(); atualizarEta(); }
}
/** Chegou uma posição nova do motorista: o carro desliza até ela, a linha encurta e o tempo é refeito (sem refazer a tela). */
function aoPosMotorista(m) {
  if (!S.mot || !m || !Number.isFinite(+m.lat) || !Number.isFinite(+m.lng)) return;
  S.mot = { ...S.mot, lat: +m.lat, lng: +m.lng, rumo: m.rumo != null ? m.rumo : S.mot.rumo, vel_kmh: m.vel_kmh != null ? m.vel_kmh : S.mot.vel_kmh };
  if (S.tela !== 'corrida' || !S.corrida) return;
  const ll = [S.mot.lat, S.mot.lng];
  if (['aceita', 'chegou', 'em_andamento'].includes(S.corrida.status)) moverCarro(mp, ll, S.mot.rumo != null ? S.mot.rumo : null);
  if (!S.rotaMot || S.rotaMotFase !== S.corrida.status) calcularRotaMotorista(true);
  else {
    const p = projetar(ll, S.rotaMot);
    if (p && p.dist > 120) calcularRotaMotorista();                         // saiu da rota: recalcula (no máximo a cada 15 s)
    else if (p) encurtarLinha(mp, [p.coord, ...S.rotaMot.pontos.slice(p.indice)]);
  }
  const i = infoEta();
  if (i && S.corrida.status === 'aceita' && i.falta < 200 && !S.avisouPerto) { S.avisouPerto = true; aviso(); toast('Seu motorista está chegando.'); }
  atualizarEta();
}

async function compartilhar() {
  const c = S.corrida, m = S.mot || {};
  if (!c) return;
  const loc = m.lat != null ? [m.lat, m.lng] : [c.origem_lat, c.origem_lng];
  const texto = `Estou numa corrida pelo Rota Justa. Motorista ${S.motPerfil ? S.motPerfil.nome : ''}, ${m.veiculo_modelo || ''} ${m.veiculo_cor || ''}, placa ${m.placa || ''}. Indo para ${c.destino_nome}. Posição do carro agora: https://www.openstreetmap.org/?mlat=${(+loc[0]).toFixed(5)}&mlon=${(+loc[1]).toFixed(5)}#map=17/${(+loc[0]).toFixed(5)}/${(+loc[1]).toFixed(5)}`;
  try { if (navigator.share) { await navigator.share({ text: texto }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  window.open('https://wa.me/?text=' + encodeURIComponent(texto), '_blank', 'noopener');
}

/* ---- carrinhos de motoristas online por perto (tela inicial e preço) ---- */
const textoProx = () => (S.prox.length ? `${S.prox.length} motorista${S.prox.length > 1 ? 's' : ''} por perto` : '');
let ultimoProx = 0;
async function atualizarProximos(forcar = false) {
  if (!sb || S.proxOff || !S.perfil || S.corrida || !['home', 'confirmar'].includes(S.tela)) return;
  const agora = Date.now();
  if (!forcar && agora - ultimoProx < 4000) return;
  ultimoProx = agora;
  try {
    const { data, error } = await sb.rpc('motoristas_proximos', { p_lat: S.origem.lat, p_lng: S.origem.lng, p_raio_km: 5 });
    if (error) { if (/42883|PGRST202|schema cache|could not find|does not exist/i.test((error.code || '') + ' ' + (error.message || ''))) S.proxOff = true; return; }   // v6.sql ainda não rodou: sem carrinhos, o resto funciona
    S.prox = (Array.isArray(data) ? data : []).filter((d) => d && d.id && Number.isFinite(+d.lat) && Number.isFinite(+d.lng)).map((d) => ({ id: String(d.id), lat: +d.lat, lng: +d.lng, rumo: d.rumo == null ? null : +d.rumo }));
    if (!S.corrida) frotaNoMapa(mp, S.prox);
    const el = $('#proxinfo'); if (el) el.textContent = textoProx();
  } catch (e) { /* sem rede: tenta de novo daqui a pouco */ }
}
if (sb) setInterval(() => atualizarProximos(), 8000);

function htmlSos() {
  const loc = S.mot && S.mot.lat != null ? [S.mot.lat, S.mot.lng] : [S.corrida.origem_lat, S.corrida.origem_lng];
  const m = S.mot || {};
  const msg = `Preciso de ajuda. Estou numa corrida pelo app Rota Justa, no carro ${m.veiculo_modelo || ''} ${m.veiculo_cor || ''}, placa ${m.placa || ''}, motorista ${S.motPerfil ? S.motPerfil.nome : ''}. Minha localização: https://www.openstreetmap.org/?mlat=${loc[0].toFixed(5)}&mlon=${loc[1].toFixed(5)}#map=17/${loc[0].toFixed(5)}/${loc[1].toFixed(5)}`;
  const ph = digits(S.privado && S.privado.emergencia_telefone);
  const wa = ph.length >= 10 ? `https://wa.me/${ph.length <= 11 ? '55' + ph : ph}?text=${encodeURIComponent(msg)}` : '';
  return `<button class="back" data-act="sos-off">‹ Voltar à corrida</button><h2>Emergência</h2>
    <p class="hint">Compartilhe sua localização, o carro e a placa com alguém de confiança.</p>
    ${wa ? `<a class="btn" href="${wa}" target="_blank" rel="noopener">Enviar localização para ${esc((S.privado && S.privado.emergencia_nome) || 'o contato')}</a>` : '<div class="note">Cadastre um contato de emergência (com celular) no seu perfil para enviar por WhatsApp.</div>'}
    <a class="btn teal" href="tel:190">Ligar para a polícia (190)</a>`;
}

const htmlAparencia = () => `<div class="seg tres" role="group" aria-label="Aparência do app">${[['auto', 'Automático', IC.auto], ['claro', 'Claro', IC.sol], ['escuro', 'Escuro', IC.lua]].map(([v, n, ic]) => `<button class="${lerAparencia() === v ? 'on' : ''}" data-act="aparencia" data-v="${v}" aria-pressed="${lerAparencia() === v}"><i>${ic}</i>${n}</button>`).join('')}</div>
  <p class="hint">Automático segue o modo claro/escuro do seu celular.</p>`;
function htmlPerfil() {
  const p = S.perfil || {};
  const v = S.privado || {};
  return `<button class="back" data-act="perfil-voltar">‹ Voltar</button><h2>Meu perfil</h2>
    <div class="pf">${avatar(p, 88)}<label class="up">${p.foto_url ? 'Trocar foto' : 'Adicionar foto'}<input type="file" accept="image/*" id="foto" hidden></label></div>
    <label class="field"><span>Nome</span><input id="pNome" value="${esc(p.nome)}"></label>
    <label class="field"><span>CPF</span><input value="${esc(maskCpf(v.cpf))}" disabled></label>
    <label class="field"><span>Celular</span><input id="pTel" inputmode="tel" value="${esc(formatTel(v.telefone))}"></label>
    <h4>Aparência</h4>
    ${htmlAparencia()}
    <h4>Preferências do aplicativo</h4>
    <div class="pref-list">${[['som','Avisos sonoros'],['vibrar','Vibração em avisos (quando suportada)'],['manter_tela','Manter tela ligada durante a corrida']].map(([k,n])=>`<label class="pref-row"><span>${n}</span><input type="checkbox" data-pref="${k}" ${S.prefs[k]?'checked':''}></label>`).join('')}</div>
    <h4>Contato de emergência</h4>
    <label class="field"><span>Nome</span><input id="pEmNome" value="${esc(v.emergencia_nome)}"></label>
    <label class="field"><span>Celular</span><input id="pEmTel" inputmode="tel" value="${esc(formatTel(v.emergencia_telefone))}"></label>
    <button class="btn teal" data-act="salvar-perfil">Salvar</button>
    <h4>Histórico de corridas</h4>
    ${S.historico.length ? `<div class="list">${S.historico.map((h, i) => `<button class="row" data-act="recibo" data-i="${i}"><span><b>${esc(h.destino_nome)}</b><small>${fmtData(h.criado_em)} · ${PAG[h.pagamento]}</small></span><em>${brl(h.preco)}</em></button>`).join('')}</div>` : '<p class="hint">Suas corridas vão aparecer aqui, com o recibo.</p>'}
    <button class="ghostbtn" data-act="sair">Sair da conta</button>`;
}

function htmlRecibo() {
  const h = S.historico[S.recibo];
  if (!h) return '<button class="back" data-act="perfil">‹ Voltar</button>';
  return `<button class="back" data-act="perfil">‹ Voltar</button><h2>Recibo da corrida</h2>
    <div class="receipt">
      <div class="rrow"><span>Número</span><b>#${esc(h.id.slice(0, 8))}</b></div>
      <div class="rrow"><span>Data</span><b>${fmtData(h.criado_em)}</b></div>
      <div class="rrow"><span>Saída</span><b>${esc(h.origem_nome)}</b></div>
      <div class="rrow"><span>Destino</span><b>${esc(h.destino_nome)}</b></div>
      <div class="rrow"><span>Distância</span><b>~${km1(h.distancia_km)} km</b></div>
      <div class="rrow"><span>Pagamento</span><b>${PAG[h.pagamento]}${h.dividida ? ' · carro dividido' : ''}</b></div>
      <div class="rrow"><span>Total</span><b style="font-size:18px">${brl(h.preco)}</b></div>
    </div>
    <p class="hint">Valor pago direto ao motorista. O app não cobrou nada.</p>`;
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
    if (S.rotaPts) linha(mp, S.rotaPts, { tracejada: true });   // só o caminho por ruas; nunca uma reta
    enquadrar(mp, S.rotaPts || [o, d], { chave: `c|${o}|${d}|${!!S.rotaPts}` });
  } else if (t === 'corrida' && S.corrida) {
    limparFrota(mp);
    const c = S.corrida;
    const o = [c.origem_lat, c.origem_lng], d = [c.destino_lat, c.destino_lng];
    const emRota = S.rotaMot && S.rotaMotFase === c.status;
    const ativo = S.mot && S.mot.lat != null && ['aceita', 'chegou', 'em_andamento'].includes(c.status);
    if (c.status === 'em_andamento') ponto(mp, o, { raio: 6 }); else pulso(mp, o);
    pinoDestino(mp, d, c.destino_nome);
    if (c.status === 'aceita') {
      if (S.rotaPts) linha(mp, S.rotaPts, { tracejada: true, cor: '#0B5F63' });               // a viagem toda, de leve
      if (emRota) { const p = ativo ? projetar([+S.mot.lat, +S.mot.lng], S.rotaMot) : null; linha(mp, p ? [p.coord, ...S.rotaMot.pontos.slice(p.indice)] : S.rotaMot.pontos); }   // do carro até você
    } else if (c.status === 'em_andamento' && emRota) {
      const p = ativo ? projetar([+S.mot.lat, +S.mot.lng], S.rotaMot) : null;
      linha(mp, p ? [p.coord, ...S.rotaMot.pontos.slice(p.indice)] : S.rotaMot.pontos);
    } else if (S.rotaPts) linha(mp, S.rotaPts);
    if (ativo) moverCarro(mp, [+S.mot.lat, +S.mot.lng], S.mot.rumo != null ? S.mot.rumo : null); else removerCarro(mp);
    const alvoPts = c.status === 'aceita' ? [o] : c.status === 'em_andamento' ? [d] : [o, d];
    const pts = emRota ? S.rotaMot.pontos : ativo && c.status !== 'chegou' ? [[+S.mot.lat, +S.mot.lng], ...alvoPts] : (S.rotaPts || [o, d]);
    enquadrar(mp, pts, { chave: `r|${c.id}|${c.status}|${emRota ? 1 : 0}|${!!S.rotaPts}` });
  } else if (t === 'cidade' || t === 'mapa-destino') {
    removerCarro(mp);
    if (S.cidade) enquadrar(mp, [[S.cidade.lat, S.cidade.lng]], { chave: 'cid|' + S.cidade.cidade });
  } else {
    removerCarro(mp);
    const o = [S.origem.lat, S.origem.lng];
    ponto(mp, o);
    const busca = t === 'home' ? (S.campo === 'origem' ? S.bOrigem : S.bDest) : t === 'embarque' ? S.bOrigem : null;
    const act = t === 'embarque' || (t === 'home' && S.campo === 'origem') ? 'pick-origem' : 'pick-dest';
    if (busca && busca.itens.length) {
      const pts = busca.itens.map((r) => [r.lat, r.lng]);
      busca.itens.forEach((r, i) => numerado(mp, [r.lat, r.lng], i + 1, { aoTocar: (n) => acao(act, { i: String(n - 1) }) }));
      enquadrar(mp, [o, ...pts], { chave: `res|${act}|${busca.itens.map((r) => r.lat + ',' + r.lng).join(';')}|${o}`, baixo: 380 });
    } else enquadrar(mp, [o], { chave: `h|${o}` });
  }
}

/** Traça o caminho pelas RUAS. Nunca desenha uma reta no lugar: se nenhum serviço responder, avisa e tenta de novo sozinho. */
async function carregarRota(de, para, tentativa = 0) {
  const tok = ++S.tok;
  if (tentativa === 0) { S.rotaPts = null; S.rotaFalhou = false; }
  S.rotaBuscando = true; atualizarAvisoRota();
  const r = await rotaRuas(de, para);
  if (tok !== S.tok) return;
  S.rotaBuscando = false;
  if (!r.reta) { S.rotaPts = r.pts; S.rotaFalhou = false; atualizarAvisoRota(); desenhar(); return; }
  S.rotaPts = null; S.rotaFalhou = true; atualizarAvisoRota(); desenhar();
  if (tentativa < 3) setTimeout(() => { if (tok === S.tok) carregarRota(de, para, tentativa + 1); }, [4000, 10000, 20000][tentativa]);
}
function htmlAvisoRota() {
  if (S.rotaFalhou) return `<div class="aviso-rota"><span>Não consegui traçar o caminho pelas ruas agora (internet ou serviço de mapas). <b>O preço continua certo.</b></span><button data-act="tentar-rota">Tentar de novo</button></div>`;
  return S.rotaBuscando && !S.rotaPts ? '<p class="rota-buscando">Traçando o caminho pelas ruas…</p>' : '';
}
function atualizarAvisoRota() { const e = $('#avisoRota'); if (e) e.innerHTML = htmlAvisoRota(); }

async function aoClicarMapa(ll) {
  if (S.tela === 'mapa-origem') {
    definirOrigem('Ponto marcado no mapa', ll[0], ll[1]);
    const n = await reverso(ll[0], ll[1]);
    if (n && S.origem.lat === ll[0]) { S.origem.nome = n; render(); }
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
  pbtn.hidden = !S.perfil;
  if (S.perfil) pbtn.innerHTML = avatar(S.perfil, 40);
  const t = TELAS[S.tela] || TELAS.boot;
  sheet.className = 'sheet' + (t.full ? ' full' : '') + (S.tela === 'home' ? ' home' : '');
  sheet.innerHTML = t.html();
  manterTela(S.tela === 'corrida' && !!S.prefs.manter_tela);
  desenhar();
  atualizarProximos();
}
function ir(tela) { S.tela = tela; if (tela === 'home') S.voltarOrigem = 'home'; render(); }

function escolherDestino(d) {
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
  alvo.msg = 'Buscando…'; alvo.itens = []; render();
  try {
    alvo.itens = await fn(q.trim());
    alvo.msg = alvo.itens.length ? '' : 'Não achei esse lugar. Tente incluir a cidade.';
  } catch (e) {
    alvo.msg = 'Não consegui buscar agora. Verifique a internet e tente de novo.';
    alvo.itens = [];
  }
  render();
  const el = $(inputId); if (el) el.value = q;
}

async function acao(a, d) {
  switch (a) {
    case 'aba': S.aba = d.v; ir('auth'); break;
    case 'perfil': S.tela === 'perfil' ? ir(S.corrida && S.corrida.status !== 'cancelada' ? 'corrida' : 'home') : abrirPerfil(); break;
    case 'perfil-voltar': ir(S.corrida && ['buscando', 'aceita', 'chegou', 'em_andamento', 'finalizada'].includes(S.corrida.status) ? 'corrida' : 'home'); break;
    case 'sair': await sb.auth.signOut(); break;

    // embarque
    case 'trocar-origem': S.voltarOrigem = S.tela; S.bOrigem = { msg: '', itens: [] }; ir('embarque'); break;
    case 'voltar-origem': ir(S.voltarOrigem); break;
    case 'embarque-voltar': ir('embarque'); break;
    case 'marcar-origem': ir('mapa-origem'); break;
    case 'buscar-origem': if (S.tela === 'home') { S.txtOrigem = ($('#qOrigem') || {}).value || ''; buscaAoVivo('origem'); break; } buscar('#qOrigem', S.bOrigem, (q) => buscarLugares(q, { perto: [S.origem.lat, S.origem.lng] })); break;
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
    case 'cidade-voltar': ir('home'); break;
    case 'aba2': S.campo = d.v === 'embarque' ? 'origem' : 'destino'; ir('home'); break;
    case 'limpar-campo': { S.txtDest = ''; S.bDest = { msg: '', itens: [] }; tokBusca++; atualizarCampos(); atualizarResultados(); const i = $('#qDest'); if (i) { i.value = ''; i.focus(); } break; }
    case 'editar-origem': S.voltarOrigem = 'home'; S.campo = 'origem'; S.txtOrigem = ''; S.bOrigem = { msg: '', itens: [] }; ir('home'); setTimeout(() => { const e = $('#qOrigem'); if (e) e.focus(); }, 60); break;
    case 'campo-destino': S.campo = 'destino'; S.txtOrigem = null; S.bOrigem = { msg: '', itens: [] }; tokBusca++; ir('home'); break;
    case 'usar-recente': { const r = (S.recentes || [])[+d.i]; if (r) escolherDestino({ nome: r.nome, lat: r.lat, lng: r.lng, cidade: r.cidade ? cidadeTarifa({ cidade: r.cidade, lat: r.lat, lng: r.lng }) : cidadeTarifa({ lat: r.lat, lng: r.lng }) }); break; }
    case 'salvar-abrir': S.salvarAberto = !S.salvarAberto; render(); break;
    case 'def-fav': S.definirFav = d.v; S.campo = 'destino'; render(); setTimeout(() => { const e = $('#qDest'); if (e) e.focus(); }, 60); toast(`Digite o endereço d${d.v === 'casa' ? 'e casa' : 'o trabalho'} e toque no resultado.`, 3500); break;
    case 'fav-ger': S.gerFav = !S.gerFav; atualizarResultados(); break;
    case 'precos': ir('precos'); break;
    case 'buscar-dest': if (S.tela === 'home') { S.txtDest = ($('#qDest') || {}).value || ''; buscaAoVivo('destino'); break; } buscar('#qDest', S.bDest, (q) => buscarLugares(q, { perto: [S.origem.lat, S.origem.lng] })); break;
    case 'pick-dest': { const r = S.bDest.itens[+d.i]; if (r && S.definirFav) { await definirFavoritoDireto(S.definirFav, { nome: r.nome, lat: r.lat, lng: r.lng, cidade: cidadeTarifa(r) }); break; } if (r) escolherDestino({ nome: r.nome, lat: r.lat, lng: r.lng, cidade: cidadeTarifa(r), semNumero: r.semNumero }); break; }
    case 'centro-cidade': { const t = tarifaDe(S.cidade.cidade); escolherDestino({ nome: 'Centro de ' + t.cidade, lat: t.lat, lng: t.lng, cidade: t.cidade }); break; }
    case 'buscar-rua': buscar('#qRua', S.bRua, (q) => buscarNaCidade(q, S.cidade)); break;
    case 'pick-rua': { const r = S.bRua.itens[+d.i]; if (r) escolherDestino({ nome: r.nome, lat: r.lat, lng: r.lng, cidade: S.cidade.cidade, semNumero: r.semNumero }); break; }
    case 'marcar-destino': ir('mapa-destino'); break;
    case 'buscar-outro': buscar('#qOutro', S.bOutro, (q) => buscarEndereco(q)); break;
    case 'pick-outro': { const r = S.bOutro.itens[+d.i]; if (r) escolherDestino({ nome: r.nome, lat: r.lat, lng: r.lng, cidade: null, semNumero: r.semNumero }); break; }
    case 'voltar-destino': S.rotaPts = null; S.campo = 'destino'; ir('home'); break;
    case 'ajustar-ponto': S.cidade = S.cidade || { cidade: S.destino.cidade || CIDADE_BASE, lat: S.destino.lat, lng: S.destino.lng }; ir('mapa-destino'); break;
    case 'salvar-fav': await gravarFavorito(d.v); break;
    case 'usar-fav': await usarFavorito(d.id); break;
    case 'apagar-fav': await removerFavorito(d.id); break;

    // confirmação
    case 'pay': S.pay = d.v; render(); break;
    case 'dividir': S.dividida = !S.dividida; orcar(); render(); break;
    case 'chamar': chamar(); break;

    // corrida
    case 'cancelar': cancelar(); break;
    case 'tentar-rota': if (S.tela === 'confirmar' && S.destino) carregarRota([S.origem.lat, S.origem.lng], [S.destino.lat, S.destino.lng]); else if (S.corrida) carregarRota([S.corrida.origem_lat, S.corrida.origem_lng], [S.corrida.destino_lat, S.corrida.destino_lng]); break;
    case 'sos': S.sos = true; render(); break;
    case 'compartilhar': compartilhar(); break;
    case 'aparencia': definirAparencia(d.v); render(); break;
    case 'sos-off': S.sos = false; render(); break;
    case 'estrela': S.estrelas = +d.v; render(); break;
    case 'concluir': concluir(); break;
    case 'fim': fimDaCorrida(); break;

    // perfil
    case 'salvar-perfil': salvarPerfil(); break;
    case 'recibo': S.recibo = +d.i; ir('recibo'); break;
  }
}

function definirOrigem(nome, lat, lng) {
  S.origem = { nome, lat, lng };
  if (S.voltarOrigem === 'home') { S.campo = 'destino'; S.txtOrigem = null; setTimeout(() => { const e = $('#qDest'); if (e && S.tela === 'home') e.focus(); }, 60); }
  S.bOrigem = { msg: '', itens: [] };
  ir(S.voltarOrigem);
  if (S.voltarOrigem === 'confirmar' && S.destino) { orcar(); render(); carregarRota([lat, lng], [S.destino.lat, S.destino.lng]); }
}
/** Troca "Minha localização" pelo endereço (rua e número) assim que o mapa responder. */
async function nomearOrigemGps(la, ln) {
  const n = await reverso(la, ln);
  if (!n || S.origem.lat !== la || S.origem.nome !== 'Minha localização') return;
  S.origem.nome = n;
  const on = $('#origemNome'); if (on) on.textContent = n;
}
/** Se o celular já deu permissão de localização, o embarque já vem preenchido (sem perguntar de novo). */
async function gpsAutomatico() {
  try {
    const st = navigator.permissions && (await navigator.permissions.query({ name: 'geolocation' }));
    if (!st || st.state !== 'granted' || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      if (S.tela !== 'home' || S.origem.nome !== ORIGEM_PADRAO.nome) return;
      const la = +pos.coords.latitude.toFixed(5), ln = +pos.coords.longitude.toFixed(5);
      S.origem = { nome: 'Minha localização', lat: la, lng: ln };
      const on = $('#origemNome'); if (on) on.textContent = S.origem.nome;
      desenhar(); nomearOrigemGps(la, ln);
    }, () => {}, { enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 });
  } catch (e) { /* sem a API de permissões: o botão 📍 faz o mesmo */ }
}
function pegarGps() {
  if (!navigator.geolocation) return toast('Este navegador não oferece localização.');
  S.bOrigem.msg = 'Pegando sua localização…'; render();
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const la = +pos.coords.latitude.toFixed(5), ln = +pos.coords.longitude.toFixed(5);
      definirOrigem('Minha localização', la, ln);
      nomearOrigemGps(la, ln);
    },
    () => { S.bOrigem.msg = 'Não consegui pegar a localização. Libere o acesso no navegador ou busque o endereço.'; render(); },
    { enableHighAccuracy: true, timeout: 8000 });
}

async function chamar() {
  iniciarAudio();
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
    const { data: c, error: e2 } = await sb.from('corridas').select('*').eq('id', id).single();
    if (e2) throw e2;
    S.corrida = c; S.estrelas = 0; S.sos = false; S.mot = null; S.motPerfil = null; S.rotaMot = null; S.rotaMotFase = ''; S.avisouPerto = false; S.prox = [];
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
  if (!confirm('Cancelar esta corrida?')) return;
  const { error } = await sb.rpc('cancelar_corrida', { p_id: S.corrida.id });
  if (error) return toast(msgErro(error));
  const { data } = await sb.from('corridas').select('*').eq('id', S.corrida.id).single();
  if (data) S.corrida = data;
  render();
}

async function concluir() {
  if (S.estrelas) await sb.rpc('avaliar_corrida', { p_id: S.corrida.id, p_nota: S.estrelas });
  fimDaCorrida();
}
function fimDaCorrida() {
  pararAssinaturas();
  S.corrida = null; S.mot = null; S.motPerfil = null; S.codigo = null; S.rotaPts = null; S.destino = null; S.sos = false; S.rotaMot = null; S.rotaMotFase = ''; S.avisouPerto = false; rotaDoCarro(mp, null);
  S.txtDest = null; S.txtOrigem = null; S.campo = 'destino'; S.bDest = { msg: '', itens: [] };
  ir('home');
}

/* ------------------------------------------------------------------ tempo real */
const COLS_MOT = 'veiculo_modelo,veiculo_cor,placa,nota_media,lat,lng';
let semRumo = false;   // vira true se o banco ainda não tem as colunas do v6.sql
async function lerMotorista(id, cols = COLS_MOT) {
  const extra = semRumo ? '' : ',rumo,vel_kmh';
  let r = await sb.from('motoristas').select(cols + extra).eq('id', id).maybeSingle();
  if (r.error && extra) { semRumo = true; r = await sb.from('motoristas').select(cols).eq('id', id).maybeSingle(); }
  return r;
}
async function carregarParceiro() {
  const c = S.corrida;
  if (!c) return;
  const { data: k } = await sb.from('corrida_codigos').select('codigo').eq('corrida_id', c.id).maybeSingle();
  S.codigo = k ? k.codigo : null;
  if (c.motorista_id) {
    const [{ data: p }, { data: m }] = await Promise.all([
      sb.from('profiles').select('nome,foto_url').eq('id', c.motorista_id).maybeSingle(),
      lerMotorista(c.motorista_id),
    ]);
    S.motPerfil = p; S.mot = m;
    assinarMotorista(c.motorista_id);
    if (S.mot && S.mot.lat != null) calcularRotaMotorista(true);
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
      const { data: m } = await lerMotorista(S.corrida.motorista_id, 'lat,lng');
      if (m && (m.lat !== S.mot.lat || m.lng !== S.mot.lng)) aoPosMotorista(m);
    }
  }, 5000);
}

function assinarMotorista(motId) {
  if (canalMot) sb.removeChannel(canalMot);
  canalMot = sb.channel('mot-' + motId)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'motoristas', filter: 'id=eq.' + motId }, (p) => {
      aoPosMotorista(p.new);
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
  if (mudouStatus) { S.rotaMot = null; S.rotaMotFase = ''; S.rotaMotEm = 0; if (nova.status === 'chegou') aviso(); }
  if (mudouStatus && nova.status === 'aceita') aviso();
  if (S.tela === 'corrida') render();
  if (mudouStatus) calcularRotaMotorista(true);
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
  Object.assign(S, { uid: null, perfil: null, privado: null, corrida: null, mot: null, motPerfil: null, codigo: null, destino: null, rotaPts: null, historico: [], favoritos: [], favoritosLocal: false, favoritosErro: false, prefs: lerPrefs(), origem: { ...ORIGEM_PADRAO } });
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
    await atualizarFavoritos();
    const [{ data: tar }, { data: priv }, { data: ativas }] = await Promise.all([
      sb.from('tarifas_cidades').select('*').eq('ativa', true),
      sb.from('dados_privados').select('*').eq('id', S.uid).maybeSingle(),
      sb.from('corridas').select('*').eq('passageiro_id', S.uid).in('status', ['buscando', 'aceita', 'chegou', 'em_andamento']).order('criado_em', { ascending: false }).limit(1),
    ]);
    if (tar && tar.length) S.tarifas = Object.fromEntries(tar.map((t) => [t.cidade, { ...t, lat: +t.lat, lng: +t.lng, base: +t.base, raio_km: +t.raio_km, km_extra: +t.km_extra }]));
    S.privado = priv;
    try {
      const { data: hist } = await sb.from('corridas').select('destino_nome,destino_lat,destino_lng,cidade_destino').eq('passageiro_id', S.uid).order('criado_em', { ascending: false }).limit(30);
      S.recentes = recentesDe(hist || [], 3, (S.favoritos || []).map((f) => f.nome));
    } catch (e) { S.recentes = []; }
    if (ativas && ativas[0]) {
      S.corrida = ativas[0];
      await carregarParceiro();
      assinar();
      carregarRota([S.corrida.origem_lat, S.corrida.origem_lng], [S.corrida.destino_lat, S.corrida.destino_lng]);
      S.tela = 'corrida';
    } else {
      S.tela = 'home';
    }
    render();
    if (S.tela === 'home') gpsAutomatico();
  } finally {
    iniciando = false;
  }
}

if (sb) { atualizarAjuste(); setInterval(atualizarAjuste, 60000); }
if (sb) carregarConfig(sb).then((c) => { S.cfg = c || {}; if (S.destino && S.tela === 'confirmar') orcar(); if (S.tela === 'home' || S.tela === 'confirmar') render(); });
ouvir(sheet, acao);
ouvir(pbtn, acao);
sheet.addEventListener('submit', (e) => {
  e.preventDefault();
  if (e.target.id === 'fLogin') fazerLogin();
  if (e.target.id === 'fCad') fazerCadastro();
});
sheet.addEventListener('focusin', (e) => {
  if (S.tela !== 'home') return;
  if (e.target.id === 'qOrigem' || e.target.id === 'qDest') {
    const campo = e.target.id === 'qOrigem' ? 'origem' : 'destino';
    if (campo !== S.campo) { S.campo = campo; atualizarCampos(); atualizarResultados(); }
    if (campo === 'origem') setTimeout(() => { try { e.target.select(); } catch (x) { /* ignora */ } }, 0);
  }
});
sheet.addEventListener('input', (e) => {
  if (S.tela === 'home' && (e.target.id === 'qOrigem' || e.target.id === 'qDest')) return digitando(e.target.id === 'qOrigem' ? 'origem' : 'destino', e.target.value);
  if (e.target.id === 'cpf') e.target.value = formatCpf(e.target.value);
  if (['tel', 'pTel', 'pEmTel'].includes(e.target.id)) e.target.value = formatTel(e.target.value);
});
sheet.addEventListener('change', (e) => {
  if (e.target.dataset && e.target.dataset.pref) { S.prefs = salvarPref(e.target.dataset.pref, e.target.checked); manterTela(S.tela === 'corrida' && !!S.prefs.manter_tela); toast('Preferência salva neste aparelho.'); }
  if (e.target.id === 'foto' && e.target.files[0]) trocarFoto(e.target.files[0]);
});
sheet.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  const m = { qOutro: 'buscar-outro', qRua: 'buscar-rua', qOrigem: 'buscar-origem', qDest: 'buscar-dest' }[e.target.id];
  if (m) { e.preventDefault(); acao(m, {}); }
});

(async function boot() {
  render();
  if (!configured || !sb) { S.tela = 'setup'; return render(); }
  sb.auth.onAuthStateChange((ev, session) => {
    // não faça chamadas ao Supabase direto aqui dentro (trava); agende
    if (ev === 'SIGNED_OUT') { setTimeout(() => { resetar(); S.aba = 'login'; S.tela = 'auth'; render(); }, 0); }
    else if (ev === 'SIGNED_IN' && session && session.user.id !== S.uid) setTimeout(iniciarSessao, 0);
  });
  await iniciarSessao();
})();
