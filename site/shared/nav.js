// Navegação dentro do app: rota com passos (OSRM), texto das manobras em português,
// distância até o próximo passo, tempo restante e aviso por voz. Sem Google Maps.
import { hav } from './pricing.js';

const OSRM = 'https://router.project-osrm.org/route/v1/driving';

/** Busca a rota. Devolve { pts, km, min, passos } ou null se o servidor de rotas falhar. */
export async function rotaPassos(a, b, { passos = true } = {}) {
  try {
    const c = new AbortController();
    const t = setTimeout(() => c.abort(), 6000);
    const r = await fetch(`${OSRM}/${a[1]},${a[0]};${b[1]},${b[0]}?overview=full&geometries=geojson&steps=${passos}`, { signal: c.signal });
    clearTimeout(t);
    const j = await r.json();
    const rt = j.routes && j.routes[0];
    if (!rt) return null;
    const pts = rt.geometry.coordinates.map((p) => [p[1], p[0]]);
    return { pts, km: rt.distance / 1000, min: Math.max(1, Math.round(rt.duration / 60)), passos: passos ? manobras(rt.legs.flatMap((l) => l.steps)) : [] };
  } catch (e) {
    return null;
  }
}

const SETA = { left: '⬅', right: '➡', 'slight left': '↖', 'slight right': '↗', 'sharp left': '↙', 'sharp right': '↘', uturn: '↩', straight: '⬆' };
const FEM = /^(rua|avenida|alameda|travessa|estrada|rodovia|praça|via|ladeira|marginal|vila|vicinal)\b/i;
const MASC = /^(beco|largo|caminho|viaduto|trevo|anel|contorno|acesso)\b/i;
const em = (n) => (!n ? '' : FEM.test(n) ? ` na ${n}` : MASC.test(n) ? ` no ${n}` : ` em ${n}`);
const lado = (m) => ({ left: 'à esquerda', right: 'à direita', 'slight left': 'à esquerda', 'slight right': 'à direita', 'sharp left': 'à esquerda', 'sharp right': 'à direita' }[m] || '');

/** Frase e seta de uma manobra do OSRM. */
export function textoManobra(st) {
  const m = st.maneuver || {}, n = st.name || '', mod = m.modifier || '';
  switch (m.type) {
    case 'depart': return { txt: n ? `Siga ${FEM.test(n) ? 'pela' : MASC.test(n) ? 'pelo' : 'por'} ${n}` : 'Siga em frente', seta: '⬆' };
    case 'arrive': return { txt: mod === 'left' ? 'Você chegou. O destino fica à esquerda' : mod === 'right' ? 'Você chegou. O destino fica à direita' : 'Você chegou ao destino', seta: '🏁' };
    case 'roundabout': case 'rotary': case 'roundabout turn': return { txt: `Na rotatória, pegue a ${m.exit || 1}ª saída${em(n)}`, seta: '⟳' };
    case 'fork': return { txt: `Mantenha-se ${lado(mod) || 'em frente'}${em(n)}`, seta: SETA[mod] || '⬆' };
    case 'end of road': return { txt: `No fim da via, vire ${lado(mod) || 'à frente'}${em(n)}`, seta: SETA[mod] || '⬆' };
    case 'merge': return { txt: `Entre na via${em(n)}`, seta: SETA[mod] || '⬆' };
    case 'on ramp': case 'off ramp': return { txt: `Pegue a saída ${lado(mod)}${em(n)}`.replace('  ', ' '), seta: SETA[mod] || '⬆' };
    case 'new name': case 'continue': return { txt: mod === 'straight' || !mod ? `Siga em frente${em(n)}` : `Continue ${lado(mod)}${em(n)}`, seta: SETA[mod] || '⬆' };
    case 'turn': default:
      if (mod === 'uturn') return { txt: 'Faça o retorno', seta: '↩' };
      if (mod === 'straight') return { txt: `Siga em frente${em(n)}`, seta: '⬆' };
      if (mod.startsWith('slight')) return { txt: `Curva leve ${lado(mod)}${em(n)}`, seta: SETA[mod] };
      if (mod.startsWith('sharp')) return { txt: `Curva fechada ${lado(mod)}${em(n)}`, seta: SETA[mod] };
      return { txt: `Vire ${lado(mod) || 'à frente'}${em(n)}`, seta: SETA[mod] || '⬆' };
  }
}

/** Lista de manobras: cada uma com o texto, o ponto onde acontece e a distância do trecho anterior. */
function manobras(steps) {
  return steps.map((st, i) => ({ ...textoManobra(st), loc: [st.maneuver.location[1], st.maneuver.location[0]], trecho: i ? steps[i - 1].distance : 0, tipo: st.maneuver.type }));
}

export const fmtDist = (m) => (m < 1000 ? `${m < 100 ? Math.round(m / 10) * 10 : Math.round(m / 50) * 50} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);
export const fmtMin = (min) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`);

/** Distância (m) de um ponto até a linha da rota e a posição do ponto mais próximo nela. */
export function sobreRota(p, pts) {
  let melhor = Infinity, idx = 0;
  const k = Math.cos((p[0] * Math.PI) / 180);
  for (let i = 0; i < pts.length - 1; i++) {
    const [ay, ax] = pts[i], [by, bx] = pts[i + 1];
    const dx = (bx - ax) * k, dy = by - ay, l2 = dx * dx + dy * dy;
    let t = l2 ? (((p[1] - ax) * k) * dx + (p[0] - ay) * dy) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    const d = hav(p, [ay + dy * t, ax + (bx - ax) * t]) * 1000;
    if (d < melhor) { melhor = d; idx = i; }
  }
  return { dist: melhor, idx };
}
/** Km que faltam até o fim da rota, a partir do segmento `idx`. */
export function kmRestante(p, pts, idx) {
  let km = hav(p, pts[Math.min(idx + 1, pts.length - 1)]);
  for (let i = idx + 1; i < pts.length - 1; i++) km += hav(pts[i], pts[i + 1]);
  return km;
}

/** Voz (se o aparelho tiver). */
export function falar(txt) {
  try {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(txt);
    u.lang = 'pt-BR'; u.rate = 1.02;
    window.speechSynthesis.speak(u);
  } catch (e) { /* sem voz */ }
}

/** Parte do percurso que ainda falta: some o trecho por onde o carro já passou. Se estiver longe da rota, mostra ela inteira. */
export function restante(p, pts) {
  if (!p || !pts || pts.length < 2) return pts;
  const sr = sobreRota(p, pts);
  if (sr.dist > 150) return pts;
  return [p, ...pts.slice(sr.idx + 1)];
}
