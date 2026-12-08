-- Rota Justa v6: rumo do motorista e "motoristas por perto" (carrinhos no mapa antes de chamar).
-- Rode DEPOIS do v5.sql (ordem: schema, admin, v3, v4, v5, v6). Pode rodar de novo.
-- Se rodar o v4.sql outra vez, rode o v6.sql de novo (o v4 fecha as permissoes de tudo).
alter table public.motoristas add column if not exists rumo smallint check (rumo is null or rumo between 0 and 359);
alter table public.motoristas add column if not exists vel_kmh smallint check (vel_kmh is null or vel_kmh between 0 and 300);

-- So devolve posicao aproximada (4 casas decimais, uns 11 m), rumo e um codigo que muda a cada hora (NAO e o id do motorista).
-- Quem esta numa corrida nao aparece. Posicao com mais de 90 segundos e ignorada. Maximo 12 carros, raio ate 8 km.
-- So passageiro e admin podem chamar.
create or replace function public.motoristas_proximos(p_lat double precision, p_lng double precision, p_raio_km numeric default 5)
returns table (id text, lat double precision, lng double precision, rumo smallint)
language sql stable security definer set search_path = public, pg_temp as $$
  select left(md5(m.id::text || to_char(date_trunc('hour', now()), 'YYYYMMDDHH24')), 10) as id,
         round(m.lat::numeric, 4)::double precision as lat,
         round(m.lng::numeric, 4)::double precision as lng,
         m.rumo as rumo
    from public.motoristas m
   where auth.uid() is not null
     and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('passageiro', 'admin'))
     and p_lat between -35 and 6 and p_lng between -75 and -30
     and m.online and m.status = 'aprovado' and m.lat is not null and m.lng is not null
     and m.loc_atualizada_em > now() - interval '90 seconds'
     and public.haversine_km(p_lat, p_lng, m.lat, m.lng) <= least(greatest(coalesce(p_raio_km, 5), 0.5), 8)
     and not exists (select 1 from public.corridas c where c.motorista_id = m.id and c.status in ('aceita', 'chegou', 'em_andamento'))
   order by public.haversine_km(p_lat, p_lng, m.lat, m.lng)
   limit 12
$$;
revoke all on function public.motoristas_proximos(double precision, double precision, numeric) from public, anon, authenticated;
grant execute on function public.motoristas_proximos(double precision, double precision, numeric) to authenticated;
