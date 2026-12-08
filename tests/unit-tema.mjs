// Testes do tema claro/escuro: node tests/unit-tema.mjs
import assert from 'node:assert/strict';
const guarda = {};
let sistema = false;
globalThis.localStorage = { getItem: (k) => (k in guarda ? guarda[k] : null), setItem: (k, v) => { guarda[k] = String(v); } };
const vars = {}; const eventos = [];
globalThis.document = { documentElement: { style: { setProperty: (k, v) => { vars[k] = v; } }, dataset: {} }, querySelector: () => null, querySelectorAll: () => [], title: 'Rota Justa' };
const ouvintes = [];
globalThis.window = { matchMedia: () => ({ get matches() { return sistema; }, addEventListener: (_, f) => ouvintes.push(f) }), dispatchEvent: (e) => eventos.push(e.detail), addEventListener() {} };
globalThis.CustomEvent = class { constructor(n, o) { this.type = n; this.detail = o && o.detail; } };

const T = await import('../site/shared/tema.js');

// padrão: segue o celular
assert.equal(T.lerAparencia(), 'auto');
assert.equal(document.documentElement.dataset.tema, 'claro');
sistema = true; assert.equal(T.escuroAgora(), true, 'auto + celular escuro = escuro');
sistema = false;

// escolha explícita
T.definirAparencia('escuro');
assert.equal(document.documentElement.dataset.tema, 'escuro'); assert.equal(vars['--sand'], '#0D1517'); assert.equal(vars['--ink'], '#E9F2F0');
assert.deepEqual(eventos.at(-1), { escuro: true }, 'o mapa é avisado');
T.definirAparencia('claro');
assert.equal(document.documentElement.dataset.tema, 'claro'); assert.equal(vars['--sand'], '#FFF6EE'); assert.equal(vars['--on'], '#0B5F63');
// automático acompanha o celular quando ele muda
T.definirAparencia('auto'); sistema = true; ouvintes.forEach((f) => f());
assert.equal(document.documentElement.dataset.tema, 'escuro', 'celular ficou escuro, app também');
sistema = false; ouvintes.forEach((f) => f());
assert.equal(document.documentElement.dataset.tema, 'claro');
// quem já escolheu o mapa escuro (versão antiga) continua escuro
delete guarda['rj-aparencia']; guarda['rj-mapa'] = 'escuro';
assert.equal(T.lerAparencia(), 'escuro'); delete guarda['rj-mapa'];

// legibilidade: em TODOS os temas do admin, texto e destaques passam das regras de contraste no escuro
for (const nome of Object.keys(T.PRESETS)) {
  const c = T.coresEscuras({ tema: nome });
  assert.ok(T.contraste(c.ink, c.sheet) >= 12, `${nome}: texto principal`);
  assert.ok(T.contraste(c.muted, c.sheet) >= 5, `${nome}: texto secundário ${T.contraste(c.muted, c.sheet).toFixed(1)}`);
  assert.ok(T.contraste(c.on, c.sheet) >= 5, `${nome}: destaque ${T.contraste(c.on, c.sheet).toFixed(1)}`);
  assert.ok(T.contraste(c.coral, c.sheet) >= 4.5, `${nome}: botão principal`);
  assert.ok(T.contraste('#ffffff', c.teal) >= 4.5, `${nome}: texto branco sobre o azul-petróleo ${T.contraste('#ffffff', c.teal).toFixed(1)}`);
  assert.ok(T.contraste(c.teal, c.sheet) >= 1.9, `${nome}: bloco colorido aparece no fundo escuro`);
}
// cor própria do admin também
const custom = T.coresEscuras({ cor1: '#0A0A0A', cor2: '#222222' });
assert.ok(T.contraste(custom.on, custom.sheet) >= 5 && T.contraste(custom.coral, custom.sheet) >= 4.5, 'cores escuras demais são clareadas');
// modo claro: texto de destaque legível sobre o branco em todos os temas
for (const nome of Object.keys(T.PRESETS)) { const c = T.coresDe({ tema: nome }); assert.ok(T.contraste(c.teal, '#ffffff') >= 4.5, `${nome} claro: destaque`); }
console.log('OK: tema claro/escuro (preferência, automático, contraste em todos os temas)');
