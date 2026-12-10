// Chat de texto da corrida (sem ligação). Tempo real pelo Supabase, com consulta de reserva a cada 7 s.
import { esc, toast } from './ui.js';
import { ic } from './icones.js';

const hora = (t) => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

export function criarChat({ sb, uid, rapidas = [], aoNova = () => {}, aoAtualizar = () => {} }) {
  const e = { id: null, msgs: [], aberto: false };
  let canal = null, timer = null, enviando = false;
  const chaveLida = () => 'rj-chat-' + e.id;
  const vistaEm = () => { try { return localStorage.getItem(chaveLida()) || ''; } catch (x) { return ''; } };
  const marcarLidas = () => { try { localStorage.setItem(chaveLida(), new Date().toISOString()); } catch (x) { /* ignora */ } };

  e.naoLidas = () => { const v = vistaEm(); return e.msgs.filter((m) => m.de !== uid && m.criado_em > v).length; };

  function adicionar(m) {
    if (!m || e.msgs.some((x) => x.id === m.id)) return;
    e.msgs.push(m);
    e.msgs.sort((a, b) => (a.criado_em < b.criado_em ? -1 : 1));
    if (e.aberto) marcarLidas();
    else if (m.de !== uid) aoNova(m);
    aoAtualizar();
  }
  async function carregar() {
    if (!e.id) return;
    const id = e.id;
    const { data } = await sb.from('corrida_msgs').select('*').eq('corrida_id', id).order('criado_em', { ascending: true }).limit(200);
    if (id !== e.id) return;
    const antes = e.msgs.length;
    (data || []).forEach((m) => { if (!e.msgs.some((x) => x.id === m.id)) { e.msgs.push(m); if (!e.aberto && m.de !== uid && antes > 0) aoNova(m); } });
    e.msgs.sort((a, b) => (a.criado_em < b.criado_em ? -1 : 1));
    if (e.aberto) marcarLidas();
    aoAtualizar();
  }

  /** Começa a ouvir as mensagens desta corrida (pode chamar várias vezes). */
  e.iniciar = (corridaId) => {
    if (e.id === corridaId) return;
    e.parar();
    e.id = corridaId; e.msgs = [];
    carregar();
    try {
      canal = sb.channel('chat-' + corridaId)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'corrida_msgs', filter: `corrida_id=eq.${corridaId}` }, (p) => adicionar(p.new))
        .subscribe();
    } catch (x) { /* fica só a consulta de reserva */ }
    timer = setInterval(carregar, 7000);
  };
  e.parar = () => {
    if (canal) { try { sb.removeChannel(canal); } catch (x) { /* ignora */ } canal = null; }
    if (timer) { clearInterval(timer); timer = null; }
    e.id = null; e.msgs = []; e.aberto = false;
  };
  e.abrir = () => { e.aberto = true; marcarLidas(); };
  e.fechar = () => { e.aberto = false; };

  e.enviar = async (texto) => {
    const t = String(texto || '').trim().slice(0, 500);
    if (!t || !e.id || enviando) return false;
    enviando = true;
    try {
      const { data, error } = await sb.from('corrida_msgs').insert({ corrida_id: e.id, texto: t }).select().single();
      if (error) { toast(/muitas|devagar/i.test(error.message || '') ? 'Devagar: muitas mensagens seguidas.' : 'Não consegui enviar. A corrida ainda está ativa?'); return false; }
      if (data) adicionar(data);
      return true;
    } finally { enviando = false; }
  };

  const bolhas = () => (e.msgs.length
    ? e.msgs.map((m) => `<div class="bolha ${m.de === uid ? 'eu' : 'ele'}"><span>${esc(m.texto)}</span><small>${hora(m.criado_em)}</small></div>`).join('')
    : '<p class="hint" style="text-align:center">Nenhuma mensagem ainda. Fale por aqui, sem precisar ligar.</p>');
  e.pintarLista = () => { const el = document.getElementById('chatLista'); if (el) { el.innerHTML = bolhas(); el.scrollTop = el.scrollHeight; } };

  /** Tela do chat. */
  e.html = (nomeOutro) => `<button class="back" data-act="chat-voltar">‹ Voltar para a corrida</button>
    <h2>${ic('chat')} ${esc(nomeOutro || 'Mensagens')}</h2>
    <div class="chat" id="chatLista">${bolhas()}</div>
    <div class="favs">${rapidas.map((r) => `<button class="fav" data-act="chat-rapida" data-v="${esc(r)}">${esc(r)}</button>`).join('')}</div>
    <div class="ai"><input id="chatTxt" maxlength="500" placeholder="Escreva uma mensagem" autocomplete="off" enterkeyhint="send"><button data-act="chat-enviar" aria-label="Enviar">${ic('enviar')}</button></div>
    <p class="hint" style="text-align:center">Só texto. Seu número de telefone não aparece para a outra pessoa.</p>`;
  return e;
}
