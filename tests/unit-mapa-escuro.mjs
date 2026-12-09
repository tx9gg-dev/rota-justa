// Cores do mapa escuro: ruas bem claras, fundo cinza-esverdeado. node tests/unit-mapa-escuro.mjs
import assert from 'node:assert/strict';
import { clarearEscuro, corDaRua, COR } from '../site/shared/mapa-escuro.js';

const camadas = [
  { id: 'background', type: 'background' },
  { id: 'park', type: 'fill', 'source-layer': 'park' },
  { id: 'water', type: 'fill', 'source-layer': 'water' },
  { id: 'building', type: 'fill', 'source-layer': 'building' },
  { id: 'highway_minor', type: 'line', 'source-layer': 'transportation' },
  { id: 'highway_major_casing', type: 'line', 'source-layer': 'transportation' },
  { id: 'highway_motorway', type: 'line', 'source-layer': 'transportation' },
  { id: 'road_secondary_tertiary', type: 'line', 'source-layer': 'transportation' },
  { id: 'railway', type: 'line', 'source-layer': 'transportation' },
  { id: 'label_road', type: 'symbol', 'source-layer': 'transportation_name' },
];
const aplicado = {};
const g = { getStyle: () => ({ layers: camadas }), setPaintProperty: (id, p, v) => { (aplicado[id] ||= {})[p] = v; } };
assert.ok(clarearEscuro(g) >= 15);
assert.equal(aplicado.background['background-color'], COR.fundo);
assert.equal(aplicado.highway_minor['line-color'], COR.ruaComum);
assert.equal(aplicado.highway_minor['line-opacity'], 1);
assert.equal(aplicado.highway_motorway['line-color'], COR.ruaMaior);
assert.equal(aplicado.road_secondary_tertiary['line-color'], COR.ruaSecundaria);
assert.equal(aplicado.highway_major_casing['line-color'], COR.casing);
assert.notEqual(aplicado.railway['line-color'], COR.ruaComum, 'trilho não vira rua');
assert.equal(aplicado.label_road['text-color'], COR.texto);
// contraste: a rua comum tem que ser bem mais clara que o fundo (razão de luminância > 4)
const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const razao = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
assert.ok(razao(COR.ruaComum, COR.fundo) > 4, 'contraste da rua comum: ' + razao(COR.ruaComum, COR.fundo).toFixed(2));
assert.ok(razao(COR.ruaMaior, COR.fundo) > 7);
assert.ok(razao(COR.texto, COR.fundo) > 7);
assert.equal(corDaRua('x_service'), COR.ruaComum);
// estilo ainda não carregou: não quebra
assert.equal(clarearEscuro({ getStyle() { throw new Error('sem estilo'); } }), 0);
console.log('OK: mapa escuro (cores, contraste das ruas)');
