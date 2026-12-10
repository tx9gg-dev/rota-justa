-- Testes de segurança de verdade no Postgres (com Supabase simulado). Falha = exceção.
\set ON_ERROR_STOP on
create or replace function pg_temp.espera_erro(p_sql text, p_trecho text default '') returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if p_trecho <> '' and sqlerrm not ilike '%'||p_trecho||'%' then raise exception 'erro diferente do esperado em [%]: %', p_sql, sqlerrm; end if;
    return;
  end;
  raise exception 'DEVERIA FALHAR: %', p_sql;
end $$;
grant execute on function pg_temp.espera_erro(text, text) to public;

-- 1. anônimo
set role anon;
select set_config('request.headers', '{"cf-connecting-ip":"1.1.1.1"}', false);
select pg_temp.espera_erro('select * from public.profiles', 'permission denied');
select pg_temp.espera_erro('select * from public.dados_privados', 'permission denied');
select pg_temp.espera_erro('select * from public.corridas', 'permission denied');
select pg_temp.espera_erro('select * from public.auditoria', 'permission denied');
select pg_temp.espera_erro('select * from public.limite_cadastro', 'permission denied');
select pg_temp.espera_erro('select * from public.config_seguranca', 'permission denied');
select pg_temp.espera_erro('select * from public.clima_atual', 'permission denied');
select pg_temp.espera_erro($$select public.email_por_cpf('52998224725')$$, 'does not exist');
select pg_temp.espera_erro($$select public.is_admin_x()$$, 'does not exist');
select pg_temp.espera_erro($$select public.aceitar_corrida(gen_random_uuid())$$, 'permission denied');
select pg_temp.espera_erro($$select public.admin_metricas_cidades()$$, 'permission denied');
select pg_temp.espera_erro($$select public.ajuste_regra(now(),0,0,0,false,5)$$, 'permission denied');
select count(*) from public.tarifas_cidades;
select (public.ajuste_agora())->>'pct' as ajuste_anon;
-- senhas fracas, CPF inválido
do $$ begin assert (public.cadastrar_conta('52998224725','1234567','Tiago Silva','43999998888','passageiro','x')) ilike '%8 caracteres%', 'esperava erro 8 caracteres'; end $$;
do $$ begin assert (public.cadastrar_conta('52998224725','12345678','Tiago Silva','43999998888','passageiro','x')) ilike '%fácil%', 'esperava erro fácil'; end $$;
do $$ begin assert (public.cadastrar_conta('52998224725','aaaaaaaaa','Tiago Silva','43999998888','passageiro','x')) ilike '%fácil%', 'esperava erro fácil'; end $$;
do $$ begin assert (public.cadastrar_conta('11111111111','Senha#Forte9','Tiago Silva','43999998888','passageiro','x')) ilike '%CPF%', 'esperava erro CPF'; end $$;
do $$ begin assert (public.cadastrar_conta('52998224725','x52998224725y','Tiago Silva','43999998888','passageiro','x')) ilike '%fácil%', 'esperava erro fácil'; end $$;
-- cadastros válidos
select public.cadastrar_conta('52998224725','Senha#Forte9','Passageiro Um','43999998888','passageiro','2026-12-05');
select public.cadastrar_conta('11144477735','Senha#Forte9','Passageiro Dois','43999998877','passageiro','2026-12-05');
select public.cadastrar_conta('39053344705','Senha#Forte9','Motorista Primeiro','43999998866','motorista','2026-12-05');
select public.cadastrar_conta('16899535009','Senha#Forte9','Admin Da Silva','43999998855','passageiro','2026-12-05');
do $$ begin assert (public.cadastrar_conta('52998224725','Senha#Forte9','Passageiro Um','43999998888','passageiro','x')) ilike '%já tem conta%', 'esperava erro já tem conta'; end $$;
-- papel "admin" no cadastro vira passageiro
select public.cadastrar_conta('12345678909','Senha#Forte9','Hacker Tentando','43999998844','admin','x');
-- limite por IP: 20 tentativas por hora (as erradas também contam)
select count(*) filter (where public.cadastrar_conta('0000000019' || i::text, 'Senha#Forte9', 'Robo Tentando', '43999998833', 'passageiro', 'x') ilike '%Muitos cadastros%') as bloqueadas from generate_series(1, 25) i;
do $$ begin null; end $$;
select set_config('request.headers', '{"cf-connecting-ip":"2.2.2.2"}', false);
reset role;

-- 2. papéis certos
do $$ begin
  assert (select role from public.profiles where nome = 'Hacker Tentando') = 'passageiro', 'cadastro nao pode virar admin';
  assert (select role from public.profiles where nome = 'Motorista Primeiro') = 'motorista';
  assert (select count(*) from public.limite_cadastro where ip='1.1.1.1') = 20, 'limite por IP';
end $$;
-- promoção a admin pelo SQL Editor (sem sessão) tem que funcionar
update public.profiles set role = 'admin' where nome = 'Admin Da Silva';
do $$ begin assert (select role from public.profiles where nome = 'Admin Da Silva') = 'admin', 'promocao pelo SQL Editor falhou'; end $$;

-- guarda ids
select set_config('t.p1', (select id::text from public.profiles where nome='Passageiro Um'), false);
select set_config('t.p2', (select id::text from public.profiles where nome='Passageiro Dois'), false);
select set_config('t.m1', (select id::text from public.profiles where nome='Motorista Primeiro'), false);
select set_config('t.ad', (select id::text from public.profiles where nome='Admin Da Silva'), false);

-- 3. passageiro 1 logado
create or replace function pg_temp.login(p_id text, p_aal text default 'aal1') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_id, false);
  perform set_config('request.jwt.claims', json_build_object('sub', p_id, 'aal', p_aal)::text, false);
end $$;
grant execute on function pg_temp.login(text, text) to public;
set role authenticated;
select pg_temp.login(current_setting('t.p1'));
update public.profiles set role = 'admin' where id = auth.uid();
do $$ begin assert (select role from public.profiles where id = auth.uid()) = 'passageiro', 'passageiro virou admin!'; end $$;
update public.dados_privados set cpf = '00000000000' where id = auth.uid();
do $$ begin assert (select cpf from public.dados_privados where id = auth.uid()) = '52998224725', 'passageiro trocou o CPF'; end $$;
do $$ begin assert (select count(*) from public.dados_privados) = 1, 'passageiro viu CPF de outros'; end $$;
do $$ begin assert (select count(*) from public.profiles) = 1, 'passageiro viu perfis sem corrida'; end $$;
select pg_temp.espera_erro($$delete from public.profiles$$, 'permission denied');
select pg_temp.espera_erro($$insert into public.corridas (passageiro_id, origem_nome, origem_lat, origem_lng, destino_nome, destino_lat, destino_lng, preco) values (auth.uid(),'a',0,0,'b',0,0,1)$$);
select pg_temp.espera_erro($$select public.admin_redefinir_senha(gen_random_uuid(), 'Senha#Forte9')$$, 'Somente administrador');
update public.tarifas_cidades set base = 1;   -- RLS: 0 linhas
do $$ begin assert (select min(base) from public.tarifas_cidades) > 1, 'passageiro mexeu na tarifa'; end $$;
select pg_temp.espera_erro($$select public.aceitar_corrida(gen_random_uuid())$$, 'não habilitado');

-- 3b. preço: com ajuste desligado, valores-base
reset role;
update public.config_app set auto_preco = false where id = 1;
set role authenticated;
select pg_temp.login(current_setting('t.p1'));
-- 1,3 km dentro de Jandaia (sem tarifa de cidade) = R$ 12
select set_config('t.c1', public.criar_corrida('A', -23.6030, -51.6500, 'B', -23.5990, -51.6420, null, 'pix', false, 12)::text, false);
do $$ begin assert (select preco from public.corridas where id = current_setting('t.c1')::uuid) = 12, 'preco local errado'; end $$;
select pg_temp.espera_erro($$select public.criar_corrida('A', -23.6030, -51.6500, 'B', -23.5990, -51.6420, null, 'pix', false, 12)$$, 'em andamento');
-- código só o passageiro enxerga
do $$ begin assert (select count(*) from public.corrida_codigos) = 1; end $$;
reset role; delete from public.corridas;
select set_config('t.esp', (round((12 + (public.haversine_km(-23.6000, -51.6458, -23.5775, -51.6458) * 1.3 - 1.5) * 2.5) * 10) / 10)::text, false);
set role authenticated; select pg_temp.login(current_setting('t.p1'));
-- ~3,3 km de estrada: R$ 12 + (km - 1,5) x R$ 2,50, em centavos de 10 em 10
select set_config('t.c3', public.criar_corrida('A', -23.6000, -51.6458, 'B', -23.5775, -51.6458, null, 'pix', false, null)::text, false);
do $$ declare esperado numeric; begin
  esperado := current_setting('t.esp')::numeric;
  assert (select preco from public.corridas where id = current_setting('t.c3')::uuid) = esperado, 'preco acima de 1,5 km: esperado ' || esperado;
  assert esperado > 12 and esperado < 20, 'faixa estranha ' || esperado;
end $$;
reset role; delete from public.corridas;
set role authenticated; select pg_temp.login(current_setting('t.p1'));
-- Maringá centro = 76; rua longe cobra mais
select set_config('t.c2', public.criar_corrida('A', -23.60, -51.6458, 'Centro de Maringá', -23.4205, -51.9331, 'Maringá', 'pix', false, null)::text, false);
do $$ begin assert (select preco from public.corridas where id = current_setting('t.c2')::uuid) = 76, 'Maringa centro'; end $$;
reset role; delete from public.corridas;

-- 3c. ajuste automático: regra pura
do $$
declare r jsonb;
begin
  -- sexta 23h (horário de Brasília = 02h UTC de sábado): noite 4 + fim de semana 4
  r := public.ajuste_regra('2026-12-12 02:00:00+00', 0, 5, 0, false, 8);
  assert (r->>'pct')::int = 8, 'sexta a noite: ' || r;
  -- terça 23h
  r := public.ajuste_regra('2026-12-09 02:00:00+00', 0, 5, 0, false, 8);
  assert (r->>'pct')::int = 4, 'terca a noite: ' || r;
  -- sábado 02h da manhã conta como noite de sábado
  r := public.ajuste_regra('2026-12-12 05:00:00+00', 0, 5, 0, false, 8);
  assert (r->>'pct')::int = 8, 'madrugada de sabado: ' || r;
  -- tarde de terça, tranquilo: desconto
  r := public.ajuste_regra('2026-12-08 17:00:00+00', 0, 5, 0, false, 8);
  assert (r->>'pct')::int = -5, 'horario tranquilo: ' || r;
  -- chuva forte + sexta a noite + demanda alta = soma (o teto corta depois)
  r := public.ajuste_regra('2026-12-12 02:00:00+00', 20, 4, 3.0, false, 8);
  assert (r->>'pct')::int = 4+4+10+12, 'soma: ' || r;
  -- chuva fraca de dia
  r := public.ajuste_regra('2026-12-08 17:00:00+00', 1, 4, 0.4, false, 8);
  assert (r->>'pct')::int = 5, 'chuva fraca: ' || r;
end $$;
-- teto: tudo junto não passa de teto_pct
update public.config_app set auto_preco = true, teto_pct = 20, desconto_pct = 8, chuva_ativa = true where id = 1;
do $$ declare r jsonb; begin
  r := public.ajuste_agora();
  assert (r->>'pct')::int <= 20 and (r->>'pct')::int >= -8, 'fora do limite: ' || r;
end $$;
update public.config_app set auto_preco = false where id = 1;
do $$ begin assert (public.ajuste_agora()->>'pct')::int = 0, 'auto_preco desligado deve dar 0'; end $$;
-- clima velho é ignorado
update public.config_app set auto_preco = true, chuva_ativa = false where id = 1;
insert into public.clima_atual (id, mm, atualizado_em) values (1, 5, now() - interval '3 hours') on conflict (id) do update set mm = 5, atualizado_em = now() - interval '3 hours';
do $$ declare r jsonb; begin r := public.ajuste_agora(); assert not (r::text like '%Chuva%'), 'clima velho foi usado: ' || r; end $$;
update public.clima_atual set atualizado_em = now();
do $$ declare r jsonb; begin r := public.ajuste_agora(); assert r::text like '%Chuva forte%', 'clima novo ignorado: ' || r; end $$;
delete from public.clima_atual;

-- 3d. preço travado: se subiu, recusa
update public.config_app set auto_preco = true, teto_pct = 20, chuva_ativa = true where id = 1;
set role authenticated; select pg_temp.login(current_setting('t.p1'));
select pg_temp.espera_erro($$select public.criar_corrida('A', -23.6030, -51.6500, 'B', -23.5990, -51.6420, null, 'pix', false, 9)$$, 'PRECO_MUDOU');
reset role;

-- 4. admin e 2º fator
set role authenticated; select pg_temp.login(current_setting('t.ad'), 'aal1');
do $$ begin assert public.is_admin(), 'admin sem MFA exigido deveria valer'; end $$;
reset role;
update public.config_seguranca set exigir_mfa_admin = true;
set role authenticated; select pg_temp.login(current_setting('t.ad'), 'aal1');
do $$ begin assert not public.is_admin(), 'admin aal1 nao pode agir com MFA exigido'; end $$;
select pg_temp.espera_erro($$select * from public.admin_metricas_cidades()$$, 'Somente administrador');
select pg_temp.login(current_setting('t.ad'), 'aal2');
do $$ begin assert public.is_admin(), 'admin aal2 deveria valer'; end $$;
select * from public.admin_metricas_cidades();
update public.tarifas_cidades set base = base + 1 where cidade = 'Maringá';
select public.admin_definir_status_motorista(gen_random_uuid(), 'aprovado');
reset role;
do $$ begin assert (select count(*) from public.auditoria where acao like 'alterou tarifas%') = 1, 'auditoria nao registrou'; end $$;
-- ninguém (nem admin) apaga ou altera a auditoria pelo app
set role authenticated; select pg_temp.login(current_setting('t.ad'), 'aal2');
select pg_temp.espera_erro($$delete from public.auditoria$$, 'permission denied');
select pg_temp.espera_erro($$update public.auditoria set acao = 'x'$$, 'permission denied');
select count(*) as linhas_auditoria_vistas_pelo_admin from public.auditoria;
reset role;
select 'SEGURANCA OK' as resultado;
