-- v11.1: segurança e lançamento. Rode DEPOIS do v10.sql. Pode rodar mais de uma vez.
--  1. Código de início da corrida: no máximo 5 erros por motorista (antes dava para testar os 10.000 números).
--  2. Depois de aprovado, o motorista não troca mais placa/modelo/cor/ano sozinho (só o administrador).
--  3. Painel admin: botão "Zerar dados de teste" (apaga corridas, mensagens e notas, mantém as contas).

-- ---------- 1. limite de tentativas do código ----------
alter table public.corrida_codigos add column if not exists tentativas int not null default 0;

create or replace function public.iniciar_corrida(p_id uuid, p_codigo text) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_t int; v_cod text;
begin
  select k.tentativas, k.codigo into v_t, v_cod
    from corridas c join corrida_codigos k on k.corrida_id = c.id
   where c.id = p_id and c.motorista_id = auth.uid() and c.status = 'chegou'
   for update of k;
  if not found then return false; end if;
  if v_t >= 5 then
    raise exception 'Muitas tentativas erradas. Confirme o código com o passageiro ou cancele a corrida.';
  end if;
  if v_cod <> trim(coalesce(p_codigo, '')) then
    update corrida_codigos set tentativas = tentativas + 1 where corrida_id = p_id;
    return false;
  end if;
  update corridas set status = 'em_andamento', iniciada_em = now() where id = p_id;
  return true;
end $$;
revoke all on function public.iniciar_corrida(uuid, text) from public, anon;
grant execute on function public.iniciar_corrida(uuid, text) to authenticated;

-- quando outro motorista aceita a corrida, a contagem de erros começa do zero
create or replace function public.aceitar_corrida(p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from motoristas where id = auth.uid() and status = 'aprovado' and online) then
    raise exception 'Motorista não habilitado ou offline';
  end if;
  perform public.limpar_corridas_velhas(auth.uid());
  if exists (select 1 from corridas where motorista_id = auth.uid() and status in ('aceita', 'chegou', 'em_andamento')) then
    raise exception 'Você já tem uma corrida ativa';
  end if;
  update corridas set motorista_id = auth.uid(), status = 'aceita', aceita_em = now()
   where id = p_id and status = 'buscando' and motorista_id is null and passageiro_id <> auth.uid();
  if found then
    update corrida_codigos set tentativas = 0 where corrida_id = p_id;
    return true;
  end if;
  return false;
end $$;
revoke all on function public.aceitar_corrida(uuid) from public, anon;
grant execute on function public.aceitar_corrida(uuid) to authenticated;

-- ---------- 2. veículo travado depois da aprovação ----------
create or replace function public.protege_motorista() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or current_setting('app.bypass', true) = '1' or public.is_admin() then return new; end if;
  if old.status = 'aprovado' then
    new.placa := old.placa; new.veiculo_modelo := old.veiculo_modelo;
    new.veiculo_cor := old.veiculo_cor; new.veiculo_ano := old.veiculo_ano;
  end if;
  new.status := old.status;
  new.aprovado_em := old.aprovado_em;
  new.aprovado_por := old.aprovado_por;
  new.nota_media := old.nota_media;
  new.total_corridas := old.total_corridas;
  if new.status <> 'aprovado' then new.online := false; end if;
  return new;
end $$;
revoke all on function public.protege_motorista() from public, anon, authenticated;

-- ---------- 3. zerar dados de teste (só administrador) ----------
-- Apaga TODAS as corridas, mensagens do chat, códigos, links de viagem compartilhada e zera o placar dos motoristas
-- (total de corridas e nota). Mantém contas, documentos, tarifas e configurações. Quem foi feito fica na auditoria.
-- p_denuncias = true apaga também as denúncias.
create or replace function public.admin_zerar_dados_teste(p_confirma text, p_denuncias boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare n_c int; n_m int; n_d int := 0;
begin
  if not public.is_admin() then raise exception 'Somente administrador'; end if;
  if upper(btrim(coalesce(p_confirma, ''))) <> 'ZERAR' then raise exception 'Digite ZERAR para confirmar.'; end if;
  perform set_config('app.bypass', '1', true);
  select count(*) into n_c from corridas;
  select count(*) into n_m from corrida_msgs;
  if p_denuncias then
    select count(*) into n_d from denuncias;
    delete from denuncias;
  end if;
  delete from corrida_msgs;
  delete from viagem_links;
  delete from corrida_codigos;
  delete from corridas;
  update motoristas set total_corridas = 0, nota_media = 5, online = false, lat = null, lng = null, loc_atualizada_em = null
   where total_corridas <> 0 or nota_media <> 5 or online or lat is not null;
  insert into auditoria (quem, acao, alvo, detalhe)
    values (auth.uid(), 'zerou os dados de teste', 'corridas', jsonb_build_object('corridas', n_c, 'mensagens', n_m, 'denuncias', n_d));
  return jsonb_build_object('corridas', n_c, 'mensagens', n_m, 'denuncias', n_d);
end $$;
revoke all on function public.admin_zerar_dados_teste(text, boolean) from public, anon, authenticated;
grant execute on function public.admin_zerar_dados_teste(text, boolean) to authenticated;

-- ---------- 4. avisos no celular só para os serviços oficiais ----------
-- Antes qualquer endereço https era aceito: alguém logado poderia fazer o servidor de avisos "bater" em um site qualquer.
create or replace function public.salvar_push(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Entre na sua conta'; end if;
  if p_endpoint is null or length(p_endpoint) > 1000
     or p_endpoint !~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)/' then
    raise exception 'Inscrição inválida';
  end if;
  if length(coalesce(p_p256dh, '')) not between 20 and 200 or length(coalesce(p_auth, '')) not between 8 and 100 then
    raise exception 'Inscrição inválida';
  end if;
  delete from push_subs where id in (
    select id from push_subs where user_id = auth.uid() and endpoint <> p_endpoint order by criado_em desc offset 4);
  insert into push_subs (user_id, endpoint, p256dh, auth) values (auth.uid(), p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = auth.uid(), p256dh = excluded.p256dh, auth = excluded.auth;
end $$;
revoke all on function public.salvar_push(text, text, text) from public, anon, authenticated;
grant execute on function public.salvar_push(text, text, text) to authenticated;

-- ---------- 5. corridas esquecidas não travam ninguém ----------
-- Pedido sem resposta há mais de 30 min some da fila dos motoristas e é cancelado no próximo pedido.
-- Corrida aceita e abandonada (3 h) é cancelada; corrida "em andamento" esquecida (10 h) é encerrada.
-- Sem isso, um celular que morreu no meio da corrida deixava passageiro e motorista presos para sempre.
create or replace function public.limpar_corridas_velhas(p_uid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update corridas set status = 'cancelada', cancelada_em = now()
   where status = 'buscando' and passageiro_id = p_uid and criado_em < now() - interval '30 minutes';
  update corridas set status = 'cancelada', cancelada_em = now()
   where status in ('aceita', 'chegou') and (passageiro_id = p_uid or motorista_id = p_uid)
     and coalesce(aceita_em, criado_em) < now() - interval '3 hours';
  update corridas set status = 'finalizada', finalizada_em = now()
   where status = 'em_andamento' and (passageiro_id = p_uid or motorista_id = p_uid)
     and coalesce(iniciada_em, criado_em) < now() - interval '10 hours';
end $$;
revoke all on function public.limpar_corridas_velhas(uuid) from public, anon, authenticated;

drop policy if exists corridas_select on public.corridas;
create policy corridas_select on public.corridas for select to authenticated
  using (passageiro_id = auth.uid() or motorista_id = auth.uid() or public.is_admin()
         or (status = 'buscando' and criado_em > now() - interval '30 minutes' and public.motorista_aprovado()));

create or replace function public.criar_corrida(
  p_origem_nome text, p_origem_lat double precision, p_origem_lng double precision,
  p_destino_nome text, p_destino_lat double precision, p_destino_lng double precision,
  p_cidade_destino text, p_pagamento text, p_dividida boolean, p_preco_visto numeric default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_role app_role; v_km numeric; v_preco numeric; v_det jsonb; t tarifas_cidades%rowtype;
  v_kmc numeric; v_extra numeric; v_id uuid; v_tem_tarifa boolean;
  v_aj jsonb; v_pct numeric; v_base numeric; v_cfg config_app%rowtype; v_loc numeric;
begin
  select role into v_role from profiles where id = auth.uid();
  if v_role is null or v_role not in ('passageiro', 'admin') then raise exception 'Somente passageiros podem chamar corridas'; end if;
  perform public.limpar_corridas_velhas(auth.uid());
  if exists (select 1 from corridas where passageiro_id = auth.uid() and status in ('buscando', 'aceita', 'chegou', 'em_andamento')) then
    raise exception 'Você já tem uma corrida em andamento';
  end if;
  if (select count(*) from corridas where passageiro_id = auth.uid() and criado_em > now() - interval '1 hour') >= 12 then
    raise exception 'Muitos pedidos seguidos. Aguarde um pouco e tente de novo.';
  end if;
  if p_pagamento not in ('pix', 'debito', 'credito', 'dinheiro') then raise exception 'Forma de pagamento inválida'; end if;
  if p_origem_lat not between -35 and 6 or p_destino_lat not between -35 and 6
     or p_origem_lng not between -75 and -30 or p_destino_lng not between -75 and -30 then
    raise exception 'Local fora do Brasil';
  end if;

  v_km := public.haversine_km(p_origem_lat, p_origem_lng, p_destino_lat, p_destino_lng) * 1.3;
  select * into t from tarifas_cidades where cidade = p_cidade_destino and ativa;
  v_tem_tarifa := found;
  if v_tem_tarifa then
    v_kmc := public.haversine_km(t.lat, t.lng, p_destino_lat, p_destino_lng) * 1.3;
    v_extra := greatest(0, v_kmc - t.raio_km);
    v_preco := round(t.base + v_extra * t.km_extra);
    v_det := jsonb_build_object('tipo', 'cidade', 'cidade', t.cidade, 'base', t.base, 'raio_km', t.raio_km,
      'km_do_centro', round(v_kmc, 1), 'km_extra', round(v_extra, 1), 'valor_km_extra', t.km_extra,
      'valor_extra', round(v_extra * t.km_extra, 2));
  else
    -- fora das cidades com tarifa: valor mínimo até a franquia e depois um valor por km, em centavos de 10 em 10
    select * into v_cfg from config_app where id = 1;
    v_loc := greatest(0, v_km - coalesce(v_cfg.local_franquia_km, 1.5));
    v_preco := round((coalesce(v_cfg.local_base, 12) + v_loc * coalesce(v_cfg.local_km, 2.5)) * 10) / 10;
    v_det := jsonb_build_object('tipo', case when v_km <= 20 then 'local' else 'outro' end, 'km', round(v_km, 1),
      'base', coalesce(v_cfg.local_base, 12), 'franquia_km', coalesce(v_cfg.local_franquia_km, 1.5),
      'extra_km', round(v_loc, 1), 'valor_km', coalesce(v_cfg.local_km, 2.5));
  end if;

  -- Preço automático: noite, festa, chuva e demanda, sempre dentro do teto e do desconto máximo (config_app).
  v_aj := public.ajuste_agora();
  v_pct := coalesce((v_aj->>'pct')::numeric, 0);
  if v_tem_tarifa then v_pct := least(v_pct, 15); end if;   -- viagem entre cidades: o aumento automático nunca passa de 15%
  v_base := v_preco;
  if v_pct <> 0 then
    if v_tem_tarifa then v_preco := greatest(v_base * 0.85, round(v_base * (1 + v_pct / 100)));
    else v_preco := greatest(10, round(v_base * (1 + v_pct / 100) * 10) / 10); end if;
    v_det := v_det || jsonb_build_object('preco_base', v_base, 'ajuste_pct', v_pct, 'ajuste_motivos', v_aj->'motivos');
  end if;

  if p_dividida and (v_tem_tarifa or v_km > 15) then
    v_preco := case when v_tem_tarifa then round(v_preco * 0.65) else round(v_preco * 0.65 * 10) / 10 end;
    v_det := v_det || jsonb_build_object('dividida', true);
  else
    p_dividida := false;
  end if;

  -- Preço travado: o passageiro só paga o que viu. Se o preço subiu desde então, ele precisa conferir de novo.
  if p_preco_visto is not null then
    if v_preco > p_preco_visto + 0.5 then raise exception 'PRECO_MUDOU:%', v_preco; end if;
    v_preco := least(v_preco, p_preco_visto);
  end if;

  insert into corridas (passageiro_id, origem_nome, origem_lat, origem_lng, destino_nome, destino_lat, destino_lng,
                        cidade_destino, distancia_km, preco, preco_detalhe, pagamento, dividida)
  values (auth.uid(), left(p_origem_nome, 200), p_origem_lat, p_origem_lng, left(p_destino_nome, 200), p_destino_lat, p_destino_lng,
          t.cidade, round(v_km, 1), v_preco, v_det, p_pagamento, p_dividida)
  returning id into v_id;
  insert into corrida_codigos (corrida_id, codigo) values (v_id, lpad(floor(random() * 10000)::int::text, 4, '0'));
  return v_id;
end $$;
revoke all on function public.criar_corrida(text, double precision, double precision, text, double precision, double precision, text, text, boolean, numeric) from public, anon;
grant execute on function public.criar_corrida(text, double precision, double precision, text, double precision, double precision, text, text, boolean, numeric) to authenticated;
