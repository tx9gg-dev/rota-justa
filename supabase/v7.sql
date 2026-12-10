-- v10.4: preços mais baratos entre cidades e chuva mais "justa" na corrida curta.
-- Rode DEPOIS do v6.sql. Pode rodar mais de uma vez.
--
-- 1) Tarifas entre cidades ~20% menores. Só troca quem ainda está com o valor ANTIGO de exemplo;
--    se você já editou a tarifa no painel (aba Tarifas), a sua fica como está.
update public.tarifas_cidades t set base = n.base, km_extra = n.km
from (values ('Cambira',38,30,2.2,2.0),('Marumbi',40,32,2.2,2.0),('Mandaguari',45,36,2.2,2.0),
             ('Apucarana',48,38,2.2,2.0),('Bom Sucesso',55,44,2.2,2.0),('Maringá',95,76,2.2,2.0),
             ('Londrina',150,120,2.5,2.2)) as n(cidade, velho, base, kmv, km)
where t.cidade = n.cidade and t.base = n.velho and t.km_extra = n.kmv;

-- 2) Chuva: +25% (fraca), +30% (forte), +27% (marcada à mão no painel). Corrida curta de R$ 12 vai a ~R$ 15-16.
--    O teto sobe de 15% para 30% (só se ainda estiver no padrão antigo). Entre cidades o aumento fica em no máximo 15%.
update public.config_app set teto_pct = 30 where id = 1 and teto_pct = 15;

create or replace function public.ajuste_regra(
  p_quando timestamptz, p_pedidos int, p_online int, p_mm numeric, p_chuva_manual boolean, p_desconto_pct int
) returns jsonb language plpgsql immutable set search_path = public as $$
declare
  v_local timestamp := p_quando at time zone 'America/Sao_Paulo';
  h int := extract(hour from v_local);
  dow int := extract(dow from v_local);      -- 0 domingo ... 6 sábado
  v_noite_dow int;
  v_ratio numeric := p_pedidos::numeric / greatest(1, p_online);
  v_pct int := 0; v_m jsonb := '[]'::jsonb; v_chuva boolean := false;
begin
  if h >= 22 or h < 5 then
    v_pct := v_pct + 4; v_m := v_m || jsonb_build_object('txt', 'Noite', 'pct', 4);
    v_noite_dow := case when h < 5 then (dow + 6) % 7 else dow end;   -- madrugada conta como a noite anterior
    if v_noite_dow in (5, 6) then
      v_pct := v_pct + 4; v_m := v_m || jsonb_build_object('txt', 'Noite de fim de semana', 'pct', 4);
    end if;
  end if;
  if p_mm >= 2.5 then v_pct := v_pct + 30; v_chuva := true; v_m := v_m || jsonb_build_object('txt', 'Chuva forte', 'pct', 30);
  elsif p_mm >= 0.1 then v_pct := v_pct + 25; v_chuva := true; v_m := v_m || jsonb_build_object('txt', 'Chuva', 'pct', 25);
  elsif p_chuva_manual then v_pct := v_pct + 27; v_chuva := true; v_m := v_m || jsonb_build_object('txt', 'Chuva', 'pct', 27);
  end if;
  if v_ratio >= 5 then v_pct := v_pct + 12; v_m := v_m || jsonb_build_object('txt', 'Muitos pedidos agora', 'pct', 12);
  elsif v_ratio >= 3 then v_pct := v_pct + 8; v_m := v_m || jsonb_build_object('txt', 'Muitos pedidos agora', 'pct', 8);
  elsif v_ratio >= 2 then v_pct := v_pct + 4; v_m := v_m || jsonb_build_object('txt', 'Muitos pedidos agora', 'pct', 4);
  elsif v_ratio < 0.5 and p_online >= 3 and h between 9 and 16 and not v_chuva and p_desconto_pct > 0 then
    v_pct := v_pct - least(5, p_desconto_pct); v_m := v_m || jsonb_build_object('txt', 'Horário tranquilo', 'pct', -least(5, p_desconto_pct));
  end if;
  return jsonb_build_object('pct', v_pct, 'motivos', v_m);
end $$;
revoke all on function public.ajuste_regra(timestamptz, int, int, numeric, boolean, int) from public, anon, authenticated;

drop function if exists public.criar_corrida(text, double precision, double precision, text, double precision, double precision, text, text, boolean);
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
