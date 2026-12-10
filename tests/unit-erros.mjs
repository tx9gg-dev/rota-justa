// Mensagens de erro amigáveis. node tests/unit-erros.mjs
import assert from 'node:assert/strict';
const { msgAmigavel: m } = await import('../site/shared/ui.js');
const w = console.warn; console.warn = () => {};
assert.match(m(new TypeError('Failed to fetch')), /Sem conexão/);
assert.match(m({ message: 'JWT expired' }), /sessão acabou/);
assert.match(m({ message: 'permission denied for table corridas', code: '42501' }), /não está disponível/);
assert.match(m({ message: 'new row violates row-level security policy for table "corridas"' }), /não está disponível/);
assert.match(m({ message: 'duplicate key value violates unique constraint "motoristas_placa_key"', code: '23505' }), /já está cadastrado/);
assert.match(m({ message: 'function public.foo(uuid) does not exist' }), /se atualizando/);
assert.match(m({ message: 'Could not find the function public.x in the schema cache', code: 'PGRST202' }), /se atualizando/);
assert.match(m({ message: 'canceling statement due to statement timeout', code: '57014' }), /Demorou/);
// frases que o banco escreve para a pessoa passam
assert.equal(m({ message: 'Você já tem uma corrida em andamento' }), 'Você já tem uma corrida em andamento');
assert.equal(m({ message: 'Muitas tentativas erradas. Confirme o código com o passageiro ou cancele a corrida.' }), 'Muitas tentativas erradas. Confirme o código com o passageiro ou cancele a corrida.');
// lixo técnico nunca aparece
assert.equal(m({ message: 'TypeError: x is not a function at foo (app.js:1:2)' }), 'Algo deu errado. Tente de novo.');
assert.equal(m(null), 'Algo deu errado. Tente de novo.');
assert.equal(m(undefined, 'Falhou.'), 'Falhou.');
console.warn = w;
console.log('OK: mensagens de erro amigáveis');
