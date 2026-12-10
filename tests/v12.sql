\set ON_ERROR_STOP on
-- Teste do v12: gorjeta opcional e ganhos com gorjeta. Roda depois do v11.
do $$ declare mot uuid; pas uuid; cid uuid; g jsonb; begin
  select id into mot from public.profiles where nome = 'Motorista Primeiro';
  select id into pas from public.profiles where nome = 'Passageiro Um';
  assert mot is not null and pas is not null, 'rode depois do seguranca.sql';
  delete from public.corridas;
  insert into public.corridas (passageiro_id, motorista_id, status, origem_lat, origem_lng, destino_lat, destino_lng, preco, pagamento, finalizada_em)
    values (pas, mot, 'finalizada', -23.6, -51.6, -23.61, -51.61, 20, 'pix', now()) returning id into cid;

  -- sem login
  perform set_config('request.jwt.claim.sub', '', true);
  begin perform public.dar_gorjeta(cid, 5); assert false, 'sem login'; exception when others then assert sqlerrm like '%Entre na conta%', sqlerrm; end;
  -- motorista não dá gorjeta a si mesmo
  perform set_config('request.jwt.claim.sub', mot::text, true);
  assert public.dar_gorjeta(cid, 5) = false, 'motorista não pode';
  -- passageiro: valores inválidos
  perform set_config('request.jwt.claim.sub', pas::text, true);
  begin perform public.dar_gorjeta(cid, 0); assert false, 'zero'; exception when others then assert sqlerrm like '%inválido%', sqlerrm; end;
  begin perform public.dar_gorjeta(cid, 51); assert false, 'muito alto'; exception when others then assert sqlerrm like '%inválido%', sqlerrm; end;
  begin perform public.dar_gorjeta(cid, null); assert false, 'nulo'; exception when others then assert sqlerrm like '%inválido%', sqlerrm; end;
  -- passageiro dá R$ 5, uma vez só
  assert public.dar_gorjeta(cid, 5) = true, 'deu a gorjeta';
  assert (select gorjeta from public.corridas where id = cid) = 5, 'gravou';
  assert public.dar_gorjeta(cid, 10) = false, 'não muda depois';
  assert (select gorjeta from public.corridas where id = cid) = 5, 'continua 5';
  -- outro passageiro não mexe
  perform set_config('request.jwt.claim.sub', (select id::text from public.profiles where nome = 'Admin Da Silva'), true);
  assert public.dar_gorjeta(cid, 3) = false, 'outro passageiro';
  -- corrida velha (3 h) e corrida não finalizada não aceitam
  perform set_config('request.jwt.claim.sub', pas::text, true);
  insert into public.corridas (passageiro_id, motorista_id, status, origem_lat, origem_lng, destino_lat, destino_lng, preco, pagamento, finalizada_em)
    values (pas, mot, 'finalizada', -23.6, -51.6, -23.61, -51.61, 20, 'pix', now() - interval '3 hours') returning id into cid;
  assert public.dar_gorjeta(cid, 5) = false, 'passou de 2 h';
  update public.corridas set status = 'em_andamento', finalizada_em = null where id = cid;
  assert public.dar_gorjeta(cid, 5) = false, 'corrida não terminou';

  -- ganhos do motorista incluem a gorjeta
  perform set_config('request.jwt.claim.sub', mot::text, true);
  g := public.meus_ganhos();
  assert (g->>'gorjetas_hoje')::numeric = 5, 'gorjetas hoje: ' || g::text;
  assert (g->>'gorjetas_semana')::numeric = 5, 'gorjetas semana';
  assert (g->>'hoje')::numeric = 20, 'ganho hoje continua sem a gorjeta';
  -- o banco recusa gorjeta fora da faixa mesmo por SQL direto
  begin update public.corridas set gorjeta = 999 where id = cid; assert false, 'faixa'; exception when check_violation then null; end;
end $$;
select 'V12 OK';
