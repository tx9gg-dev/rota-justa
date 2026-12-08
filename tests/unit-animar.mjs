// Animação do carro (contas puras, relógio falso): node tests/unit-animar.mjs
import assert from 'node:assert/strict';
import { distancia, prepararRota } from '../site/shared/nav.js';
import { montarTrajeto, difAngulo, girar, duracaoAnim, CarroAnimado, DUR_MIN, DUR_MAX, GIRO_MAX } from '../site/shared/animar.js';
const A = [-23.6, -51.6458], B = [A[0] + 600 / 111320, A[1]], C = [B[0], B[1] + 400 / (111320 * 0.917)];
const pts = [A, B, C], rota = prepararRota(pts);
assert.equal(difAngulo(350, 10), 20); assert.equal(difAngulo(10, 350), -20);
assert.equal(girar(0, 90, 100), GIRO_MAX * 0.1); assert.equal(girar(0, 10, 1000), 10); assert.equal(girar(5, 355, 1000), 355);
assert.equal(duracaoAnim(100), DUR_MIN); assert.equal(duracaoAnim(60000), DUR_MAX); assert.equal(duracaoAnim(3200), 3200);
// contorna a esquina em vez de cortar caminho
const seg = montarTrajeto([A[0] + 500 / 111320, A[1]], [B[0], B[1] + 200 / (111320 * 0.917)], rota);
assert.equal(seg.length, 3); assert.deepEqual(seg[1], B);
assert.equal(montarTrajeto(A, C, null).length, 2); assert.equal(montarTrajeto([A[0], A[1] - 0.01], C, rota).length, 2);

let t = 0, fila = []; const quadros = [];
const marcador = { setLatLng(p) { this.pos = p; }, getElement() { return { querySelector: () => ({ style: (this.estilo = this.estilo || {}) }) }; }, remove() { this.removido = true; } };
const carro = new CarroAnimado({ criar: (p) => { marcador.pos = p; return marcador; }, relogio: () => t, agendar: (f) => { fila.push(f); return fila.length; }, cancelar: () => { fila = []; }, aoMover: (p, r) => quadros.push({ p, r }) });
carro.definirRota(pts);
const rodar = (ms) => { const fim = t + ms; while (t < fim) { t += 16; const f = fila; fila = []; f.forEach((x) => x()); } };
carro.alvo([A[0] + 100 / 111320, A[1]]);
assert.deepEqual(marcador.pos, [A[0] + 100 / 111320, A[1]]);
t = 3000; carro.alvo([A[0] + 400 / 111320, A[1]]); quadros.length = 0; rodar(3200);
assert.ok(quadros.length > 100, 'muitos quadros: ' + quadros.length);
let maxPasso = 0; for (let i = 1; i < quadros.length; i++) maxPasso = Math.max(maxPasso, distancia(quadros[i - 1].p, quadros[i].p));
assert.ok(maxPasso < 6, 'passo máximo por quadro (m): ' + maxPasso);
assert.ok(distancia(marcador.pos, [A[0] + 400 / 111320, A[1]]) < 0.5, 'terminou no alvo');
assert.match(marcador.estilo.transform, /rotate\(/);
assert.ok(Math.abs(difAngulo(carro.rumoAtual, 0)) < 2, 'indo para o norte');
t += 3000; carro.alvo([B[0], B[1] + 150 / (111320 * 0.917)]); quadros.length = 0; rodar(6200);
let maxGiro = 0; for (let i = 1; i < quadros.length; i++) maxGiro = Math.max(maxGiro, Math.abs(difAngulo(quadros[i - 1].r, quadros[i].r)));
assert.ok(maxGiro <= GIRO_MAX * 0.017 + 0.01, 'giro máximo por quadro: ' + maxGiro);
assert.ok(Math.abs(difAngulo(carro.rumoAtual, 90)) < 3, 'depois da esquina vai para o leste: ' + carro.rumoAtual);
// posição repetida não reinicia; salto gigante vai direto
t += 100; const n = quadros.length; carro.alvo([B[0], B[1] + 150 / (111320 * 0.917)]); assert.equal(quadros.length, n);
t += 5000; carro.alvo([A[0] + 0.2, A[1]]); assert.deepEqual(marcador.pos, [A[0] + 0.2, A[1]]);
// entradas inválidas não derrubam
carro.alvo(null); carro.alvo([NaN, 1]); carro.alvo(['a', 'b']);
carro.remover(); assert.ok(marcador.removido);
console.log('OK: animação do carro (desliza, contorna esquina, gira devagar, ignora lixo)');
