// Carro que desliza no mapa (como nos apps de corrida): em vez de "pular" a cada posição nova do GPS, ele anda até ela
// no ritmo em que as posições chegam, seguindo as curvas da rota quando há uma, e gira pelo lado mais curto.
// Coordenadas [lat, lng]. A parte do relógio/marcador é injetada, então dá para testar no Node.
import { prepararRota, projetar, distancia, rumo } from './nav.js';

export const DUR_MIN = 700;    // ms: nunca anima mais rápido (evita "tranco")
export const DUR_MAX = 6000;   // ms: nunca mais devagar (o carro não pode ficar muito atrasado)
export const GIRO_MAX = 220;   // graus por segundo: o carro não gira de repente

export const difAngulo = (de, para) => ((((para - de) % 360) + 540) % 360) - 180;
/** Gira `atual` em direção a `alvo` sem passar de GIRO_MAX graus por segundo. */
export const girar = (atual, alvo, dtMs) => { const max = (GIRO_MAX * dtMs) / 1000; return (atual + Math.max(-max, Math.min(max, difAngulo(atual, alvo))) + 360) % 360; };
export const duracaoAnim = (msDesdeUltima) => Math.max(DUR_MIN, Math.min(DUR_MAX, msDesdeUltima || 3000));

/** Ponto e rumo a `ao` metros do início da rota preparada. */
export function pontoEm(r, ao) {
  const { pontos: p, acumulado: a, total } = r;
  const x = Math.max(0, Math.min(total, ao));
  let i = 0;
  while (i < p.length - 2 && a[i + 1] < x) i++;
  const seg = a[i + 1] - a[i], t = seg ? (x - a[i]) / seg : 0;
  return { ponto: [p[i][0] + (p[i + 1][0] - p[i][0]) * t, p[i][1] + (p[i + 1][1] - p[i][1]) * t], rumo: rumo(p[i], p[i + 1]) };
}
/** Pedaço da rota entre duas distâncias (passa pelas esquinas do meio). */
export function trecho(r, de, para) {
  const out = [pontoEm(r, de).ponto];
  for (let i = 1; i < r.pontos.length - 1; i++) if (r.acumulado[i] > de && r.acumulado[i] < para) out.push(r.pontos[i]);
  out.push(pontoEm(r, para).ponto);
  return out;
}
/** Caminho que o carro faz da posição atual até a nova: segue a rota se as duas estão nela, senão reta. */
export function montarTrajeto(de, para, rota = null) {
  if (rota && rota.pontos && rota.pontos.length > 1) {
    const a = projetar(de, rota), b = projetar(para, rota);
    if (a && b && a.dist < 40 && b.dist < 40 && b.percorrido >= a.percorrido - 3 && b.percorrido - a.percorrido < 600) {
      const pts = trecho(rota, a.percorrido, Math.max(a.percorrido, b.percorrido));
      if (pts.length >= 2) return pts;
    }
  }
  return [de, para];
}

export class CarroAnimado {
  constructor({ criar, aoMover = null, relogio = () => performance.now(), agendar = (f) => requestAnimationFrame(f), cancelar = (h) => cancelAnimationFrame(h) } = {}) {
    Object.assign(this, { criar, aoMover, relogio, agendar, cancelar });
    this.marker = null; this.atual = null; this.rumoAtual = 0; this.rumoAlvo = 0; this.rota = null;
    this.anim = null; this.ultimaPos = null; this.ultimaEm = 0; this.h = null; this.ultimoQuadro = 0;
  }
  /** Rota (lista de pontos) por onde o carro anda; sem ela ele vai em linha reta. */
  definirRota(pts) { this.rota = Array.isArray(pts) && pts.length > 1 ? prepararRota(pts) : null; }

  /** Posição nova do GPS. `rumoGps` (opcional) é a direção que o aparelho do motorista mediu. */
  alvo(ll, rumoGps = null) {
    if (!Array.isArray(ll) || ll.length < 2 || !ll.every(Number.isFinite)) return;
    const agora = this.relogio(), gps = rumoGps != null && Number.isFinite(+rumoGps) ? +rumoGps : null;
    if (!this.atual) {
      this.atual = [...ll]; this.ultimaPos = [...ll]; this.ultimaEm = agora;
      if (gps != null) this.rumoAtual = this.rumoAlvo = gps;
      this._pintar(); return;
    }
    if (this.ultimaPos[0] === ll[0] && this.ultimaPos[1] === ll[1]) { if (gps != null) this.rumoAlvo = gps; return; }
    const dur = duracaoAnim(agora - this.ultimaEm), salto = distancia(this.atual, ll);
    this.ultimaPos = [...ll]; this.ultimaEm = agora;
    if (salto > 1500) { this.anim = null; this.atual = [...ll]; this._pintar(); return; }   // teletransporte (voltou do segundo plano): vai direto
    const pts = montarTrajeto(this.atual, ll, this.rota);
    const acum = [0]; for (let i = 1; i < pts.length; i++) acum.push(acum[i - 1] + distancia(pts[i - 1], pts[i]));
    this.anim = { r: { pontos: pts, acumulado: acum, total: acum[acum.length - 1] }, ini: agora, dur };
    if (salto > 3) this.rumoAlvo = gps != null ? gps : rumo(pts[0], pts[pts.length - 1]);
    this._rodar();
  }
  _rodar() { if (this.h == null) { this.ultimoQuadro = this.relogio(); this.h = this.agendar(() => this._quadro()); } }
  _quadro() {
    this.h = null;
    if (!this.anim) return;
    const agora = this.relogio(), dt = Math.min(100, agora - this.ultimoQuadro); this.ultimoQuadro = agora;
    const { r, ini, dur } = this.anim, f = dur <= 0 ? 1 : Math.max(0, Math.min(1, (agora - ini) / dur));
    const s = pontoEm(r, r.total * f);
    this.atual = s.ponto;
    if (r.total > 2) this.rumoAlvo = s.rumo;                    // o rumo "de verdade" é o da rua onde o carro está
    this.rumoAtual = girar(this.rumoAtual, this.rumoAlvo, dt);
    this._pintar();
    if (f >= 1) { this.anim = null; return; }
    this._rodar();
  }
  _pintar() {
    if (!this.atual) return;
    if (!this.marker) this.marker = this.criar(this.atual); else this.marker.setLatLng(this.atual);
    const el = this.marker.getElement && this.marker.getElement(), svg = el && el.querySelector && el.querySelector('svg');
    if (svg) svg.style.transform = `rotate(${this.rumoAtual.toFixed(1)}deg)`;
    if (this.aoMover) this.aoMover(this.atual, this.rumoAtual);
  }
  remover() {
    if (this.h != null) { this.cancelar(this.h); this.h = null; }
    if (this.marker) { try { this.marker.remove(); } catch (e) { /* já saiu */ } }
    this.marker = null; this.atual = null; this.anim = null; this.ultimaPos = null;
  }
}
