-- v10.5: base própria de endereços COM NÚMERO (dados do IBGE, Censo 2022 / CNEFE) para achar a casa.
-- Rode DEPOIS do v7.sql. Pode rodar mais de uma vez. Depois importe o CSV (veja docs/ENDERECOS.md).
--
-- A tabela fica fechada: ninguém lê direto. O app só chama buscar_endereco(), que devolve poucos resultados.

create table if not exists public.enderecos_base (
  id       bigserial primary key,
  cidade   text not null,
  bairro   text,
  rua      text not null,                 -- como aparece para o passageiro ("Rua Ramiro da Silva Rocha")
  rua_norm text not null,                 -- minúsculo e sem acento ("rua ramiro da silva rocha")
  numero   integer not null check (numero > 0),
  lat      double precision not null check (lat between -35 and 6),
  lng      double precision not null check (lng between -75 and -30)
);
create index if not exists enderecos_base_rua_idx on public.enderecos_base (rua_norm text_pattern_ops);
create index if not exists enderecos_base_rua_num_idx on public.enderecos_base (rua_norm, numero);

alter table public.enderecos_base enable row level security;
revoke all on public.enderecos_base from anon, authenticated;
revoke all on sequence public.enderecos_base_id_seq from anon, authenticated;

-- p_rua: nome da rua já em minúsculo e sem acento (ex.: "ramiro da silva rocha"; "rua"/"av" no começo é opcional).
-- p_numero: número da casa ou null. p_lat/p_lng: onde o passageiro está (para priorizar a cidade dele).
-- aprox = true quando a casa exata não está na base: a posição foi estimada pelos vizinhos (ou é o meio da rua).
create or replace function public.buscar_endereco(
  p_rua text, p_numero integer, p_lat double precision, p_lng double precision
) returns table (nome text, bairro text, cidade text, lat double precision, lng double precision, aprox boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  v_pad text;
  v_via record;
  v_ex record; v_lo record; v_hi record;
  v_f double precision;
begin
  if auth.uid() is null then return; end if;
  p_rua := regexp_replace(lower(coalesce(p_rua, '')), '[^a-z0-9 ]', ' ', 'g');
  p_rua := btrim(regexp_replace(p_rua, '\s+', ' ', 'g'));
  if length(p_rua) < 3 or length(p_rua) > 80 then return; end if;
  v_pad := '%' || replace(p_rua, ' ', '%') || '%';
  if p_numero is not null and (p_numero < 1 or p_numero > 99999) then p_numero := null; end if;

  -- até 3 ruas que combinam, as mais perto do passageiro primeiro (rua + cidade = uma via)
  for v_via in
    select b.rua, b.rua_norm, b.cidade,
           min(public.haversine_km(p_lat, p_lng, b.lat, b.lng)) as dist,
           avg(b.lat) as clat, avg(b.lng) as clng, max(b.bairro) as bairro
    from public.enderecos_base b
    where b.rua_norm like v_pad
    group by b.rua, b.rua_norm, b.cidade
    order by min(public.haversine_km(p_lat, p_lng, b.lat, b.lng)), b.rua
    limit 3
  loop
    if p_numero is null then
      -- sem número: devolve o ponto da rua mais perto do centro dela (ponto aproximado)
      select b.lat, b.lng, b.bairro into v_ex from public.enderecos_base b
        where b.rua_norm = v_via.rua_norm and b.cidade = v_via.cidade
        order by (b.lat - v_via.clat) ^ 2 + (b.lng - v_via.clng) ^ 2 limit 1;
      nome := v_via.rua; bairro := v_ex.bairro; cidade := v_via.cidade; lat := v_ex.lat; lng := v_ex.lng; aprox := true;
      return next;
      continue;
    end if;

    -- número exato (média, se o IBGE tiver mais de um ponto com o mesmo número)
    select avg(b.lat) as lat, avg(b.lng) as lng, max(b.bairro) as bairro, count(*) as n into v_ex
      from public.enderecos_base b where b.rua_norm = v_via.rua_norm and b.cidade = v_via.cidade and b.numero = p_numero;
    if v_ex.n > 0 then
      nome := v_via.rua || ', ' || p_numero; bairro := v_ex.bairro; cidade := v_via.cidade;
      lat := v_ex.lat; lng := v_ex.lng; aprox := false;
      return next;
      continue;
    end if;

    -- sem a casa exata: estima entre o vizinho de número menor e o de número maior (do mesmo lado da rua, se possível)
    select b.numero, b.lat, b.lng, b.bairro into v_lo from public.enderecos_base b
      where b.rua_norm = v_via.rua_norm and b.cidade = v_via.cidade and b.numero < p_numero
      order by (b.numero % 2 <> p_numero % 2), p_numero - b.numero limit 1;
    select b.numero, b.lat, b.lng, b.bairro into v_hi from public.enderecos_base b
      where b.rua_norm = v_via.rua_norm and b.cidade = v_via.cidade and b.numero > p_numero
      order by (b.numero % 2 <> p_numero % 2), b.numero - p_numero limit 1;
    nome := v_via.rua || ', ' || p_numero; cidade := v_via.cidade; aprox := true;
    if v_lo.numero is not null and v_hi.numero is not null then
      v_f := (p_numero - v_lo.numero)::double precision / (v_hi.numero - v_lo.numero);
      lat := v_lo.lat + (v_hi.lat - v_lo.lat) * v_f;
      lng := v_lo.lng + (v_hi.lng - v_lo.lng) * v_f;
      bairro := coalesce(v_lo.bairro, v_hi.bairro);
    elsif v_lo.numero is not null or v_hi.numero is not null then
      -- só tem vizinho de um lado: usa o mais próximo (o passageiro ajusta o ponto no mapa)
      lat := coalesce(v_lo.lat, v_hi.lat); lng := coalesce(v_lo.lng, v_hi.lng); bairro := coalesce(v_lo.bairro, v_hi.bairro);
    else
      continue;
    end if;
    return next;
  end loop;
end $$;
revoke all on function public.buscar_endereco(text, integer, double precision, double precision) from public, anon, authenticated;
grant execute on function public.buscar_endereco(text, integer, double precision, double precision) to authenticated;
