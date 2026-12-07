\set ON_ERROR_STOP on
select set_config('t.p1', (select id::text from public.profiles where nome='Passageiro Um'), false);
select set_config('t.p2', (select id::text from public.profiles where nome='Passageiro Dois'), false);
select set_config('t.m1', (select id::text from public.profiles where nome='Motorista Primeiro'), false);
insert into public.motoristas(id,veiculo_modelo,veiculo_cor,placa) values (current_setting('t.m1')::uuid,'Gol','Prata','ABC1D23') on conflict do nothing;
update public.motoristas set status='aprovado', online=true, lat=-23.60001, lng=-51.64001, loc_atualizada_em=now() where id=current_setting('t.m1')::uuid;
create or replace function pg_temp.login(p_id text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p_id, false); perform set_config('request.jwt.claims', json_build_object('sub', p_id)::text, false); end $$;
grant execute on function pg_temp.login(text) to public;
set role authenticated;
select pg_temp.login(current_setting('t.p1'));
do $$ declare r record; n int; begin
  select count(*) into n from public.motoristas_proximos(-23.60, -51.64, 12);
  assert n = 1, 'esperava 1 motorista perto, veio '||n;
  select * into r from public.motoristas_proximos(-23.60, -51.64, 12);
  assert r.lat = -23.600 and r.lng = -51.640, 'coordenada deveria vir arredondada';
  select count(*) into n from public.motoristas_proximos(-24.5, -52.5, 12);
  assert n = 0, 'motorista longe apareceu';
end $$;
reset role;
update public.motoristas set loc_atualizada_em = now() - interval '5 minutes' where id=current_setting('t.m1')::uuid;
set role authenticated; select pg_temp.login(current_setting('t.p1'));
do $$ begin assert (select count(*) from public.motoristas_proximos(-23.60,-51.64,12))=0, 'posicao velha apareceu'; end $$;
reset role;
update public.motoristas set loc_atualizada_em = now(), online=false where id=current_setting('t.m1')::uuid;
set role authenticated; select pg_temp.login(current_setting('t.p1'));
do $$ begin assert (select count(*) from public.motoristas_proximos(-23.60,-51.64,12))=0, 'offline apareceu'; end $$;
-- anon não executa
reset role; set role anon;
do $$ begin begin perform * from public.motoristas_proximos(0,0,5); assert false,'anon executou'; exception when insufficient_privilege then null; end; end $$;
-- favoritos
reset role; set role authenticated; select pg_temp.login(current_setting('t.p1'));
insert into public.locais_favoritos(rotulo,nome,lat,lng) values ('Casa','Rua A, 1',-23.6,-51.64);
do $$ begin begin insert into public.locais_favoritos(rotulo,nome,lat,lng) values ('Casa','dup',-23.6,-51.64); assert false,'duplicado'; exception when unique_violation then null; end; end $$;
do $$ declare i int; begin for i in 2..10 loop insert into public.locais_favoritos(rotulo,nome,lat,lng) values ('L'||i,'x',-23.6,-51.64); end loop;
  begin insert into public.locais_favoritos(rotulo,nome,lat,lng) values ('L11','x',-23.6,-51.64); assert false,'passou do limite'; exception when insufficient_privilege or check_violation then null; end; end $$;
select pg_temp.login(current_setting('t.p2'));
do $$ begin assert (select count(*) from public.locais_favoritos)=0, 'viu favoritos de outro'; end $$;
select 'V5 OK';
