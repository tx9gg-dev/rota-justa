-- ===================== Rota Justa v5 =====================
-- Motoristas online no mapa do passageiro, locais favoritos. Seguro para rodar de novo.
-- Rode DEPOIS de v3.sql e v4.sql.

-- ---------- Motoristas online por perto (anônimo) ----------
-- Devolve só posições aproximadas (cerca de 100 m) e sem identificar ninguém: sem nome, sem id, sem placa.
-- Só entra quem está aprovado, online, com sinal dos últimos 2 minutos e livre (sem corrida em andamento).
create or replace function public.motoristas_proximos(p_lat double precision, p_lng double precision, p_raio_km double precision default 12)
returns table (lat double precision, lng double precision)
language plpgsql stable security definer set search_path = public as $$
declare v_raio double precision := least(greatest(coalesce(p_raio_km, 12), 1), 25);
begin
  if auth.uid() is null then raise exception 'Entre na sua conta'; end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Local inválido';
  end if;
  return query
    select round(m.lat::numeric, 3)::double precision, round(m.lng::numeric, 3)::double precision
    from public.motoristas m
    where m.status = 'aprovado' and m.online
      and m.lat is not null and m.lng is not null
      and m.loc_atualizada_em > now() - interval '2 minutes'
      and public.haversine_km(p_lat, p_lng, m.lat, m.lng) <= v_raio
      and not exists (select 1 from public.corridas c where c.motorista_id = m.id and c.status in ('aceita', 'chegou', 'em_andamento'))
    order by public.haversine_km(p_lat, p_lng, m.lat, m.lng)
    limit 40;
end $$;
revoke all on function public.motoristas_proximos(double precision, double precision, double precision) from public, anon, authenticated;
grant execute on function public.motoristas_proximos(double precision, double precision, double precision) to authenticated;

-- ---------- Locais favoritos (Casa, Trabalho, outros) ----------
create table if not exists public.locais_favoritos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  rotulo text not null check (char_length(trim(rotulo)) between 1 and 24),
  nome text not null check (char_length(trim(nome)) between 1 and 160),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  criado_em timestamptz not null default now(),
  unique (user_id, rotulo)
);
alter table public.locais_favoritos enable row level security;
drop policy if exists fav_ler on public.locais_favoritos;
create policy fav_ler on public.locais_favoritos for select to authenticated using (user_id = auth.uid());
drop policy if exists fav_criar on public.locais_favoritos;
create policy fav_criar on public.locais_favoritos for insert to authenticated
  with check (user_id = auth.uid() and (select count(*) from public.locais_favoritos f where f.user_id = auth.uid()) < 10);
drop policy if exists fav_mudar on public.locais_favoritos;
create policy fav_mudar on public.locais_favoritos for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists fav_apagar on public.locais_favoritos;
create policy fav_apagar on public.locais_favoritos for delete to authenticated using (user_id = auth.uid());
revoke all on public.locais_favoritos from anon, authenticated;
grant select, insert, update, delete on public.locais_favoritos to authenticated;
