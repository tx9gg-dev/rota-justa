// Leaflet FALSO, só para os testes do mapa (não vai para o site). Guarda as camadas para o teste conferir.
(() => {
  const camadas = [];
  class Camada {
    constructor(tipo, url, op) { this.tipo = tipo; this.url = url; this.op = op || {}; this.ev = {}; }
    addTo(m) { if (m._cam) m._cam.push(this); else (m.itens = m.itens || []).push(this); camadas.push(this); if (this.tipo === 'tile') setTimeout(() => this.emit('load'), 5); return this; }
    on(e, f) { (this.ev[e] = this.ev[e] || []).push(f); return this; }
    once(e, f) { const g = (...a) => { f(...a); this.ev[e] = this.ev[e].filter((x) => x !== g); }; return this.on(e, g); }
    emit(e) { (this.ev[e] || []).slice().forEach((f) => f()); }
    remove() { camadas.splice(camadas.indexOf(this), 1); }
    clearLayers() { (this.itens || []).forEach((i) => { const k = camadas.indexOf(i); if (k >= 0) camadas.splice(k, 1); }); this.itens = []; }
    addAttribution() { return this; } setLatLngs(p) { this.pts = p; } bindTooltip() { return this; }
    setLatLng(l) { this.ll = l; (this.hist = this.hist || []).push(l); return this; }
    getElement() { return this._el || (this._el = Object.assign(document.createElement('div'), { innerHTML: '<svg></svg>' })); }
  }
  const L = {
    map(el) {
      const m = { _cam: [], _el: el, ev: {}, setView() { return m; }, getContainer: () => el, on(e, f) { (m.ev[e] = m.ev[e] || []).push(f); return m; }, off() {},
        removeLayer(l) { m._cam = m._cam.filter((x) => x !== l); const i = camadas.indexOf(l); if (i >= 0) camadas.splice(i, 1); },
        getBounds: () => ({ getNorth: () => -23.5, getSouth: () => -23.7, getEast: () => -51.5, getWest: () => -51.7 }), getZoom: () => 15, invalidateSize() {}, getSize: () => ({ x: 400, y: 600 }),
        project: () => ({ x: 0, y: 0 }), unproject: () => [0, 0], fitBounds() {}, emit(e) { (m.ev[e] || []).forEach((f) => f({})); } };
      window.__mapa = m; return m;
    },
    tileLayer: (url, op) => new Camada('tile', url, op),
    layerGroup: () => new Camada('grupo'),
    control: { attribution: () => new Camada('attr') },
    Control: { extend(o) { return function (op) { this.o = op; this.addTo = (m) => { const el = o.onAdd.call(this); m._el.appendChild(el); return this; }; }; } },
    DomUtil: { create: (tag, cls) => { const e = document.createElement(tag); e.className = cls || ''; return e; } },
    DomEvent: { disableClickPropagation() {} },
    latLngBounds: (p) => p, marker: (ll, op) => { const c = new Camada('marker', null, op); c.ll = ll; c.hist = [ll]; return c; }, circleMarker: () => new Camada('ponto'), polyline: (p) => { const c = new Camada('linha'); c.pts = p; return c; }, divIcon: (o) => o,
  };
  window.L = L; window.__L = { camadas, tiles: () => camadas.filter((c) => c.tipo === 'tile'), carros: () => camadas.filter((c) => c.tipo === 'marker' && c.op && c.op.icon && /carico/.test(c.op.icon.html || '')) };
})();
