\set ON_ERROR_STOP on
-- Teste do v11: limite de tentativas do código, veículo travado, zerar dados de teste. Roda depois do seguranca.sql.
do $$ declare mot uuid; pas uuid; adm uuid; cid uuid; r jsonb; e text; begin
  select id into mot from public.profiles where nome = 'Motorista Primeiro';
  select id into pas from public.profiles where nome = 'Passageiro Um';
  select id into adm from public.profiles where nome = 'Admin Da Silva';
  assert mot is not null and pas is not null and adm is not null, 'rode depois do seguranca.sql';
  update public.config_seguranca set exigir_mfa_admin = false where id = 1;
  perform set_config('app.bypass', '1', true);
  insert into public.motoristas (id, status, veiculo_modelo, veiculo_cor, placa, online, lat, lng)
    values (mot, 'aprovado', 'Onix', 'Prata', 'TST1A23', true, -23.6, -51.6)
    on conflict (id) do update set status = 'aprovado', veiculo_modelo = 'Onix', veiculo_cor = 'Prata', placa = 'TST1A23', online = true;
  delete from public.corridas; delete from public.bloqueios; delete from public.contas_bloqueadas;

  -- corrida na fila, motorista aceita, chega
  insert into public.corridas (passageiro_id, origem_lat, origem_lng, destino_lat, destino_lng, preco, pagamento)
    values (pas, -23.6, -51.6, -23.61, -51.61, 20, 'pix') returning id into cid;
  insert into public.corrida_codigos (corrida_id, codigo) values (cid, '4821');
  perform set_config('request.jwt.claim.sub', mot::text, true);
  assert public.aceitar_corrida(cid) = true, 'aceitou';
  assert public.motorista_chegou(cid) = true, 'chegou';

  -- 5 erros seguidos; o 6º já é barrado, até com o código certo
  for i in 1..5 loop assert public.iniciar_corrida(cid, '000' || i) = false, 'errado ' || i; end loop;
  begin perform public.iniciar_corrida(cid, '4821'); assert false, 'sem limite'; exception when others then assert sqlerrm like '%Muitas tentativas%', sqlerrm; end;
  assert (select status from public.corridas where id = cid) = 'chegou', 'não iniciou';

  -- motorista desiste, a corrida volta; outro aceita (aqui o mesmo) e a contagem zera
  assert public.cancelar_corrida(cid) = true, 'desistiu';
  assert public.aceitar_corrida(cid) = true, 'aceitou de novo';
  assert (select tentativas from public.corrida_codigos where corrida_id = cid) = 0, 'zerou';
  assert public.motorista_chegou(cid) = true;
  assert public.iniciar_corrida(cid, '4821') = true, 'código certo inicia';
  assert public.finalizar_corrida(cid) = true;
  assert (select total_corridas from public.motoristas where id = mot) >= 1, 'contou';

  -- veículo travado depois de aprovado
  perform set_config('app.bypass', '', true);
  update public.motoristas set placa = 'HACK9Z9', veiculo_modelo = 'Outro', veiculo_cor = 'Preto', veiculo_ano = 1999 where id = mot;
  assert (select placa from public.motoristas where id = mot) = 'TST1A23', 'placa travada';
  assert (select veiculo_modelo from public.motoristas where id = mot) = 'Onix', 'modelo travado';
  assert (select online from public.motoristas where id = mot) = true, 'online continua livre';

  -- zerar: passageiro e motorista não podem; confirmação obrigatória
  perform set_config('request.jwt.claim.sub', pas::text, true);
  begin perform public.admin_zerar_dados_teste('ZERAR'); assert false, 'passageiro zerou'; exception when others then assert sqlerrm like '%administrador%', sqlerrm; end;
  perform set_config('request.jwt.claim.sub', mot::text, true);
  begin perform public.admin_zerar_dados_teste('ZERAR'); assert false, 'motorista zerou'; exception when others then assert sqlerrm like '%administrador%', sqlerrm; end;
  perform set_config('request.jwt.claim.sub', adm::text, true);
  begin perform public.admin_zerar_dados_teste('zerar!'); assert false, 'sem confirmação'; exception when others then assert sqlerrm like '%ZERAR%', sqlerrm; end;
  assert (select count(*) from public.corridas) = 1, 'nada apagado sem confirmação';

  -- admin zera (minúsculas valem); contas ficam, placar volta a zero
  perform set_config('app.bypass', '', true);
  insert into public.corrida_msgs (corrida_id, de, texto) values (cid, mot, 'oi') on conflict do nothing;
  r := public.admin_zerar_dados_teste(' zerar ');
  assert (r->>'corridas')::int = 1, 'contou 1 corrida: ' || r::text;
  assert (select count(*) from public.corridas) = 0 and (select count(*) from public.corrida_codigos) = 0, 'corridas e códigos apagados';
  assert (select count(*) from public.corrida_msgs) = 0, 'mensagens apagadas';
  assert (select total_corridas from public.motoristas where id = mot) = 0, 'placar zerado';
  assert (select nota_media from public.motoristas where id = mot) = 5, 'nota zerada';
  assert (select online from public.motoristas where id = mot) = false, 'offline';
  assert exists (select 1 from public.profiles where id = mot) and exists (select 1 from public.profiles where id = pas), 'contas mantidas';
  assert exists (select 1 from public.auditoria where acao = 'zerou os dados de teste' and quem = adm), 'auditoria';

  -- corridas esquecidas: pedido velho some da fila e é cancelado no próximo pedido
  perform set_config('app.bypass', '', true);
  perform set_config('request.jwt.claim.sub', pas::text, true);
  delete from public.corridas;
  cid := public.criar_corrida('A', -23.6030, -51.6500, 'B', -23.5990, -51.6420, null, 'pix', false, null);
  perform set_config('request.jwt.claim.sub', mot::text, true);
  execute 'set local role authenticated';
  assert exists (select 1 from public.corridas where id = cid), 'motorista vê pedido novo';
  execute 'reset role';
  update public.corridas set criado_em = now() - interval '31 minutes' where id = cid;
  execute 'set local role authenticated';
  assert not exists (select 1 from public.corridas where id = cid), 'pedido velho some da fila';
  perform set_config('request.jwt.claim.sub', pas::text, true);
  assert exists (select 1 from public.corridas where id = cid), 'o dono ainda vê';
  execute 'reset role';
  perform public.criar_corrida('A', -23.6030, -51.6500, 'B', -23.5990, -51.6420, null, 'pix', false, null);
  assert (select status from public.corridas where id = cid) = 'cancelada', 'pedido velho cancelado';
  -- em andamento esquecida há 11 h: o motorista consegue aceitar outra
  update public.corridas set status = 'em_andamento', motorista_id = mot, iniciada_em = now() - interval '11 hours' where status = 'buscando';
  perform set_config('request.jwt.claim.sub', mot::text, true);
  update public.motoristas set online = true where id = mot;
  perform public.aceitar_corrida(gen_random_uuid());
  assert not exists (select 1 from public.corridas where status = 'em_andamento'), 'corrida esquecida encerrada';

  -- avisos no celular: só endereços dos serviços oficiais
  perform set_config('request.jwt.claim.sub', pas::text, true);
  delete from public.push_subs;
  perform public.salvar_push('https://fcm.googleapis.com/fcm/send/abc', repeat('p', 87), repeat('a', 22));
  perform public.salvar_push('https://updates.push.services.mozilla.com/wpush/v2/xyz', repeat('p', 87), repeat('a', 22));
  perform public.salvar_push('https://web.push.apple.com/QAbc', repeat('p', 87), repeat('a', 22));
  assert (select count(*) from public.push_subs where user_id = pas) = 3, 'três aparelhos oficiais';
  foreach e in array array['https://meusite.com/x', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.com/x',
                           'https://fcm.googleapis.com@evil.com/x', 'https://evil.com/.push.apple.com/x', 'https://10.0.0.1/x', ''] loop
    begin perform public.salvar_push(e, repeat('p', 87), repeat('a', 22)); assert false, 'aceitou ' || e; exception when others then assert sqlerrm like '%Inscrição inválida%', e || ': ' || sqlerrm; end;
  end loop;
  begin perform public.salvar_push('https://fcm.googleapis.com/ok', 'x', 'y'); assert false, 'chaves curtas'; exception when others then assert sqlerrm like '%Inscrição inválida%', sqlerrm; end;
  delete from public.push_subs where user_id = pas;
end $$;
select 'V11 OK';
