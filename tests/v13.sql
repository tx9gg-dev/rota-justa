\set ON_ERROR_STOP on
-- Teste do v13: tarifas novas e teste de aviso. Roda depois do v12.
do $$ declare pas uuid; r text; begin
  assert (select base from public.tarifas_cidades where cidade = 'Cambira') = 30, 'Cambira 30';
  assert (select base from public.tarifas_cidades where cidade = 'Marumbi') = 35, 'Marumbi 35';
  assert (select base from public.tarifas_cidades where cidade = 'Mandaguari') = 35, 'Mandaguari 35';
  assert (select base from public.tarifas_cidades where cidade = 'Apucarana') = 40, 'Apucarana 40';
  assert (select base from public.tarifas_cidades where cidade = 'Bom Sucesso') = 45, 'Bom Sucesso 45';
  assert (select base from public.tarifas_cidades where cidade = 'Maringá') = 80, 'Maringá 80';
  assert (select base from public.tarifas_cidades where cidade = 'Londrina') = 120, 'Londrina 120';

  select id into pas from public.profiles where nome = 'Passageiro Um';
  -- sem login
  perform set_config('request.jwt.claim.sub', '', true);
  begin perform public.testar_aviso(); assert false, 'sem login'; exception when others then assert sqlerrm like '%Entre na sua conta%', sqlerrm; end;
  -- logado, servidor de avisos desligado
  perform set_config('request.jwt.claim.sub', pas::text, true);
  update public.config_push set ativo = false where id = 1;
  assert public.testar_aviso() = 'servidor-nao-configurado', 'servidor desligado';
  -- logo em seguida: limite de 15 s
  assert public.testar_aviso() = 'muito-rapido', 'limite de tempo';
  -- ligado, mas sem aparelho inscrito
  delete from public.push_teste;
  update public.config_push set ativo = true, url = 'http://exemplo.invalid', segredo = 'x' where id = 1;
  delete from public.push_subs where user_id = pas;
  assert public.testar_aviso() = 'sem-aparelho', 'sem aparelho';
  -- com aparelho inscrito (e sem pg_net no teste): avisa que falta a extensão
  delete from public.push_teste;
  insert into public.push_subs (user_id, endpoint, p256dh, auth) values (pas, 'https://fcm.googleapis.com/fcm/send/teste', repeat('a', 87), repeat('b', 22));
  r := public.testar_aviso();
  assert r in ('sem-pg-net', 'enviado'), r;
  update public.config_push set ativo = false, url = null, segredo = null where id = 1;
  delete from public.push_subs where user_id = pas;
  -- ninguém lê a tabela de limite
  assert not has_table_privilege('authenticated', 'public.push_teste', 'select'), 'push_teste fechada';
  raise notice 'V13 OK';
end $$;
