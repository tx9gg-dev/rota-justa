\set ON_ERROR_STOP on
-- Teste do v6: avisos, chat, link de viagem, denúncia/bloqueio, ganhos, calor, números. Precisa do tests/seguranca.sql antes.
create schema if not exists net;
create table if not exists public.net_log(id serial, url text, body jsonb);
create or replace function net.http_post(url text, headers jsonb default null, body jsonb default null) returns bigint language plpgsql as $f$ begin insert into public.net_log(url, body) values (url, body); return 1; end $f$;
alter table auth.users add column if not exists banned_until timestamptz;

select set_config('t.p1', (select id::text from public.profiles where nome='Passageiro Um'), false);
select set_config('t.p2', (select id::text from public.profiles where nome='Passageiro Dois'), false);
select set_config('t.m1', (select id::text from public.profiles where nome='Motorista Primeiro'), false);
select set_config('t.ad', (select id::text from public.profiles where nome='Admin Da Silva'), false);
delete from public.push_subs; delete from public.denuncias; delete from public.bloqueios; delete from public.contas_bloqueadas; delete from public.corrida_msgs; delete from public.viagem_links; delete from public.corridas; delete from public.net_log;
insert into public.motoristas(id,veiculo_modelo,veiculo_cor,placa) values (current_setting('t.m1')::uuid,'Gol','Prata','ABC1D23') on conflict do nothing;
update public.motoristas set status='aprovado', online=true, lat=-23.60, lng=-51.64, loc_atualizada_em=now() where id=current_setting('t.m1')::uuid;
update public.config_push set url='https://x.supabase.co/functions/v1/enviar-push', segredo='s3', ativo=true where id=1;
insert into public.push_subs(user_id,endpoint,p256dh,auth) values (current_setting('t.p1')::uuid,'https://push.example/aaaaaaaaaaaaaaaa','p256dhp256dh','authauth'),(current_setting('t.m1')::uuid,'https://push.example/bbbbbbbbbbbbbbbb','p256dhp256dh','authauth');

-- 1) avisos: nova corrida chama o motorista perto; aceitar avisa o passageiro
insert into public.corridas(id,passageiro_id,status,origem_nome,origem_lat,origem_lng,destino_nome,destino_lat,destino_lng,preco,pagamento)
 values ('11111111-1111-1111-1111-111111111111', current_setting('t.p1')::uuid,'buscando','Rua A',-23.601,-51.641,'Rua B',-23.59,-51.63,13.8,'pix');
do $$ begin assert (select count(*) from public.net_log where body->>'user_id'=current_setting('t.m1') and body->>'titulo' like '%Nova corrida%')=1,'sem aviso de nova corrida'; end $$;
update public.corridas set status='aceita', motorista_id=current_setting('t.m1')::uuid where id='11111111-1111-1111-1111-111111111111';
do $$ begin assert (select count(*) from public.net_log where body->>'user_id'=current_setting('t.p1') and body->>'titulo' like '%a caminho%')=1,'sem aviso de motorista a caminho';
 assert (select body->>'corpo' from public.net_log where body->>'titulo' like '%a caminho%') like '%ABC1D23%','placa não veio no aviso'; end $$;

create or replace function pg_temp.login(p_id text) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p_id, false); perform set_config('request.jwt.claims', json_build_object('sub', p_id, 'aal', 'aal2')::text, false); end $$;
grant execute on function pg_temp.login(text) to public;

-- 2) chat
set role authenticated; select pg_temp.login(current_setting('t.m1'));
insert into public.corrida_msgs(corrida_id,texto) values ('11111111-1111-1111-1111-111111111111','Estou chegando');
select pg_temp.login(current_setting('t.p1'));
do $$ begin assert (select count(*) from public.corrida_msgs)=1,'passageiro não vê a mensagem'; end $$;
insert into public.corrida_msgs(corrida_id,texto) values ('11111111-1111-1111-1111-111111111111','Ok, estou na porta');
select pg_temp.login(current_setting('t.p2'));
do $$ begin assert (select count(*) from public.corrida_msgs)=0,'estranho viu o chat';
 begin insert into public.corrida_msgs(corrida_id,texto) values ('11111111-1111-1111-1111-111111111111','invasor'); assert false,'estranho escreveu'; exception when insufficient_privilege or others then if sqlerrm='estranho escreveu' then raise; end if; end; end $$;
select pg_temp.login(current_setting('t.p1'));
do $$ declare i int; begin
  begin for i in 1..8 loop insert into public.corrida_msgs(corrida_id,texto) values ('11111111-1111-1111-1111-111111111111','spam '||i); end loop; assert false,'sem limite de mensagens'; exception when others then if sqlerrm='sem limite de mensagens' then raise; end if; end; end $$;
reset role;
do $$ begin assert (select count(*) from public.net_log where body->>'user_id'=current_setting('t.m1') and body->>'titulo' like '%💬%')>=1,'sem aviso de mensagem'; end $$;

-- 3) para quem + link de viagem
set role authenticated; select pg_temp.login(current_setting('t.p1'));
select public.definir_para_quem('11111111-1111-1111-1111-111111111111','Dona Maria');
do $$ declare t text; j jsonb; begin
  t := public.criar_link_viagem('11111111-1111-1111-1111-111111111111');
  assert t ~ '^[0-9a-f]{64}$','token fora do formato';
  assert t = public.criar_link_viagem('11111111-1111-1111-1111-111111111111'),'deveria reaproveitar o link';
  perform set_config('t.tok', t, false);
  assert (select para_nome from public.corridas)='Dona Maria','para_nome não salvou';
end $$;
select pg_temp.login(current_setting('t.p2'));
do $$ begin begin perform public.criar_link_viagem('11111111-1111-1111-1111-111111111111'); assert false,'estranho criou link'; exception when others then if sqlerrm='estranho criou link' then raise; end if; end; end $$;
reset role; set role anon;
do $$ declare j jsonb; begin
  j := public.viagem_publica(current_setting('t.tok'));
  assert j->>'status'='aceita','link público não abriu';
  assert j->'motorista'->>'placa'='ABC1D23','placa não aparece';
  assert j::text !~* 'cpf|telefone|preco|email','vazou dado sensível: '||j::text;
  assert public.viagem_publica('zzzz') is null,'token inválido deveria dar null';
  assert public.viagem_publica(repeat('a',64)) is null,'token inexistente deveria dar null';
  begin perform * from public.viagem_links; assert false,'anon leu a tabela de links'; exception when insufficient_privilege then null; end;
end $$;
reset role; set role authenticated; select pg_temp.login(current_setting('t.p1'));
select public.parar_compartilhar('11111111-1111-1111-1111-111111111111');
reset role; set role anon;
do $$ begin assert public.viagem_publica(current_setting('t.tok')) is null,'link continuou valendo depois de parar'; end $$;
reset role;

-- 4) ganhos, meta, calor
update public.corridas set status='finalizada', finalizada_em=now(), iniciada_em=now()-interval '10 min' where id='11111111-1111-1111-1111-111111111111';
set role authenticated; select pg_temp.login(current_setting('t.m1'));
select public.definir_meta_diaria(100);
do $$ declare g jsonb; begin
  g := public.meus_ganhos();
  assert (g->>'hoje')::numeric=13.8,'ganho de hoje errado: '||g::text;
  assert (g->>'meta')::numeric=100,'meta não salvou';
  assert jsonb_array_length(g->'dias')=7,'deveria ter 7 dias';
  assert (select count(*) from public.demanda_agora(-23.6,-51.64))>=1,'mapa de calor vazio';
end $$;
select pg_temp.login(current_setting('t.p1'));
do $$ begin begin perform public.meus_ganhos(); assert false,'passageiro viu ganhos'; exception when others then if sqlerrm='passageiro viu ganhos' then raise; end if; end;
  begin perform * from public.demanda_agora(0,0); assert false,'passageiro viu calor'; exception when others then if sqlerrm='passageiro viu calor' then raise; end if; end; end $$;

-- 5) denúncia e bloqueio
do $$ begin
  perform public.denunciar(current_setting('t.m1')::uuid,'11111111-1111-1111-1111-111111111111','comportamento','Foi grosseiro',true);
  assert (select count(*) from public.bloqueios)=1,'bloqueio junto da denúncia não salvou';
end $$;
select pg_temp.login(current_setting('t.p2'));
do $$ begin begin perform public.denunciar(current_setting('t.m1')::uuid,null,'outro','x'); assert false,'denunciou sem ter viajado'; exception when others then if sqlerrm='denunciou sem ter viajado' then raise; end if; end;
  assert (select count(*) from public.denuncias)=0,'viu denúncia de outro'; end $$;
reset role;
insert into public.corridas(id,passageiro_id,status,origem_lat,origem_lng,destino_lat,destino_lng,preco,pagamento)
 values ('22222222-2222-2222-2222-222222222222', current_setting('t.p1')::uuid,'buscando',-23.6,-51.64,-23.59,-51.63,10,'pix');
do $$ begin begin update public.corridas set status='aceita', motorista_id=current_setting('t.m1')::uuid where id='22222222-2222-2222-2222-222222222222'; assert false,'motorista bloqueado aceitou'; exception when others then if sqlerrm='motorista bloqueado aceitou' then raise; end if; end; end $$;

-- 6) admin
set role authenticated; select pg_temp.login(current_setting('t.p1'));
do $$ begin begin perform * from public.admin_denuncias(); assert false,'não-admin listou denúncias'; exception when others then if sqlerrm='não-admin listou denúncias' then raise; end if; end; end $$;
select pg_temp.login(current_setting('t.ad'));
do $$ declare d record; n jsonb; begin
  select * into d from public.admin_denuncias('aberta'); assert d.id is not null and d.contra_nome='Motorista Primeiro','admin não viu a denúncia';
  perform public.admin_resolver_denuncia(d.id,'analisada','Conta suspensa',true);
  assert exists (select 1 from public.contas_bloqueadas where id=current_setting('t.m1')::uuid),'conta não bloqueou';
  perform public.admin_bloquear_conta(current_setting('t.p2')::uuid,true,'teste');
  begin perform public.admin_bloquear_conta(current_setting('t.ad')::uuid,true,'eu'); assert false,'admin bloqueou a si mesmo'; exception when others then if sqlerrm='admin bloqueou a si mesmo' then raise; end if; end;
  n := public.admin_numeros(14);
  assert jsonb_array_length(n->'por_dia')=14 and jsonb_array_length(n->'por_hora')=24,'números do painel incompletos';
  assert (n->'totais'->>'corridas')::int>=2,'total de corridas errado';
end $$;
reset role;
do $$ begin assert (select banned_until from auth.users where id=current_setting('t.m1')::uuid)='infinity','sem banimento no login';
 assert (select status from public.motoristas where id=current_setting('t.m1')::uuid)='suspenso','motorista não suspenso'; end $$;
do $$ begin begin insert into public.corridas(passageiro_id,status,origem_lat,origem_lng,destino_lat,destino_lng,preco,pagamento) values (current_setting('t.p2')::uuid,'buscando',-23.6,-51.64,-23.59,-51.63,10,'pix'); assert false,'conta bloqueada chamou corrida'; exception when others then if sqlerrm='conta bloqueada chamou corrida' then raise; end if; end; end $$;
set role authenticated; select pg_temp.login(current_setting('t.ad'));
select public.admin_bloquear_conta(current_setting('t.p2')::uuid,false);
reset role;
do $$ begin assert (select banned_until from auth.users where id=current_setting('t.p2')::uuid) is null,'desbloqueio falhou'; end $$;
select 'V6 OK';
