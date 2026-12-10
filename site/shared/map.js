import { lerModo, setModo } from './tema.js';
import { MAP_STYLE, MAP_STYLE_ESCURO, TILE_URL, TILE_ATTR, CENTER, ESTILOS } from './config.js';
import { clarearEscuro } from './mapa-escuro.js';
import { pintarRota } from './mapa-rota.js';
import { ic } from './icones.js';

export const lerEstilo = () => { try { const v = localStorage.getItem('rj-estilo'); return ESTILOS[v] ? v : 'rota'; } catch (e) { return 'rota'; } };

const L = window.L;

const CDN = [
  ['https://cdn.jsdelivr.net/npm/maplibre-gl@4.7.1/dist/maplibre-gl.js', 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js'],
  ['https://cdn.jsdelivr.net/npm/@maplibre/maplibre-gl-leaflet@0.0.22/leaflet-maplibre-gl.js', 'https://unpkg.com/@maplibre/maplibre-gl-leaflet@0.0.22/leaflet-maplibre-gl.js'],
];
const carregar = (url) => new Promise((ok, no) => {
  const e = document.createElement('script'); e.src = url; e.onload = ok; e.onerror = no; document.head.appendChild(e);
});
let _vet;
/** Carrega o mapa vetorial uma vez. Devolve false se algo falhar (aí fica o mapa de imagens). */
function vetorial() {
  if (_vet) return _vet;
  _vet = (async () => {
    try {
      if (!document.getElementById('mlcss')) {
        const c = document.createElement('link'); c.id = 'mlcss'; c.rel = 'stylesheet';
        c.href = 'https://cdn.jsdelivr.net/npm/maplibre-gl@4.7.1/dist/maplibre-gl.css'; document.head.appendChild(c);
      }
      if (!window.maplibregl) for (const u of CDN[0]) { try { await carregar(u); break; } catch (e) {} }
      if (!window.maplibregl) return false;
      if (!L.maplibreGL) for (const u of CDN[1]) { try { await carregar(u); break; } catch (e) {} }
      return !!(L.maplibreGL && document.createElement('canvas').getContext('webgl'));
    } catch (e) { return false; }
  })();
  return _vet;
}

export function criarMapa(el, onClick) {
  if (!L) {
    el.innerHTML = '<div class="nomap"><div class="nomap-ruas"></div><div class="nomap-msg"><b>Mapa sem conexão</b><span>Verifique a internet. Você ainda pode pedir a corrida pelo endereço.</span><button type="button" id="mapaRetry">Tentar de novo</button></div></div>';
    const r = el.querySelector('#mapaRetry');
    if (r) r.addEventListener('click', () => location.reload());
    return null;
  }
  // Arrastar rápido: o mapa para logo (sem "voar" para fora da tela) e não passa dos limites do Brasil.
  const m = L.map(el, {
    zoomControl: false, attributionControl: false,
    inertiaDeceleration: 5000, inertiaMaxSpeed: 1400, easeLinearity: 0.3, bounceAtZoomLimits: false,
    maxBounds: [[-34.5, -74.5], [6, -33]], maxBoundsViscosity: 1,
  }).setView(CENTER, 14);
  // Mapa de imagens aparece na hora; o vetorial (estilo Google Maps) entra por cima quando carregar.
  let chaveEst = lerEstilo();
  const sat = () => !!ESTILOS[chaveEst].raster;
  const base = L.tileLayer(sat() ? ESTILOS.satelite.raster : TILE_URL, { maxZoom: 19, detectRetina: false }).addTo(m);
  let escuro = lerModo();
  const estilo = () => (escuro ? MAP_STYLE_ESCURO : (ESTILOS[chaveEst].url || MAP_STYLE));
  let gl = null;
  const el2 = m.getContainer();
  const marcar = () => { el2.classList.toggle('mapa-escuro', escuro); el2.classList.toggle('mapa-sat', sat()); };
  marcar();
  const criarGl = () => vetorial().then((ok) => {
    if (!ok || gl || sat() || !m._container || !m._container.isConnected) return;
    gl = L.maplibreGL({ style: estilo(), interactive: false }).addTo(m);
    const g = gl.getMaplibreMap && gl.getMaplibreMap();
    const trocar = () => { try { m.removeLayer(base); } catch (e) {} };
    if (g) {
      // as cores do mapa escuro entram quando o estilo carrega e de novo no primeiro quadro desenhado (garante nos celulares lentos)
      const aplicar = () => { if (escuro) clarearEscuro(g); else if (ESTILOS[chaveEst].tema === 'rota') pintarRota(g); };
      g.on('style.load', () => { aplicar(); g.once('idle', aplicar); });
      if (g.isStyleLoaded()) aplicar(); else g.once('idle', aplicar);
    }
    if (g) g.once('idle', trocar); // só some o mapa de imagens depois que o vetorial desenhou
  });
  if (!sat()) criarGl();
  /** Troca o estilo do mapa (detalhado, colorido, limpo ou satélite) e lembra a escolha. */
  const setEstilo = (chave) => {
    if (!ESTILOS[chave]) return;
    chaveEst = chave;
    try { localStorage.setItem('rj-estilo', chave); } catch (e) { /* ignora */ }
    marcar();
    if (sat()) {
      if (gl) { try { m.removeLayer(gl); } catch (e) {} gl = null; }
      base.setUrl(ESTILOS.satelite.raster); if (!m.hasLayer(base)) base.addTo(m);
    } else {
      base.setUrl(TILE_URL);
      const g = gl && gl.getMaplibreMap && gl.getMaplibreMap();
      if (g) { try { g.setStyle(estilo(), { diff: false }); } catch (e) { /* fica o mapa de imagens */ } } else criarGl();
    }
  };
  // Botão claro/escuro (lembra a escolha neste aparelho)
  let botao = null;
  const aplicarEscuro = (v) => {
    escuro = !!v; setModo(escuro);
    if (botao) { botao.innerHTML = ic(escuro ? 'sol' : 'lua'); botao.setAttribute('aria-label', escuro ? 'Mapa claro' : 'Mapa escuro'); }
    marcar();
    const g = gl && gl.getMaplibreMap && gl.getMaplibreMap();
    if (g) { try { g.setStyle(estilo(), { diff: false }); } catch (e) { /* fica o mapa de imagens */ } }   // 'style.load' reaplica o clareamento
  };
  const Botao = L.Control.extend({
    onAdd() {
      const b = botao = L.DomUtil.create('button', 'mapmode');
      b.type = 'button';
      b.innerHTML = ic(escuro ? 'sol' : 'lua'); b.setAttribute('aria-label', escuro ? 'Mapa claro' : 'Mapa escuro');
      L.DomEvent.disableClickPropagation(b);
      b.onclick = () => aplicarEscuro(!escuro);
      return b;
    },
  });
  new Botao({ position: 'topright' }).addTo(m);
  L.control.attribution({ position: 'topleft', prefix: false }).addAttribution(TILE_ATTR).addTo(m);
  const mp = { m, g: L.layerGroup().addTo(m), car: null, chave: '', frota: [], setEscuro: aplicarEscuro, escuro: () => escuro, setEstilo, estilo: () => chaveEst };
  if (onClick) m.on('click', (e) => onClick([+e.latlng.lat.toFixed(5), +e.latlng.lng.toFixed(5)]));
  setTimeout(() => m.invalidateSize(), 200);
  return mp;
}

export const limpar = (mp) => mp && mp.g.clearLayers();

export function ponto(mp, ll, { cor = '#FF6B57', raio = 9, nome = '' } = {}) {
  if (!mp) return;
  const c = L.circleMarker(ll, { radius: raio, color: '#fff', weight: 3, fillColor: cor, fillOpacity: 1 }).addTo(mp.g);
  if (nome) c.bindTooltip(nome, { permanent: true, direction: 'top', offset: [0, -6], className: 'bt' });
}

export function destino(mp, ll, nome) {
  if (!mp) return;
  L.marker(ll, { icon: L.divIcon({ className: '', html: '<div class="destpin"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }), interactive: false })
    .bindTooltip(nome || '', { permanent: !!nome, direction: 'right', offset: [12, 0], className: 'bt' })
    .addTo(mp.g);
}

export function linha(mp, pts, { tracejada = false, cor = '#FF6B57', largura = 5, opacidade = 1 } = {}) {
  if (!mp || !pts || pts.length < 2) return;
  L.polyline(pts, { color: cor, weight: largura, opacity: opacidade, lineCap: 'round', lineJoin: 'round', dashArray: tracejada ? '1 9' : null }).addTo(mp.g);
}

export function enquadrar(mp, pts, { baixo = 320, chave, zoom = 15 } = {}) {
  if (!mp) return;
  if (chave !== undefined) {
    if (mp.chave === chave) return;
    mp.chave = chave;
  }
  if (pts && pts.length > 1) {
    mp.m.fitBounds(L.latLngBounds(pts), { paddingTopLeft: [28, 70], paddingBottomRight: [28, baixo], animate: false, maxZoom: 16 });
  } else if (pts && pts.length === 1) {
    mp.m.setView(pts[0], zoom, { animate: false });
  }
}

/* ---------------------------------------------------------------- carros */
// Carro visto de cima, com sombra, vidros e faróis. A cor segue o tema do app.
const carroSvg = (cor) => `<svg viewBox="0 0 40 72" aria-hidden="true">
  <ellipse cx="21" cy="41" rx="17" ry="32" fill="#000" opacity=".22"/>
  <path d="M20 3C30 3 35 10 35 20V54C35 64 29 69 20 69S5 64 5 54V20C5 10 10 3 20 3Z" fill="${cor}" stroke="#fff" stroke-width="2.6"/>
  <path d="M10 22Q20 16.5 30 22L28 32Q20 29 12 32Z" fill="#17282A" opacity=".92"/>
  <rect x="10.5" y="32" width="19" height="15" rx="4" fill="#fff" opacity=".28"/>
  <path d="M12 49Q20 52 28 49L30 57Q20 61 10 57Z" fill="#17282A" opacity=".88"/>
  <ellipse cx="11.5" cy="7.5" rx="3" ry="2" fill="#FFF1B0"/><ellipse cx="28.5" cy="7.5" rx="3" ry="2" fill="#FFF1B0"/>
  <rect x="1.5" y="24" width="4.5" height="6" rx="2" fill="${cor}" stroke="#fff" stroke-width="1.6"/><rect x="34" y="24" width="4.5" height="6" rx="2" fill="${cor}" stroke="#fff" stroke-width="1.6"/>
</svg>`;
const iconeCarro = (cor, escala = 1) => {
  const w = Math.round(30 * escala), h = Math.round(54 * escala);
  return L.divIcon({ className: '', iconSize: [w, h], iconAnchor: [w / 2, h / 2], html: `<div class="carico" style="width:${w}px;height:${h}px">${carroSvg(cor)}</div>` });
};

const rad = (g) => (g * Math.PI) / 180;
/** Direção (graus, 0 = norte) de a para b. */
export function rumo(a, b) {
  const dy = b.lat - a.lat, dx = (b.lng - a.lng) * Math.cos(rad((a.lat + b.lat) / 2));
  return ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
}
function girarCarro(mk, ang) {
  const atual = mk._ang == null ? ang : mk._ang;
  mk._ang = atual + ((((ang - atual) % 360) + 540) % 360) - 180; // sempre pelo lado mais curto
  const el = mk.getElement && mk.getElement();
  const c = el && el.querySelector('.carico');
  if (c) c.style.transform = `rotate(${mk._ang}deg)`;
}
/** Desliza o marcador até o novo ponto (suave) e vira o carro para onde ele anda. */
export function deslizar(mk, ll, ms) {
  const de = mk.getLatLng(), para = L.latLng(ll), dist = de.distanceTo(para);
  if (dist < 2) return;
  if (mk._raf) cancelAnimationFrame(mk._raf);
  if (dist > 800) { mk.setLatLng(para); mk._raf = null; return; } // salto grande: não faz sentido animar
  if (dist > 6) girarCarro(mk, rumo(de, para));
  const t0 = performance.now(), dur = ms || Math.min(5000, Math.max(700, dist * 90));
  const passo = (t) => {
    const k = Math.min(1, (t - t0) / dur);
    mk.setLatLng([de.lat + (para.lat - de.lat) * k, de.lng + (para.lng - de.lng) * k]);
    mk._raf = k < 1 ? requestAnimationFrame(passo) : null;
  };
  mk._raf = requestAnimationFrame(passo);
}

/** O carro do motorista da corrida (destaque). A primeira vez aparece parado; depois desliza. */
export function moverCarro(mp, ll, ms) {
  if (!mp || !ll) return;
  if (!mp.car) {
    mp.car = L.marker(ll, { icon: iconeCarro('var(--coral)', 1.1), interactive: false, zIndexOffset: 1000 }).addTo(mp.m);
    return;
  }
  deslizar(mp.car, ll, ms);
}
export function removerCarro(mp) {
  if (mp && mp.car) {
    if (mp.car._raf) cancelAnimationFrame(mp.car._raf);
    mp.car.remove();
    mp.car = null;
  }
}

/** Posição atual do carro do motorista (para a câmera seguir). */
export const posCarro = (mp) => (mp && mp.car ? mp.car.getLatLng() : null);

/** Carros livres por perto (menores, na cor do tema). Reaproveita os marcadores para eles deslizarem em vez de pular. */
export function frota(mp, pontos) {
  if (!mp) return;
  const sobra = [...mp.frota], novos = [];
  for (const p of pontos || []) {
    let k = -1, kd = 600;
    sobra.forEach((m, i) => { const d = m.getLatLng().distanceTo(p); if (d < kd) { kd = d; k = i; } });
    if (k >= 0) { const m = sobra.splice(k, 1)[0]; deslizar(m, p, 3000); novos.push(m); }
    else novos.push(L.marker(p, { icon: iconeCarro('var(--teal)', 0.72), interactive: false, zIndexOffset: 300 }).addTo(mp.m));
  }
  sobra.forEach((m) => { if (m._raf) cancelAnimationFrame(m._raf); m.remove(); });
  mp.frota = novos;
}
export const removerFrota = (mp) => frota(mp, []);

/** Marcador numerado (resultado de busca). `aoTocar` recebe o número. */
export function numerado(mp, ll, n, { aoTocar, ativo = false } = {}) {
  if (!mp) return;
  const mk = L.marker(ll, {
    icon: L.divIcon({ className: '', html: `<div class="numpin${ativo ? ' on' : ''}"><b>${n}</b></div>`, iconSize: [30, 38], iconAnchor: [15, 36] }),
    keyboard: false, zIndexOffset: 500,
  }).addTo(mp.g);
  if (aoTocar) mk.on('click', () => aoTocar(n));
}

/** Mapa de calor simples: manchas por onde saíram mais pedidos (amarelo → laranja → vermelho). */
export function calor(mp, celulas) {
  if (!mp) return;
  if (!mp.cg) mp.cg = L.layerGroup().addTo(mp.m);
  mp.cg.clearLayers();
  const max = Math.max(1, ...celulas.map((c) => c.pedidos));
  celulas.forEach((c) => {
    const k = c.pedidos / max;
    L.circle([c.lat, c.lng], { radius: 560, stroke: false, fillColor: k > 0.66 ? '#E11D48' : k > 0.33 ? '#F97316' : '#FACC15', fillOpacity: 0.22 + 0.33 * k, interactive: false }).addTo(mp.cg);
  });
}
