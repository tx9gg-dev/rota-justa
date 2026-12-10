// Sons gerados no próprio navegador (sem arquivo de áudio).
// O navegador só libera som depois que a pessoa toca na tela uma vez; por isso
// qualquer toque já "destrava" o áudio (veja o final deste arquivo).
let ctx = null;
let timer = null;
let tocando = false;

export function iniciarAudio() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return true;
  } catch (e) {
    return false;
  }
}

export const estadoAudio = () => (ctx ? ctx.state : 'sem-audio');

export function emMudo() {
  try { return localStorage.getItem('rj_mudo') === '1'; } catch (e) { return false; }
}
export function alternarMudo() {
  const novo = !emMudo();
  try { localStorage.setItem('rj_mudo', novo ? '1' : '0'); } catch (e) { /* sem armazenamento */ }
  if (novo) pararChamada();
  return novo;
}

// uma nota (ou duas juntas), com subida e descida suaves para não estalar
function nota(freqs, t0, dur, vol = 0.25) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.02);
  g.gain.setValueAtTime(vol, t0 + dur - 0.05);
  g.gain.linearRampToValueAtTime(0, t0 + dur);
  g.connect(ctx.destination);
  freqs.forEach((f) => {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = f;
    o.connect(g);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
  });
}

export const vibracaoLigada = () => { try { return localStorage.getItem('rj-vibrar') !== '0'; } catch (e) { return true; } };
export const setVibracao = (v) => { try { localStorage.setItem('rj-vibrar', v ? '1' : '0'); } catch (e) { /* ignora */ } };
const vibrar = (padrao) => { try { if (navigator.vibrate && (padrao === 0 || vibracaoLigada())) navigator.vibrate(padrao); } catch (e) { /* ignora */ } };

// bipe curto e agudo (onda quadrada suavizada), para o motorista se ligar sem parecer toque de telefone
function bipe(t0, freq, dur) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(0.22, t0 + 0.01);
  g.gain.setValueAtTime(0.22, t0 + dur - 0.02);
  g.gain.linearRampToValueAtTime(0, t0 + dur);
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass'; f.frequency.value = 3200;
  f.connect(g); g.connect(ctx.destination);
  const o = ctx.createOscillator();
  o.type = 'square'; o.frequency.value = freq;
  o.connect(f); o.start(t0); o.stop(t0 + dur + 0.02);
}

// alerta de pedido: três bipes rápidos (sobe no último), repetidos a cada ~2,4 s
function ciclo() {
  if (!ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime + 0.05;
  bipe(t, 1175, 0.13);
  bipe(t + 0.2, 1175, 0.13);
  bipe(t + 0.4, 1568, 0.22);
  vibrar([150, 80, 150, 80, 300]);
}

/** Começa a tocar e repete até chamar pararChamada(). Pode chamar várias vezes. */
export function tocarChamada() {
  if (tocando) return;
  tocando = true;
  iniciarAudio();
  ciclo();
  timer = setInterval(ciclo, 2400);
}

export function pararChamada() {
  tocando = false;
  if (timer) { clearInterval(timer); timer = null; }
  vibrar(0);
}

export const chamadaTocando = () => tocando;

/** Aviso curto (duas notas subindo): "o motorista aceitou", "o motorista chegou". */
export function aviso() {
  if (emMudo() || !iniciarAudio() || ctx.state !== 'running') return;
  const t = ctx.currentTime + 0.03;
  nota([880], t, 0.18, 0.2);
  nota([1175], t + 0.2, 0.28, 0.2);
  vibrar([150, 80, 150]);
}

/** "O motorista chegou": três notas subindo e vibração mais longa (para quem está dentro de casa ouvir). */
export function avisoChegou() {
  if (emMudo() || !iniciarAudio() || ctx.state !== 'running') return;
  const t = ctx.currentTime + 0.03;
  nota([784], t, 0.16, 0.22);
  nota([988], t + 0.18, 0.16, 0.22);
  nota([1319], t + 0.36, 0.4, 0.22);
  vibrar([200, 80, 200, 80, 450]);
}

// Qualquer toque na tela libera o áudio do navegador. Se uma chamada já estava esperando, toca na hora.
function destravar() {
  iniciarAudio();
  if (tocando) setTimeout(() => { if (ctx && ctx.state === 'running') ciclo(); }, 120);
}
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', destravar, { passive: true });
  document.addEventListener('keydown', destravar, { passive: true });
  // voltou para o app (ou destravou a tela): o navegador costuma pausar o áudio, então acorda de novo
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); });
}
