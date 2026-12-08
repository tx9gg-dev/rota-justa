// Busca com número da casa: node tests/unit-busca.mjs
import assert from 'node:assert/strict';
import { separarNumero, buscarLugares } from '../site/shared/geo.js';

assert.deepEqual(separarNumero('Rua Ramiro da Silva Rocha 66'), { rua: 'Rua Ramiro da Silva Rocha', num: '66', cidade: '' });
assert.deepEqual(separarNumero('Av. Brasil, 1500, Jandaia do Sul'), { rua: 'Av. Brasil', num: '1500', cidade: 'Jandaia do Sul' });
assert.deepEqual(separarNumero('rua das flores nº 12'), { rua: 'rua das flores', num: '12', cidade: '' });
assert.equal(separarNumero('Rua 15 de Novembro'), null, 'número que faz parte do nome');
assert.equal(separarNumero('Rua 15'), null);
assert.equal(separarNumero('farmácia'), null);
assert.deepEqual(separarNumero('Rua 15 de Novembro 200'), { rua: 'Rua 15 de Novembro', num: '200', cidade: '' });

const chamadas = [];
function falso({ exato }) {
  globalThis.fetch = async (u) => {
    u = String(u); chamadas.push(u);
    const rua = { lat: '-23.6010', lon: '-51.6450', class: 'highway', type: 'residential', display_name: 'x', address: { road: 'Rua Ramiro da Silva Rocha', city: 'Jandaia do Sul' } };
    const casa = { lat: '-23.6020', lon: '-51.6460', class: 'place', type: 'house', display_name: 'x', address: { road: 'Rua Ramiro da Silva Rocha', house_number: '66', city: 'Jandaia do Sul' } };
    if (u.includes('photon')) return { ok: true, json: async () => ({ features: [] }) };
    if (u.includes('street=')) return { ok: true, json: async () => (exato ? [casa] : []) };
    return { ok: true, json: async () => [rua] };
  };
}
{ // o mapa tem o número: vem primeiro, com o número
  falso({ exato: true });
  const r = await buscarLugares('Rua Ramiro da Silva Rocha 66');
  assert.ok(chamadas.some((u) => u.includes('street=66%20Rua%20Ramiro')), 'busca estruturada com o número');
  assert.equal(r[0].nome, 'Rua Ramiro da Silva Rocha, 66'); assert.ok(!r[0].aprox && !r[0].semNumero);
}
{ // o mapa NÃO tem o número: mostra a rua com o número, aproximado
  falso({ exato: false });
  const r = await buscarLugares('Rua Ramiro da Silva Rocha 66');
  assert.equal(r[0].nome, 'Rua Ramiro da Silva Rocha, 66'); assert.equal(r[0].aprox, true);
  assert.equal(r[0].lat, -23.601);
}
{ // sem número: nada muda
  falso({ exato: false }); chamadas.length = 0;
  const r = await buscarLugares('Rua Ramiro da Silva Rocha');
  assert.ok(!chamadas.some((u) => u.includes('street=')));
  assert.ok(!r.some((x) => x.aprox));
}
console.log('OK: busca com número da casa');
