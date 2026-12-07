-- ===================== Rota Justa v3: preço automático =====================
-- O servidor ajusta o preço sozinho por noite, festa (fim de semana à noite), chuva e demanda,
-- SEMPRE dentro de um teto (e de um desconto máximo) que você define em Admin > Ajustes.
-- O passageiro vê o preço final e o motivo antes de chamar, e paga só o que viu.
-- Rode depois do schema.sql e do admin.sql. Pode rodar de novo.

alter table public.config_app add column if not exists chuva_ativa boolean not null default false;
alter table public.config_app add column if not exists auto_preco boolean not null default true;
alter table public.config_app add column if not exists teto_pct int not null default 15 check (teto_pct between 0 and 40);
-- Corrida dentro da cidade: R$ 12,00 até 1,5 km; depois R$ 2,50 por km (você muda em Admin > Ajustes).
alter table public.config_app add column if not exists local_base numeric(6,2) not null default 12 check (local_base between 5 and 60);
alter table public.config_app add column if not exists local_franquia_km numeric(4,2) not null default 1.5 check (local_franquia_km between 0 and 10);
alter table public.config_app add column if not exists local_km numeric(5,2) not null default 2.5 check (local_km between 0.5 and 20);
update public.config_app set teto_pct = 15 where id = 1 and teto_pct = 20;   -- 15% mantém a corrida curta abaixo do concorrente
alter table public.config_app add column if not exists desconto_pct int not null default 8 check (desconto_pct between 0 and 20);

-- Chuva medida (preenchida por supabase/clima.sql, opcional). Só as funções do banco leem.
create table if not exists public.clima_atual (
  id int primary key default 1 check (id = 1),
  mm numeric not null default 0,
  atualizado_em timestamptz not null default now()
);
alter table public.clima_atual enable row level security;
revoke all on public.clima_atual from anon, authenticated;
create index if not exists corridas_criado_em_idx on public.corridas (criado_em);

-- Regra pura (sem ler o banco), fácil de conferir e de testar.
-- Devolve a soma dos ajustes em % e os motivos, ainda sem teto.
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
  if p_mm >= 2.5 then v_pct := v_pct + 10; v_chuva := true; v_m := v_m || jsonb_build_object('txt', 'Chuva forte', 'pct', 10);
  elsif p_mm >= 0.1 then v_pct := v_pct + 5; v_chuva := true; v_m := v_m || jsonb_build_object('txt', 'Chuva', 'pct', 5);
  elsif p_chuva_manual then v_pct := v_pct + 8; v_chuva := true; v_m := v_m || jsonb_build_object('txt', 'Chuva', 'pct', 8);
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

-- Ajuste de AGORA, já limitado pelo teto e pelo desconto máximo. Público: o passageiro vê antes de chamar.
create or replace function public.ajuste_agora() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  c config_app%rowtype; v_ped int; v_on int; v_mm numeric := 0; v_r jsonb; v_pct int; v_lim int; v_cl clima_atual%rowtype;
begin
  select * into c from config_app where id = 1;
  if not found or not c.auto_preco then return jsonb_build_object('pct', 0, 'motivos', '[]'::jsonb, 'teto', 0); end if;
  select count(distinct passageiro_id) into v_ped from corridas where criado_em > now() - interval '10 minutes';  -- pessoas diferentes, para spam não inflar
  select count(*) into v_on from motoristas where online and status = 'aprovado';
  select * into v_cl from clima_atual where id = 1;
  if found and v_cl.atualizado_em > now() - interval '40 minutes' then v_mm := v_cl.mm; end if;   -- clima velho é ignorado
  v_r := public.ajuste_regra(now(), v_ped, v_on, v_mm, c.chuva_ativa, c.desconto_pct);
  v_pct := (v_r->>'pct')::int;
  v_lim := greatest(-c.desconto_pct, least(c.teto_pct, v_pct));
  return jsonb_build_object('pct', v_lim, 'motivos', v_r->'motivos', 'teto', c.teto_pct, 'limitado', v_lim <> v_pct);
end $$;
revoke all on function public.ajuste_agora() from public;
grant execute on function public.ajuste_agora() to anon, authenticated;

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
