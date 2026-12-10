// Cores do mapa "Rota Justa" (claro, ruas azul-acinzentadas, casinhas bege). node tests/unit-mapa-rota.mjs
import assert from 'node:assert/strict';
import { pintarRota, COR_ROTA as C, COR_POI } from '../site/shared/mapa-rota.js';

const camadas = [
  { id: 'background', type: 'background' },
  { id: 'park', type: 'fill', 'source-layer': 'park' },
  { id: 'landcover_wood', type: 'fill', 'source-layer': 'landcover' },
  { id: 'water', type: 'fill', 'source-layer': 'water' },
  { id: 'waterway', type: 'line', 'source-layer': 'waterway' },
  { id: 'building', type: 'fill', 'source-layer': 'building' },
  { id: 'building-3d', type: 'fill-extrusion', 'source-layer': 'building' },
  { id: 'highway_minor', type: 'line', 'source-layer': 'transportation' },
  { id: 'highway_major_casing', type: 'line', 'source-layer': 'transportation' },
  { id: 'highway_motorway', type: 'line', 'source-layer': 'transportation' },
  { id: 'railway', type: 'line', 'source-layer': 'transportation' },
  { id: 'label_road', type: 'symbol', 'source-layer': 'transportation_name' },
  { id: 'poi_r20', type: 'symbol', 'source-layer': 'poi' },
  { id: 'label_city', type: 'symbol', 'source-layer': 'place' },
];
const ap = {};
const g = { getStyle: () => ({ layers: camadas }), setPaintProperty: (id, p, v) => { (ap[id] ||= {})[p] = v; } };
assert.ok(pintarRota(g) >= 20);
assert.equal(ap.background['background-color'], C.fundo);
assert.equal(ap.park['fill-color'], C.parque);
assert.equal(ap.landcover_wood['fill-color'], C.mata);
assert.equal(ap.water['fill-color'], C.agua);
assert.equal(ap.building['fill-color'], C.predio);
assert.deepEqual(ap.building['fill-opacity'].slice(0, 3), ['interpolate', ['linear'], ['zoom']], 'casinhas só de perto');
assert.equal(ap['building-3d']['fill-extrusion-opacity'], 0, 'sem prédios em 3D (visual chapado)');
assert.equal(ap.highway_minor['line-color'], C.rua);
assert.equal(ap.highway_motorway['line-color'], C.ruaForte);
assert.equal(ap.highway_major_casing['line-color'], C.ruaBorda);
assert.notEqual(ap.railway['line-color'], C.rua, 'trilho não vira rua');
assert.equal(ap.label_road['text-color'], C.textoRua);
assert.equal(ap.poi_r20['text-color'], COR_POI, 'lugares com cor por tipo');
assert.equal(ap.label_city['text-color'], C.texto);
// legibilidade: nome da rua e rua contra o fundo
const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const razao = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
assert.ok(razao(C.textoRua, C.fundo) > 4.5, 'texto da rua: ' + razao(C.textoRua, C.fundo).toFixed(2));
assert.ok(razao(C.rua, C.fundo) > 1.3, 'rua precisa aparecer no fundo: ' + razao(C.rua, C.fundo).toFixed(2));
assert.equal(pintarRota({ getStyle() { throw new Error('sem estilo'); } }), 0);
console.log('OK: mapa Rota Justa (cores, casinhas, lugares por tipo)');
