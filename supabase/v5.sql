-- Rota Justa v5: favoritos privados por usuário. Execute após v4.sql no Supabase SQL Editor.
create table if not exists public.enderecos_favoritos (
 id uuid primary key default gen_random_uuid(), usuario_id uuid not null references public.profiles(id) on delete cascade,
 tipo text not null check (tipo in ('casa','trabalho','outro')), rotulo text not null default '', nome text not null,
 lat double precision not null check (lat between -90 and 90), lng double precision not null check (lng between -180 and 180),
 cidade text, criado_em timestamptz not null default now(),
 constraint favoritos_rotulo_check check (length(rotulo)<=40), constraint favoritos_nome_check check (length(nome) between 1 and 180)
);
create index if not exists favoritos_usuario_idx on public.enderecos_favoritos(usuario_id, criado_em);
alter table public.enderecos_favoritos enable row level security;
revoke all on public.enderecos_favoritos from anon, authenticated;
grant select on public.enderecos_favoritos to authenticated;
drop policy if exists favoritos_dono_select on public.enderecos_favoritos;
create policy favoritos_dono_select on public.enderecos_favoritos for select to authenticated using (usuario_id=auth.uid());
create or replace function public.salvar_favorito(p_tipo text,p_rotulo text,p_nome text,p_lat double precision,p_lng double precision,p_cidade text default null) returns uuid
language plpgsql security definer set search_path=public,pg_temp as $$
declare v_id uuid; v_uid uuid:=auth.uid(); v_tipo text:=case when p_tipo in ('casa','trabalho') then p_tipo else 'outro' end;
begin
 if v_uid is null then raise exception 'Faça login para salvar favoritos'; end if;
 if p_nome is null or length(trim(p_nome)) not between 1 and 180 or p_lat not between -90 and 90 or p_lng not between -180 and 180 then raise exception 'Endereço inválido'; end if;
 if v_tipo in ('casa','trabalho') then delete from public.enderecos_favoritos where usuario_id=v_uid and tipo=v_tipo;
 elsif (select count(*) from public.enderecos_favoritos where usuario_id=v_uid and tipo='outro')>=8 then raise exception 'Limite de 8 favoritos adicionais'; end if;
 insert into public.enderecos_favoritos(usuario_id,tipo,rotulo,nome,lat,lng,cidade) values(v_uid,v_tipo,left(coalesce(p_rotulo,''),40),trim(p_nome),p_lat,p_lng,nullif(left(coalesce(p_cidade,''),100),'')) returning id into v_id;
 return v_id;
end $$;
create or replace function public.apagar_favorito(p_id uuid) returns boolean
language plpgsql security definer set search_path=public,pg_temp as $$
declare n integer; begin if auth.uid() is null then raise exception 'Faça login'; end if; delete from public.enderecos_favoritos where id=p_id and usuario_id=auth.uid(); get diagnostics n=row_count; return n=1; end $$;
revoke all on function public.salvar_favorito(text,text,text,double precision,double precision,text) from public,anon;
revoke all on function public.apagar_favorito(uuid) from public,anon;
grant execute on function public.salvar_favorito(text,text,text,double precision,double precision,text) to authenticated;
grant execute on function public.apagar_favorito(uuid) to authenticated;
