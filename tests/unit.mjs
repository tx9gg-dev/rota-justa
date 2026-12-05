// Testes das contas puras: node tests/unit.mjs
import assert from 'node:assert/strict';
import { isValidCpf, formatCpf } from '../site/shared/cpf.js';
import { calcularPreco, TARIFAS_PADRAO } from '../site/shared/pricing.js';

// CPF
assert.equal(isValidCpf('529.982.247-25'), true);
assert.equal(isValidCpf('52998224725'), true);
assert.equal(isValidCpf('529.982.247-24'), false);
assert.equal(isValidCpf('111.111.111-11'), false);
assert.equal(isValidCpf('123'), false);
assert.equal(formatCpf('52998224725'), '529.982.247-25');

// Preço por cidade: centro paga só a base; rua longe do centro paga a mais
const jandaia = { lat: -23.6, lng: -51.6458 };
const mar = TARIFAS_PADRAO['Maringá'];
const centro = calcularPreco({ origem: jandaia, destino: { lat: mar.lat, lng: mar.lng }, tarifa: mar });
assert.equal(centro.preco, 95);
assert.equal(centro.detalhe.km_extra, 0);

const perto = calcularPreco({ origem: jandaia, destino: { lat: -23.43, lng: -51.95 }, tarifa: mar });
assert.equal(perto.preco, 95); // dentro do raio de 8 km

const longe = calcularPreco({ origem: jandaia, destino: { lat: -23.50, lng: -51.95 }, tarifa: mar });
assert.ok(longe.preco > 95, 'rua longe do centro deve custar mais');
assert.ok(longe.detalhe.km_extra > 0);
console.log('Maringá centro', centro.preco, '| rua perto', perto.preco, '| rua longe', longe.preco, `(${longe.detalhe.km_extra} km extras)`);

// Carro dividido: -35%, só quando permitido
const div = calcularPreco({ origem: jandaia, destino: { lat: mar.lat, lng: mar.lng }, tarifa: mar, dividida: true });
assert.equal(div.precoFinal, Math.round(95 * 0.65));
assert.equal(div.podeDividir, true);

// Corrida curta na cidade: não divide, mínimo R$ 8
const curta = calcularPreco({ origem: jandaia, destino: { lat: -23.601, lng: -51.646 }, tarifa: null, dividida: true });
assert.equal(curta.preco, 8);
assert.equal(curta.podeDividir, false);
assert.equal(curta.precoFinal, 8);

console.log('OK: todos os testes passaram');
