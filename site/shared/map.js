import { MAP_STYLE, MAP_STYLE_ESCURO, TILE_URL, TILE_ATTR, CENTER, GOOGLE_MAPS_KEY, MAPA_PROVEDOR } from './config.js';
import { CarroAnimado } from './animar.js';
import { escuroAgora, definirAparencia } from './tema.js';
import { usaGoogle, criarSessao, urlTiles, buscarCopyright } from './mapa-google.js';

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

/** Qual mapa está valendo (para o teste e para a tela de configurações): 'google' ou 'osm'. */
export const provedorAtual = () => document.documentElement.dataset.mapa || 'osm';

export function criarMapa(el, onClick) {
  if (!L) {
    el.innerHTML = '<div class="nomap">O mapa não carregou. Verifique a internet.</div>';
    return null;
  }
  const m = L.map(el, { zoomControl: false, attributionControl: false }).setView(CENTER, 14);
  const el2 = m.getContainer();
  let escuro = escuroAgora();
  el2.classList.toggle('mapa-escuro', escuro);
  let base = null, gl = null, camadaG = null, atribG = null, sessaoG = null, usandoGoogle = false;
  const estilo = () => (escuro ? MAP_STYLE_ESCURO : MAP_STYLE);

  /* ---- mapa padrão: imagens do OpenStreetMap na hora; o vetorial (estilo Google Maps) entra por cima quando carregar ---- */
  function ligarOsm() {
    usandoGoogle = false; document.documentElement.dataset.mapa = 'osm';
    if (camadaG) { try { m.removeLayer(camadaG); } catch (e) {} camadaG = null; }
    if (atribG) { atribG.remove(); atribG = null; }
    if (!base) base = L.tileLayer(TILE_URL, { maxZoom: 19, detectRetina: false }).addTo(m);
    vetorial().then((ok) => {
      if (!ok || usandoGoogle || gl || !m._container || !m._container.isConnected) return;
      gl = L.maplibreGL({ style: estilo(), interactive: false }).addTo(m);
      const g = gl.getMaplibreMap && gl.getMaplibreMap();
      const trocar = () => { try { if (base) m.removeLayer(base); base = null; } catch (e) {} };
      if (g) g.once('idle', trocar); // só some o mapa de imagens depois que o vetorial desenhou
    });
  }

  /* ---- mapa do Google (só com chave): tiles de ruas pela Map Tiles API. Qualquer falha volta para o padrão. ---- */
  function voltarOsm(motivo) {
    console.warn('Mapa do Google desligado, voltando ao mapa padrão:', motivo);
    document.documentElement.dataset.mapaMotivo = String(motivo || '');
    ligarOsm();
  }
  async function ligarGoogle() {
    try {
      const sessao = await criarSessao(GOOGLE_MAPS_KEY, { escuro });
      if (escuro !== escuroAgora()) return;     // a aparência mudou enquanto esperava: a troca seguinte cuida disso
      sessaoG = sessao.session;
      const velha = camadaG;
      camadaG = L.tileLayer(urlTiles(sessaoG, GOOGLE_MAPS_KEY), { maxZoom: 19, detectRetina: false, className: 'tiles-google' }).addTo(m);
      let erros = 0;
      camadaG.on('tileerror', () => { if (++erros === 6 && usandoGoogle) voltarOsm('os tiles do Google não carregaram (cota, chave ou rede)'); });
      camadaG.once('load', () => { if (velha) { try { m.removeLayer(velha); } catch (e) {} } });
      if (base) { try { m.removeLayer(base); } catch (e) {} base = null; }
      if (gl) { try { m.removeLayer(gl); } catch (e) {} gl = null; }
      usandoGoogle = true; document.documentElement.dataset.mapa = 'google';
      mostrarDireitos();
    } catch (e) { voltarOsm(e.message); }
  }
  // O Google exige mostrar o nome "Google Maps" e o texto de direitos da área visível, sempre visíveis (não escondidos pela folha de baixo).
  function mostrarDireitos() {
    if (!atribG) {
      atribG = document.createElement('div'); atribG.className = 'gattr'; atribG.textContent = 'Google Maps';
      el2.parentElement.appendChild(atribG);
    }
    clearTimeout(mostrarDireitos.t);
    mostrarDireitos.t = setTimeout(async () => {
      if (!usandoGoogle || !sessaoG) return;
      const b = m.getBounds();
      const txt = await buscarCopyright(sessaoG, GOOGLE_MAPS_KEY, m.getZoom(), { north: b.getNorth(), south: b.getSouth(), east: b.getEast(), west: b.getWest() });
      if (atribG) atribG.textContent = 'Google Maps' + (txt ? ' · ' + txt : '');
    }, 600);
  }
  if (usaGoogle(GOOGLE_MAPS_KEY, MAPA_PROVEDOR)) { m.on('moveend', () => { if (usandoGoogle) mostrarDireitos(); }); ligarGoogle(); } else ligarOsm();

  /* ---- claro/escuro: segue a aparência do app (configurações) e o botão do mapa ---- */
  let atualizarBotao = () => {};
  const aplicar = () => {
    escuro = escuroAgora(); atualizarBotao();
    el2.classList.toggle('mapa-escuro', escuro);
    if (usandoGoogle) { ligarGoogle(); return; }
    const g = gl && gl.getMaplibreMap && gl.getMaplibreMap();
    if (g) { try { g.setStyle(estilo()); } catch (e) { /* fica o mapa de imagens */ } }
  };
  const Botao = L.Control.extend({
    onAdd() {
      const b = L.DomUtil.create('button', 'mapmode');
      b.type = 'button';
      atualizarBotao = () => { b.textContent = escuro ? '☀️' : '🌙'; b.setAttribute('aria-label', escuro ? 'Mudar para o modo claro' : 'Mudar para o modo escuro'); };
      atualizarBotao();
      L.DomEvent.disableClickPropagation(b);
      b.onclick = () => definirAparencia(escuro ? 'claro' : 'escuro');   // o app inteiro troca junto com o mapa
      return b;
    },
  });
  new Botao({ position: 'topright' }).addTo(m);
  window.addEventListener('rj-aparencia', aplicar);
  L.control.attribution({ position: 'topleft', prefix: false }).addAttribution(TILE_ATTR).addTo(m);
  const mp = { m, g: L.layerGroup().addTo(m), car: null, chave: '', frota: new Map(), rotaLinha: null, ultimoSeguir: 0 };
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

export function linha(mp, pts, { tracejada = false, cor = '#FF6B57' } = {}) {
  if (!mp || !pts || pts.length < 1) return null;
  if (pts.length < 2) return null;
  L.polyline(pts, { color: '#fff', weight: 9, opacity: .9, lineCap: 'round', interactive: false }).addTo(mp.g);
  mp.rotaLinha = L.polyline(pts, { color: cor, weight: 5, lineCap: 'round', dashArray: tracejada ? '1 9' : null, interactive: false }).addTo(mp.g);
  return mp.rotaLinha;
}
export function encurtarLinha(mp, pts) { if(mp?.rotaLinha&&pts?.length>1) mp.rotaLinha.setLatLngs(pts); }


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

const iconeCarro = (classe='') => L.divIcon({className:'',iconSize:[30,30],iconAnchor:[15,15],html:`<div class="carico ${classe}"><svg viewBox="0 0 30 30"><ellipse cx="15" cy="17" rx="9" ry="12" fill="rgba(0,0,0,.22)"/><rect x="6" y="2" width="18" height="26" rx="8" fill="var(--teal)" stroke="#fff" stroke-width="2"/><rect x="9.5" y="8" width="11" height="7" rx="2.5" fill="var(--coral)"/></svg></div>`});
function novoCarro(mp,classe='',aoMover=null){return new CarroAnimado({criar:ll=>L.marker(ll,{icon:iconeCarro(classe),interactive:false,keyboard:false,zIndexOffset:classe?500:1000}).addTo(mp.m),aoMover});}
export function moverCarro(mp,ll,rumo=null,aoMover=null){if(!mp||!ll)return;if(!mp.car)mp.car=novoCarro(mp);mp.car.aoMover=aoMover;mp.car.alvo(ll,rumo);}
export function rotaDoCarro(mp,rota){if(mp?.car)mp.car.definirRota(rota)}
export function removerCarro(mp){if(mp?.car){mp.car.remover();mp.car=null}}
export function frotaNoMapa(mp,lista){if(!mp)return;const vivos=new Set();for(const d of lista||[]){if(!d?.id||!Number.isFinite(+d.lat)||!Number.isFinite(+d.lng))continue;vivos.add(d.id);let c=mp.frota.get(d.id);if(!c){c=novoCarro(mp,'vizinho');mp.frota.set(d.id,c)}c.alvo([+d.lat,+d.lng],d.rumo??null)}for(const [id,c] of mp.frota)if(!vivos.has(id)){c.remover();mp.frota.delete(id)}}
export const limparFrota=mp=>frotaNoMapa(mp,[]);
export function pontoVoce(mp,ll){if(!mp||!ll)return;L.marker(ll,{icon:L.divIcon({className:'',html:'<div class="voce"><i></i><b></b></div>',iconSize:[22,22],iconAnchor:[11,11]}),interactive:false}).addTo(mp.g)}
export function pulso(mp,ll){if(!mp||!ll)return;L.marker(ll,{icon:L.divIcon({className:'',html:'<div class="pulso"><i></i><b></b></div>',iconSize:[40,40],iconAnchor:[20,20]}),interactive:false}).addTo(mp.g)}
export function seguir(mp,ll,{zoom=17,abaixo=.22,agora=Date.now(),forcar=false}={}){if(!mp||!ll||(!forcar&&agora-mp.ultimoSeguir<250))return;mp.ultimoSeguir=agora;const m=mp.m,p=m.project(ll,zoom);p.y-=m.getSize().y*abaixo;m.setView(m.unproject(p,zoom),zoom,{animate:false})}

/** Marcador numerado (resultado de busca). `aoTocar` recebe o número. */
export function numerado(mp, ll, n, { aoTocar, ativo = false } = {}) {
  if (!mp) return;
  const mk = L.marker(ll, {
    icon: L.divIcon({ className: '', html: `<div class="numpin${ativo ? ' on' : ''}"><b>${n}</b></div>`, iconSize: [30, 38], iconAnchor: [15, 36] }),
    keyboard: false, zIndexOffset: 500,
  }).addTo(mp.g);
  if (aoTocar) mk.on('click', () => aoTocar(n));
}
