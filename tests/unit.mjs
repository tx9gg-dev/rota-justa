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
assert.equal(centro.preco, 76);
assert.equal(centro.detalhe.km_extra, 0);

const perto = calcularPreco({ origem: jandaia, destino: { lat: -23.43, lng: -51.95 }, tarifa: mar });
assert.equal(perto.preco, 76); // dentro do raio de 8 km

const longe = calcularPreco({ origem: jandaia, destino: { lat: -23.50, lng: -51.95 }, tarifa: mar });
assert.ok(longe.preco > 76, 'rua longe do centro deve custar mais');
assert.ok(longe.detalhe.km_extra > 0);
console.log('Maringá centro', centro.preco, '| rua perto', perto.preco, '| rua longe', longe.preco, `(${longe.detalhe.km_extra} km extras)`);

// Carro dividido: -35%, só quando permitido
const div = calcularPreco({ origem: jandaia, destino: { lat: mar.lat, lng: mar.lng }, tarifa: mar, dividida: true });
assert.equal(div.precoFinal, Math.round(76 * 0.65));
assert.equal(div.podeDividir, true);

// Corrida curta na cidade: não divide, mínimo R$ 12
const curta = calcularPreco({ origem: jandaia, destino: { lat: -23.601, lng: -51.646 }, tarifa: null, dividida: true });
assert.equal(curta.preco, 12);
assert.equal(curta.podeDividir, false);
assert.equal(curta.precoFinal, 12);
// 1,3 km dentro da cidade: R$ 12; com ajuste de +15% (teto padrão): R$ 13,80, abaixo dos R$ 14,29 do concorrente
const rua = calcularPreco({ origem: { lat: -23.6030, lng: -51.6500 }, destino: { lat: -23.5990, lng: -51.6420 } });
assert.ok(rua.km < 2 && rua.preco === 12, 'corrida curta: ' + rua.preco);
assert.equal(calcularPreco({ origem: { lat: -23.6030, lng: -51.6500 }, destino: { lat: -23.5990, lng: -51.6420 }, ajustePct: 15 }).preco, 13.8);
assert.equal(calcularPreco({ origem: { lat: -23.6030, lng: -51.6500 }, destino: { lat: -23.5990, lng: -51.6420 }, ajustePct: -5 }).preco, 11.4);
// o ajuste vale também nas cidades vizinhas (Maringá centro, +10%: 76 -> 84)
assert.equal(calcularPreco({ origem: jandaia, destino: { lat: mar.lat, lng: mar.lng }, tarifa: mar, ajustePct: 10 }).preco, 84);
// 3,5 km de estrada: perto de R$ 15
const media = calcularPreco({ origem: { lat: -23.60, lng: -51.65 }, destino: { lat: -23.575, lng: -51.65 } });
// acima de 1,5 km cobra pouco a mais (R$ 2,50 por km), com centavos
const km2 = calcularPreco({ origem: { lat: -23.60, lng: -51.65 }, destino: { lat: -23.5846, lng: -51.65 } });  // ~2,2 km de estrada
assert.ok(km2.km > 1.5 && km2.preco > 12 && km2.preco < 15, 'logo depois da franquia: ' + km2.preco);
assert.equal(calcularPreco({ origem: { lat: -23.60, lng: -51.65 }, destino: { lat: -23.5846, lng: -51.65 }, local: { base: 12, franquia: 1.5, km: 2.5 } }).preco, Math.round((12 + (km2.km - 1.5) * 2.5) * 10) / 10);
console.log('3,6 km ->', media.preco, '| 2,2 km ->', km2.preco);

console.log('OK: todos os testes passaram');

// Endereços: o bairro "suburb" do OpenStreetMap não aparece mais (em cidade pequena ele cobria a cidade toda e saía "Vila Operária" em tudo)
{
  const { reverso, buscarLugares } = await import('../site/shared/geo.js');
  globalThis.fetch = async (u) => ({ ok: true, json: async () => (String(u).includes('/reverse')
    ? { address: { road: 'Rua Ramiro da Silva Rocha', house_number: '66', suburb: 'Vila Operária', city: 'Jandaia do Sul' } }
    : String(u).includes('photon') ? { features: [] }
    : [{ lat: '-23.6', lon: '-51.64', class: 'highway', type: 'residential', display_name: 'x', address: { road: 'Rua Centro', suburb: 'Vila Operária', city: 'Jandaia do Sul' } }]) });
  assert.equal(await reverso(-23.6, -51.64), 'Rua Ramiro da Silva Rocha, 66');
  const r = await buscarLugares('rua centro');
  assert.ok(!/Vila Operária/.test(JSON.stringify(r)), 'bairro suspeito não pode aparecer: ' + JSON.stringify(r));
  console.log('OK: endereços sem o bairro repetido');
}

// v10.4: preço mais barato entre cidades e chuva na corrida curta
{
  const { TARIFAS_PADRAO } = await import('../site/shared/pricing.js');
  const orig = { lat: -23.6030, lng: -51.6500 };
  const cam = TARIFAS_PADRAO.Cambira;
  const dest = { lat: cam.lat, lng: cam.lng };
  const r = calcularPreco({ origem: orig, destino: dest, tarifa: cam });
  assert.equal(r.preco, 30, 'Jandaia -> Cambira (centro) agora R$ 30');
  const rc = calcularPreco({ origem: orig, destino: dest, tarifa: cam, ajustePct: 30 });
  assert.ok(rc.preco <= 35, 'entre cidades o aumento passa no máximo 15%: ' + rc.preco);
  const curta = { lat: -23.6030, lng: -51.6500 }, curtaD = { lat: -23.6030, lng: -51.6370 };
  const chuva = calcularPreco({ origem: curta, destino: curtaD, ajustePct: 27 }).preco;
  assert.ok(chuva >= 15 && chuva <= 16, 'corrida curta na chuva: ' + chuva);
  console.log('OK: preços v10.4 (Cambira 30; curta na chuva ' + chuva + ')');
}

// v10.5: busca por número (base do IBGE) e script de importação
{
  const geo = await import('../site/shared/geo.js');
  const sep = geo.separarEndereco;
  assert.deepEqual(sep('Rua das Flores, 123'), { rua: 'das flores', numero: 123 });
  assert.deepEqual(sep('av. Brasil 1500'), { rua: 'brasil', numero: 1500 });
  assert.deepEqual(sep('Rua Ramiro da Silva Rocha nº 66'), { rua: 'ramiro da silva rocha', numero: 66 });
  assert.deepEqual(sep('Rua 7 de Setembro'), { rua: '7 de setembro', numero: null });
  assert.deepEqual(sep('Rua 7 de Setembro 150'), { rua: '7 de setembro', numero: 150 });
  assert.deepEqual(sep('rua são joão, 45, cambira'), { rua: 'sao joao', numero: 45 });
  assert.equal(sep('farmácia').numero, null);

  // com a base ligada: casa exata e casa estimada aparecem, a exata do OpenStreetMap vem antes
  let chamada = null;
  geo.setBaseEnderecos(async (a) => { chamada = a; return [{ nome: 'Rua das Flores, 123', bairro: 'Centro', cidade: 'Jandaia do Sul', lat: -23.601, lng: -51.646, aprox: true }]; });
  globalThis.fetch = async (u) => ({ ok: true, json: async () => (String(u).includes('photon') ? { features: [] } : []) });
  const r = await geo.buscarLugares('Rua das Flores, 123', { perto: [-23.6, -51.65] });
  assert.equal(chamada.rua, 'das flores'); assert.equal(chamada.numero, 123);
  assert.equal(r.length, 1); assert.equal(r[0].aprox, true); assert.equal(r[0].semNumero, true); assert.equal(r[0].sub, 'Centro · Jandaia do Sul');
  // base fora do ar: segue só com o mapa, sem erro
  geo.setBaseEnderecos(async () => { throw new Error('sem tabela'); });
  globalThis.fetch = async (u) => ({ ok: true, json: async () => (String(u).includes('photon') ? { features: [] } : [{ lat: '-23.6', lon: '-51.64', class: 'highway', type: 'residential', display_name: 'x', address: { road: 'Rua das Flores', city: 'Jandaia do Sul' } }]) });
  const r2 = await geo.buscarLugares('Rua das Flores, 123', { perto: [-23.6, -51.65] });
  assert.equal(r2.length, 1); assert.equal(r2[0].semNumero, true);
  geo.setBaseEnderecos(null);

  const imp = await import('../site/shared/cnefe.js');
  assert.equal(imp.bonito('RAMIRO DA SILVA ROCHA'), 'Ramiro da Silva Rocha');
  assert.equal(imp.bonito('XV DE NOVEMBRO'), 'XV de Novembro');
  const ix = imp.acharColunas(['NUM_ENDERECO', 'LATITUDE', 'LONGITUDE', 'DSC_LOCALIDADE', 'NOM_TIPO_SEGLOGR', 'NOM_TITULO_SEGLOGR', 'NOM_SEGLOGR']);
  const ctx = { lat0: -23.6, lng0: -51.6458, raio: 10, cidade: 'Jandaia do Sul' };
  assert.equal(imp.linhaParaEndereco(['66', '-23.6001', '-51.6458', 'CENTRO', 'RUA', '', 'DAS FLORES'], ix, ctx).rua, 'Rua das Flores');
  assert.equal(imp.linhaParaEndereco(['0', '-23.6001', '-51.6458', 'CENTRO', 'RUA', '', 'DAS FLORES'], ix, ctx), null, 'S/N não entra');
  assert.equal(imp.linhaParaEndereco(['66', '-24.6', '-51.6458', 'CENTRO', 'RUA', '', 'DAS FLORES'], ix, ctx), null, 'longe não entra');
  assert.equal(imp.linhaParaEndereco(['66', '-23,6001', '-51,6458', 'CENTRO', 'RUA', '', 'DAS FLORES'], ix, ctx).lat, -23.6001, 'vírgula decimal');
  console.log('OK: busca por número (base IBGE) e importação');
}

// v10.7: rua + número achados => só esse endereço na lista
{
  const geo = await import('../site/shared/geo.js');
  geo.setBaseEnderecos(async () => [{ nome: 'Rua Ramiro da Silva Rocha, 66', bairro: 'Centro', cidade: 'Jandaia do Sul', lat: -23.6001, lng: -51.6458, aprox: false }]);
  const osm = [
    { lat: '-23.601', lon: '-51.647', class: 'highway', type: 'residential', display_name: 'a', address: { road: 'Rua Capitão Francisco da Rocha', city: 'Jandaia do Sul' } },
    { lat: '-23.602', lon: '-51.648', class: 'highway', type: 'residential', display_name: 'b', address: { road: 'Rua Neuza Rocha', city: 'Jandaia do Sul' } },
    { lat: '-23.603', lon: '-51.649', class: 'amenity', type: 'school', name: 'Escola Elfrida', display_name: 'c', address: { road: 'Rua Silva', city: 'Jandaia do Sul' } },
  ];
  globalThis.fetch = async (u) => ({ ok: true, json: async () => (String(u).includes('photon') ? { features: [] } : osm) });
  const r = await geo.buscarLugares('Rua Ramiro da Silva Rocha, 66', { perto: [-23.6, -51.65] });
  assert.equal(r.length, 1, 'só o endereço pesquisado: ' + r.map((x) => x.nome).join(' | '));
  assert.equal(r[0].nome, 'Rua Ramiro da Silva Rocha, 66'); assert.equal(r[0].aprox, false);
  // sem número: a rua que a pessoa digitou vem primeiro, mesmo que outra rua esteja mais perto
  geo.setBaseEnderecos(null);
  const osm2 = [
    { lat: '-23.6001', lon: '-51.6501', class: 'highway', type: 'residential', display_name: 'a', address: { road: 'Rua Capitão Francisco da Rocha', city: 'Jandaia do Sul' } },
    { lat: '-23.62', lon: '-51.67', class: 'highway', type: 'residential', display_name: 'b', address: { road: 'Rua Ramiro da Silva Rocha', city: 'Jandaia do Sul' } },
  ];
  globalThis.fetch = async (u) => ({ ok: true, json: async () => (String(u).includes('photon') ? { features: [] } : osm2) });
  const r3 = await geo.buscarLugares('Ramiro da Silva Rocha', { perto: [-23.6, -51.65] });
  assert.equal(r3[0].nome, 'Rua Ramiro da Silva Rocha', 'a rua digitada vem primeiro: ' + r3.map((x) => x.nome).join(' | '));
  const r4 = await geo.buscarLugares('Rua Ramiro da Si', { perto: [-23.6, -51.65] });
  assert.equal(r4[0].nome, 'Rua Ramiro da Silva Rocha', 'digitando pela metade também');
  // sem número digitado: continua mostrando várias opções
  geo.setBaseEnderecos(async () => []);
  const r2 = await geo.buscarLugares('Rua Rocha', { perto: [-23.6, -51.65] });
  assert.ok(r2.length >= 2, 'sem número mostra as opções: ' + r2.length);
  geo.setBaseEnderecos(null);
  console.log('OK: rua + número mostra só o endereço pesquisado');
}
