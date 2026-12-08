-- Testes do v6 (motoristas por perto) no Postgres de verdade. Roda DEPOIS de seguranca.sql, no mesmo banco.
-- (Escrito sem poder executar no ambiente de desenvolvimento: rode tests/seguranca.sh e confira.)
\set ON_ERROR_STOP on
create or replace function pg_temp.login(p_id text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_id, false);
  perform set_config('request.jwt.claims', json_build_object('sub', p_id, 'aal', 'aal1')::text, false);
end $$;
grant execute on function pg_temp.login(text) to public;
select set_config('t.p1', (select id::text from public.profiles where nome='Passageiro Um'), false);
select set_config('t.m1', (select id::text from public.profiles where nome='Motorista Primeiro'), false);

set role anon;
do $$ begin
  begin perform * from public.motoristas_proximos(-23.6, -51.64, 5); raise exception 'DEVERIA FALHAR'; exception when insufficient_privilege then null; end;
end $$;
reset role;

update public.motoristas set status = 'aprovado', online = true, lat = -23.60123456, lng = -51.64567891, loc_atualizada_em = now(), rumo = 90 where id = current_setting('t.m1')::uuid;
set role authenticated; select pg_temp.login(current_setting('t.p1'));
do $$ declare r record; begin
  select * into r from public.motoristas_proximos(-23.6000, -51.6458, 5);
  assert r.id is not null, 'motorista online perto nao apareceu';
  assert r.id <> current_setting('t.m1'), 'vazou o id do motorista';
  assert r.lat = -23.6012 and r.lng = -51.6457, 'posicao deveria vir arredondada: ' || r.lat || ',' || r.lng;
  assert r.rumo = 90, 'rumo';
  assert (select count(*) from public.motoristas_proximos(-23.3045, -51.1696, 5)) = 0, 'motorista de longe apareceu';
end $$;
select pg_temp.login(current_setting('t.m1'));
do $$ begin assert (select count(*) from public.motoristas_proximos(-23.6000, -51.6458, 5)) = 0, 'motorista nao deveria ver outros motoristas'; end $$;
reset role;
update public.motoristas set loc_atualizada_em = now() - interval '5 minutes' where id = current_setting('t.m1')::uuid;
set role authenticated; select pg_temp.login(current_setting('t.p1'));
do $$ begin assert (select count(*) from public.motoristas_proximos(-23.6000, -51.6458, 5)) = 0, 'posicao velha apareceu'; end $$;
reset role;
select 'SEGURANCA V6 OK' as resultado;
