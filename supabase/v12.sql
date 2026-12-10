-- v12: gorjeta opcional. Rode DEPOIS do v11.sql. Pode rodar mais de uma vez.
-- O app não cobra nem repassa dinheiro: o passageiro escolhe um valor ao avaliar e paga ao motorista junto com a corrida
-- (dinheiro ou Pix). O motorista recebe um aviso e vê o valor no histórico e nos ganhos.

alter table public.corridas add column if not exists gorjeta numeric(6,2) not null default 0;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'corridas_gorjeta_ok') then
    alter table public.corridas add constraint corridas_gorjeta_ok check (gorjeta >= 0 and gorjeta <= 50);
  end if;
end $$;

-- O passageiro define a gorjeta uma vez, até 2 horas depois de a corrida terminar (de R$ 1 a R$ 50).
create or replace function public.dar_gorjeta(p_id uuid, p_valor numeric) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_mot uuid;
begin
  if auth.uid() is null then raise exception 'Entre na conta primeiro.'; end if;
  if p_valor is null or p_valor < 1 or p_valor > 50 then raise exception 'Valor de gorjeta inválido.'; end if;
  update corridas set gorjeta = round(p_valor, 2)
   where id = p_id and passageiro_id = auth.uid() and status = 'finalizada' and gorjeta = 0
     and finalizada_em > now() - interval '2 hours'
  returning motorista_id into v_mot;
  if not found then return false; end if;
  if v_mot is not null then
    perform public.notificar(v_mot, 'Gorjeta', 'O passageiro deixou R$ ' || replace(to_char(round(p_valor, 2), 'FM999990.00'), '.', ',') || ' de gorjeta. Combine junto com a corrida.', '/motorista/', 'gorjeta-' || p_id::text);
  end if;
  return true;
end $$;
revoke all on function public.dar_gorjeta(uuid, numeric) from public, anon, authenticated;
grant execute on function public.dar_gorjeta(uuid, numeric) to authenticated;

-- Ganhos do motorista passam a mostrar as gorjetas (hoje e na semana).
create or replace function public.meus_ganhos() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_hoje date := (now() at time zone 'America/Sao_Paulo')::date; v_sem date; v_res jsonb;
begin
  if not exists (select 1 from motoristas where id = auth.uid()) then raise exception 'Somente motoristas'; end if;
  v_sem := v_hoje - ((extract(isodow from v_hoje)::int) - 1);   -- segunda-feira desta semana
  with f as (
    select (c.finalizada_em at time zone 'America/Sao_Paulo')::date as dia, c.preco, c.gorjeta
      from corridas c where c.motorista_id = auth.uid() and c.status = 'finalizada' and c.finalizada_em >= now() - interval '40 days'
  )
  select jsonb_build_object(
    'hoje', coalesce((select sum(preco) from f where dia = v_hoje), 0),
    'gorjetas_hoje', coalesce((select sum(gorjeta) from f where dia = v_hoje), 0),
    'gorjetas_semana', coalesce((select sum(gorjeta) from f where dia >= v_sem), 0),
    'corridas_hoje', (select count(*) from f where dia = v_hoje),
    'semana', coalesce((select sum(preco) from f where dia >= v_sem), 0),
    'corridas_semana', (select count(*) from f where dia >= v_sem),
    'mes', coalesce((select sum(preco) from f where dia >= date_trunc('month', v_hoje)::date), 0),
    'meta', coalesce((select meta_diaria from motoristas_meta where id = auth.uid()), 0),
    'dias', (select jsonb_agg(jsonb_build_object('dia', d::date, 'valor', coalesce((select sum(preco) from f where f.dia = d::date), 0)) order by d)
               from generate_series(v_hoje - 6, v_hoje, interval '1 day') d)
  ) into v_res;
  return v_res;
end $$;
revoke all on function public.meus_ganhos() from public, anon, authenticated;
grant execute on function public.meus_ganhos() to authenticated;
