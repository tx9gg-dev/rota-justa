// Página pública da viagem compartilhada: só leitura, sem login. Quem tem o link vê o carro no mapa.
import { sb, configured } from '../shared/supabase.js';
import { carregarConfig } from '../shared/tema.js';
import { $, esc } from '../shared/ui.js';
import { criarMapa, limpar, ponto, destino as pinoDestino, linha, enquadrar, moverCarro, removerCarro } from '../shared/map.js';
import { rotaPassos, fmtMin, fmtDist, restante } from '../shared/nav.js';
import { hav } from '../shared/pricing.js';

const sheet = $('#sheet');
const mp = criarMapa($('#map'));
const token = (location.hash || '').replace('#', '').trim();
let ultimaRota = null, rotaPts = null, falhas = 0;
const CORES = { branco: '#ffffff', branca: '#ffffff', preto: '#111111', preta: '#111111', prata: '#c0c4c8', cinza: '#808890', vermelho: '#d32f2f', azul: '#1e56c8', verde: '#2e7d32', amarelo: '#f9c80e', laranja: '#ef6c00', marrom: '#6d4c41', bege: '#d9c3a0', dourado: '#c9a227', vinho: '#7b1e3a' };
const corCss = (c) => CORES[String(c || '').trim().toLowerCase()] || '#9aa5a8';

function mostrarFim(titulo, texto) {
  sheet.innerHTML = `<div class="authhead"><h1>${esc(titulo)}</h1><p>${esc(texto)}</p></div>`;
  if (mp) { limpar(mp); removerCarro(mp); }
}

async function tempo(v) {
  const m = v.motorista;
  if (!m || m.lat == null || !['aceita', 'em_andamento'].includes(v.status)) return null;
  const me = [+m.lat, +m.lng];
  const alvo = v.status === 'aceita' ? [v.origem_lat, v.origem_lng] : [v.destino_lat, v.destino_lng];
  if (ultimaRota && ultimaRota.status === v.status && Date.now() - ultimaRota.t < 20000 && hav(ultimaRota.de, me) < 0.15) return ultimaRota;
  const r = await rotaPassos(me, alvo, { passos: false });
  const km = r ? r.km : hav(me, alvo) * 1.3;
  ultimaRota = { t: Date.now(), de: me, status: v.status, km, min: r ? r.min : Math.max(1, Math.round(km / 25 * 60)), pts: r ? r.pts : null };
  return ultimaRota;
}

function desenhar(v, e) {
  if (!mp) return;
  const o = [v.origem_lat, v.origem_lng], d = [v.destino_lat, v.destino_lng];
  const m = v.motorista && v.motorista.lat != null && ['aceita', 'chegou', 'em_andamento'].includes(v.status) ? [+v.motorista.lat, +v.motorista.lng] : null;
  limpar(mp);
  ponto(mp, o); pinoDestino(mp, d, v.destino_nome);
  if (m && e && e.pts) linha(mp, restante(m, e.pts), { cor: v.status === 'aceita' ? '#0E9F8E' : '#FF6B57', largura: 6 });
  else linha(mp, [o, d], { tracejada: true, opacidade: 0.6 });
  if (m) moverCarro(mp, m); else removerCarro(mp);
  enquadrar(mp, m ? [m, o, d] : [o, d], { chave: `v|${v.status}|${m ? 1 : 0}` });
}

function html(v, e) {
  const m = v.motorista;
  const status = { buscando: 'Procurando um motorista…', aceita: 'Motorista a caminho do embarque', chegou: 'O motorista chegou ao embarque', em_andamento: `Em viagem para ${esc(v.destino_nome || 'o destino')}`, finalizada: 'Viagem finalizada. Chegou bem!', cancelada: 'Viagem cancelada' }[v.status] || '';
  const tempoHtml = e && ['aceita', 'em_andamento'].includes(v.status)
    ? `<div class="eta"><strong>${fmtMin(Math.max(1, Math.round(e.min)))}</strong><span><b>${v.status === 'aceita' ? 'Chega ao embarque' : 'Para chegar ao destino'}</b><small>a ${fmtDist(e.km * 1000)}</small></span></div>` : '';
  const carro = m ? `<div class="carro-card"><i class="cor" style="background:${corCss(m.cor)}"></i><span><b>${esc(m.modelo)} ${esc(String(m.cor || '').toLowerCase())}</b><small>Motorista ${esc(m.nome || '')}</small></span><span class="placa">${esc(m.placa)}</span></div>` : '';
  return `<h2>${esc(v.passageiro || 'Alguém')} compartilhou a viagem com você</h2>
    <p class="hint" style="margin-top:-4px">${status}</p>
    ${tempoHtml}${carro}
    <div class="cur"><i class="dot"></i><span><small>Saiu de</small><b>${esc(v.origem_nome || 'Embarque')}</b></span></div>
    <div class="cur"><i class="dot sq"></i><span><small>Vai para</small><b>${esc(v.destino_nome || 'Destino')}</b></span></div>
    <p class="hint" style="text-align:center">Atualiza sozinho. Este link deixa de funcionar quando a viagem termina.</p>`;
}

async function atualizar() {
  const { data, error } = await sb.rpc('viagem_publica', { p_token: token });
  if (error) { if (++falhas >= 3) mostrarFim('Sem conexão', 'Não consegui atualizar. Confira a internet.'); return; }
  falhas = 0;
  if (!data) { clearInterval(timer); return mostrarFim('Link encerrado', 'Esta viagem terminou ou o compartilhamento foi desligado.'); }
  const e = await tempo(data);
  sheet.innerHTML = html(data, e);
  desenhar(data, e);
  if (['finalizada', 'cancelada'].includes(data.status)) clearInterval(timer);
}

let timer = null;
if (!configured || !sb) mostrarFim('Falta configurar', 'O app ainda não foi configurado.');
else if (!/^[0-9a-f]{64}$/.test(token)) mostrarFim('Link inválido', 'Peça para a pessoa enviar o link de novo.');
else { carregarConfig(sb).catch(() => {}); atualizar(); timer = setInterval(atualizar, 5000); }
