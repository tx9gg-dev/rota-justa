import { MAP_STYLE, MAP_STYLE_ESCURO, TILE_URL, TILE_ATTR, CENTER } from './config.js';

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

const lerEscuro = () => { try { return localStorage.getItem('rj-mapa') === 'escuro'; } catch (e) { return false; } };
const gravarEscuro = (v) => { try { localStorage.setItem('rj-mapa', v ? 'escuro' : 'claro'); } catch (e) { /* ignora */ } };

export function criarMapa(el, onClick) {
  if (!L) {
    el.innerHTML = '<div class="nomap">O mapa não carregou. Verifique a internet.</div>';
    return null;
  }
  const m = L.map(el, { zoomControl: false, attributionControl: false }).setView(CENTER, 14);
  // Mapa de imagens aparece na hora; o vetorial (estilo Google Maps) entra por cima quando carregar.
  const base = L.tileLayer(TILE_URL, { maxZoom: 19, detectRetina: false }).addTo(m);
  let escuro = lerEscuro();
  const estilo = () => (escuro ? MAP_STYLE_ESCURO : MAP_STYLE);
  let gl = null;
  const el2 = m.getContainer();
  el2.classList.toggle('mapa-escuro', escuro);
  vetorial().then((ok) => {
    if (!ok || !m._container || !m._container.isConnected) return;
    gl = L.maplibreGL({ style: estilo(), interactive: false }).addTo(m);
    const g = gl.getMaplibreMap && gl.getMaplibreMap();
    const trocar = () => { try { m.removeLayer(base); } catch (e) {} };
    if (g) g.once('idle', trocar); // só some o mapa de imagens depois que o vetorial desenhou
  });
  // Botão claro/escuro (lembra a escolha neste aparelho)
  const Botao = L.Control.extend({
    onAdd() {
      const b = L.DomUtil.create('button', 'mapmode');
      b.type = 'button';
      const atualizar = () => { b.textContent = escuro ? '☀️' : '🌙'; b.setAttribute('aria-label', escuro ? 'Mapa claro' : 'Mapa escuro'); };
      atualizar();
      L.DomEvent.disableClickPropagation(b);
      b.onclick = () => {
        escuro = !escuro; gravarEscuro(escuro); atualizar();
        el2.classList.toggle('mapa-escuro', escuro);
        const g = gl && gl.getMaplibreMap && gl.getMaplibreMap();
        if (g) { try { g.setStyle(estilo()); } catch (e) { /* fica o mapa de imagens */ } }
      };
      return b;
    },
  });
  new Botao({ position: 'topright' }).addTo(m);
  L.control.attribution({ position: 'topleft', prefix: false }).addAttribution(TILE_ATTR).addTo(m);
  const mp = { m, g: L.layerGroup().addTo(m), car: null, chave: '' };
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

export function linha(mp, pts, { tracejada = false } = {}) {
  if (!mp || !pts || pts.length < 2) return;
  L.polyline(pts, { color: '#FF6B57', weight: 5, lineCap: 'round', dashArray: tracejada ? '1 9' : null }).addTo(mp.g);
}

export function enquadrar(mp, pts, { baixo = 320, chave } = {}) {
  if (!mp) return;
  if (chave !== undefined) {
    if (mp.chave === chave) return;
    mp.chave = chave;
  }
  if (pts && pts.length > 1) {
    mp.m.fitBounds(L.latLngBounds(pts), { paddingTopLeft: [28, 70], paddingBottomRight: [28, baixo], animate: false, maxZoom: 16 });
  } else if (pts && pts.length === 1) {
    mp.m.setView(pts[0], 15, { animate: false });
  }
}

const iconeCarro = () =>
  L.divIcon({
    className: '', iconSize: [26, 26], iconAnchor: [13, 13],
    html: '<div class="carico"><svg viewBox="0 0 26 26"><rect x="5" y="1" width="16" height="24" rx="7" fill="#0B5F63" stroke="#fff" stroke-width="2"/><rect x="8" y="6" width="10" height="7" rx="2.5" fill="#FF6B57"/></svg></div>',
  });

export function moverCarro(mp, ll) {
  if (!mp || !ll) return;
  if (!mp.car) mp.car = L.marker(ll, { icon: iconeCarro(), interactive: false, zIndexOffset: 1000 }).addTo(mp.m);
  mp.car.setLatLng(ll);
}
export function removerCarro(mp) {
  if (mp && mp.car) {
    mp.car.remove();
    mp.car = null;
  }
}

/** Marcador numerado (resultado de busca). `aoTocar` recebe o número. */
export function numerado(mp, ll, n, { aoTocar, ativo = false } = {}) {
  if (!mp) return;
  const mk = L.marker(ll, {
    icon: L.divIcon({ className: '', html: `<div class="numpin${ativo ? ' on' : ''}"><b>${n}</b></div>`, iconSize: [30, 38], iconAnchor: [15, 36] }),
    keyboard: false, zIndexOffset: 500,
  }).addTo(mp.g);
  if (aoTocar) mk.on('click', () => aoTocar(n));
}
