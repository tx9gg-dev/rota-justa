\set ON_ERROR_STOP on
-- Teste do v7 (chuva) e v8 (base de endereços). Roda depois de schema, admin, v3..v8.
do $$ declare r jsonb; n int; x record; uid uuid; begin
  -- v7: chuva
  r := public.ajuste_regra('2026-12-09 15:00-03'::timestamptz, 0, 1, 3, false, 5);   assert (r->>'pct')::int = 30, 'chuva forte 30';
  r := public.ajuste_regra('2026-12-09 15:00-03'::timestamptz, 0, 1, 0.5, false, 5); assert (r->>'pct')::int = 25, 'chuva fraca 25';
  r := public.ajuste_regra('2026-12-09 15:00-03'::timestamptz, 0, 1, 0, true, 5);    assert (r->>'pct')::int = 27, 'chuva manual 27';

  -- v8: base de endereços (Rua das Flores na cidade A, números pares de 2 a 20 na linha reta)
  delete from public.enderecos_base;
  insert into public.enderecos_base(cidade, bairro, rua, rua_norm, numero, lat, lng)
    select 'Jandaia do Sul', 'Centro', 'Rua das Flores', 'rua das flores', g, -23.6000 - g * 0.0001, -51.6500 from generate_series(2, 20, 2) g;
  insert into public.enderecos_base(cidade, bairro, rua, rua_norm, numero, lat, lng) values
    ('Cambira', 'Centro', 'Rua das Flores', 'rua das flores', 10, -23.5847, -51.5736);

  -- sem login, nada
  perform set_config('request.jwt.claim.sub', '', true);
  select count(*) into n from public.buscar_endereco('flores', 10, -23.60, -51.65); assert n = 0, 'sem login não devolve';
end $$;

-- como passageiro logado
select set_config('request.jwt.claim.sub', gen_random_uuid()::text, false) \gset
\o /dev/null
\o
set role authenticated;
do $$ declare x record; n int; begin
  -- exato
  select * into x from public.buscar_endereco('das flores', 10, -23.60, -51.65) limit 1;
  assert x.nome = 'Rua das Flores, 10' and x.cidade = 'Jandaia do Sul' and not x.aprox, 'exato: ' || coalesce(x.nome, 'null');
  assert abs(x.lat - (-23.6010)) < 1e-9, 'lat exata';
  -- a mais perto vem primeiro; a outra cidade também aparece
  select count(*) into n from public.buscar_endereco('flores', 10, -23.60, -51.65); assert n = 2, 'duas cidades: ' || n;
  -- casa que não existe: 11 (ímpar, sem vizinhos ímpares) -> estima entre 10 e 12
  select * into x from public.buscar_endereco('rua das flores', 11, -23.60, -51.65) limit 1;
  assert x.aprox and x.nome = 'Rua das Flores, 11', 'aprox';
  assert x.lat < -23.6010 and x.lat > -23.6012, 'entre 10 e 12: ' || x.lat;
  -- 15: ímpar sem vizinho ímpar -> pares 14 e 16
  select * into x from public.buscar_endereco('flores', 15, -23.60, -51.65) limit 1;
  assert abs(x.lat - (-23.6015)) < 1e-6, 'meio entre 14 e 16: ' || x.lat;
  -- depois do último número: usa o vizinho mais próximo (20)
  select * into x from public.buscar_endereco('flores', 40, -23.60, -51.65) limit 1;
  assert x.aprox and abs(x.lat - (-23.6020)) < 1e-9, 'passou do fim';
  -- sem número: ponto da rua
  select * into x from public.buscar_endereco('flores', null, -23.60, -51.65) limit 1;
  assert x.aprox and x.nome = 'Rua das Flores', 'rua sem número';
  -- curinga e lixo
  select count(*) into n from public.buscar_endereco('%', 1, 0, 0); assert n = 0, 'curinga';
  select count(*) into n from public.buscar_endereco('x', 1, 0, 0); assert n = 0, 'curto';
  select count(*) into n from public.buscar_endereco('flores''; drop table x;--', 1, 0, 0); assert n = 0, 'injeção inofensiva';
end $$;
-- a tabela não pode ser lida direto
do $$ begin
  begin perform 1 from public.enderecos_base limit 1; assert false, 'tabela aberta!'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'V8 OK';
