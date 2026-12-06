-- =====================================================================
-- Rota Justa · banco de dados (Supabase / PostgreSQL)
-- Rode este arquivo UMA vez em: Supabase > SQL Editor > New query > Run.
-- Segurança: todas as tabelas usam RLS (Row Level Security). A chave "anon"
-- que fica no site só enxerga o que as políticas abaixo permitem.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- tipos ----------
do $$ begin
  create type app_role as enum ('passageiro', 'motorista', 'admin');
exception when duplicate_object then null; end $$;

-- ---------- funções utilitárias ----------
create or replace function public.haversine_km(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision language sql immutable as $$
  select 2 * 6371 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
  ))
$$;

create or replace function public.cpf_valido(c text)
returns boolean language plpgsql immutable as $$
declare d text := regexp_replace(coalesce(c, ''), '\D', '', 'g'); s int; r int; i int;
begin
  if length(d) <> 11 or d ~ '^(\d)\1{10}$' then return false; end if;
  s := 0; for i in 1..9 loop s := s + substr(d, i, 1)::int * (11 - i); end loop;
  r := (s * 10) % 11; if r = 10 then r := 0; end if;
  if r <> substr(d, 10, 1)::int then return false; end if;
  s := 0; for i in 1..10 loop s := s + substr(d, i, 1)::int * (12 - i); end loop;
  r := (s * 10) % 11; if r = 10 then r := 0; end if;
  return r = substr(d, 11, 1)::int;
end $$;

-- ---------- tabelas ----------
-- Dados que o parceiro da corrida pode ver (nome e foto). Sem CPF, sem telefone.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role app_role not null default 'passageiro',
  nome text not null,
  foto_url text,
  criado_em timestamptz not null default now()
);

-- Dados sensíveis: só o dono e o admin enxergam (LGPD).
create table if not exists public.dados_privados (
  id uuid primary key references public.profiles(id) on delete cascade,
  cpf text not null unique check (cpf ~ '^\d{11}$'),
  telefone text,
  email text,
  emergencia_nome text,
  emergencia_telefone text
);

-- Motorista: dados do veículo e situação (visível ao passageiro da corrida).
create table if not exists public.motoristas (
  id uuid primary key references public.profiles(id) on delete cascade,
  status text not null default 'pendente' check (status in ('pendente', 'aprovado', 'suspenso', 'reprovado')),
  veiculo_modelo text not null,
  veiculo_cor text not null,
  veiculo_ano int,
  placa text not null unique,
  online boolean not null default false,
  lat double precision,
  lng double precision,
  loc_atualizada_em timestamptz,
  nota_media numeric(3,2) not null default 5,
  total_corridas int not null default 0,
  aprovado_em timestamptz,
  aprovado_por uuid
);

-- Documentos do motorista: só o dono e o admin enxergam. Arquivos ficam no bucket privado "documentos".
create table if not exists public.motoristas_docs (
  id uuid primary key references public.motoristas(id) on delete cascade,
  cnh_numero text,
  cnh_validade date,
  cnh_ear boolean not null default false,
  seguro_app_validade date,
  doc_cnh text, doc_crlv text, doc_seguro text, doc_antecedentes text, doc_selfie text
);

-- Prova do aceite de termos e cláusulas (data, versão, quem).
create table if not exists public.aceites_termos (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  tipo text not null,         -- termos_uso_passageiro | termos_uso_motorista | clausulas_motorista
  versao text not null,
  aceito_em timestamptz not null default now()
);

-- Tarifas por cidade: base cobre até raio_km do centro; depois cobra km_extra por km.
create table if not exists public.tarifas_cidades (
  cidade text primary key,
  lat double precision not null,
  lng double precision not null,
  base numeric(10,2) not null,
  raio_km numeric(5,2) not null,
  km_extra numeric(6,2) not null,
  ativa boolean not null default true
);

create table if not exists public.corridas (
  id uuid primary key default gen_random_uuid(),
  passageiro_id uuid not null references public.profiles(id),
  motorista_id uuid references public.motoristas(id),
  status text not null default 'buscando'
    check (status in ('buscando', 'aceita', 'chegou', 'em_andamento', 'finalizada', 'cancelada')),
  origem_nome text, origem_lat double precision not null, origem_lng double precision not null,
  destino_nome text, destino_lat double precision not null, destino_lng double precision not null,
  cidade_destino text,
  distancia_km numeric(7,1),
  preco numeric(10,2) not null,
  preco_detalhe jsonb,
  pagamento text not null check (pagamento in ('pix', 'debito', 'credito', 'dinheiro')),
  dividida boolean not null default false,
  criado_em timestamptz not null default now(),
  aceita_em timestamptz, iniciada_em timestamptz, finalizada_em timestamptz, cancelada_em timestamptz,
  nota_motorista int check (nota_motorista between 1 and 5),
  nota_passageiro int check (nota_passageiro between 1 and 5)
);
create index if not exists corridas_status_idx on public.corridas(status);
create index if not exists corridas_passageiro_idx on public.corridas(passageiro_id, criado_em desc);
create index if not exists corridas_motorista_idx on public.corridas(motorista_id, criado_em desc);

-- Código de 4 dígitos: só o passageiro lê. O motorista precisa DIGITAR o código certo para iniciar.
create table if not exists public.corrida_codigos (
  corrida_id uuid primary key references public.corridas(id) on delete cascade,
  codigo text not null
);

-- ---------- funções de permissão ----------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin')
$$;

create or replace function public.motorista_aprovado() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from motoristas where id = auth.uid() and status = 'aprovado')
$$;

-- "uid" está numa corrida ativa comigo (eu passageiro e ele motorista, ou o contrário)?
create or replace function public.parceiro_de(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from corridas c
    where c.status in ('aceita', 'chegou', 'em_andamento', 'finalizada')
      and ((c.passageiro_id = auth.uid() and c.motorista_id = uid)
        or (c.motorista_id = auth.uid() and c.passageiro_id = uid))
      and (c.status <> 'finalizada' or c.finalizada_em > now() - interval '1 day')
  )
$$;

-- ---------- novo usuário: cria perfil e dados privados a partir do cadastro ----------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_role app_role;
  v_cpf text := regexp_replace(coalesce(m->>'cpf', ''), '\D', '', 'g');
begin
  -- o papel vem do cadastro, mas NUNCA pode ser admin
  v_role := case when m->>'role' = 'motorista' then 'motorista'::app_role else 'passageiro'::app_role end;
  if not public.cpf_valido(v_cpf) then raise exception 'CPF inválido'; end if;
  insert into profiles (id, role, nome) values (new.id, v_role, coalesce(nullif(trim(m->>'nome'), ''), 'Sem nome'));
  insert into dados_privados (id, cpf, telefone, email) values (new.id, v_cpf, nullif(m->>'telefone', ''), new.email);
  if m->>'termos_versao' is not null then
    insert into aceites_termos (user_id, tipo, versao) values (new.id, 'termos_uso_' || v_role::text, m->>'termos_versao');
  end if;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Login por CPF: devolve o e-mail da conta para o app fazer o login normal.
-- ATENÇÃO: isso permite descobrir se um CPF tem conta. Antes de lançar, coloque
-- esta chamada atrás de uma Edge Function com limite de tentativas (rate limit).
create or replace function public.email_por_cpf(p_cpf text) returns text
language sql stable security definer set search_path = public as $$
  select email from dados_privados where cpf = regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g') limit 1
$$;
grant execute on function public.email_por_cpf(text) to anon, authenticated;

-- ---------- travas: ninguém muda o próprio papel, CPF, status ou nota ----------
create or replace function public.protege_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_admin() then return new; end if;
  new.role := old.role;
  return new;
end $$;
drop trigger if exists trg_protege_profile on public.profiles;
create trigger trg_protege_profile before update on public.profiles for each row execute function public.protege_profile();

create or replace function public.protege_dados() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_admin() then return new; end if;
  new.cpf := old.cpf;
  new.email := old.email;
  return new;
end $$;
drop trigger if exists trg_protege_dados on public.dados_privados;
create trigger trg_protege_dados before update on public.dados_privados for each row execute function public.protege_dados();

create or replace function public.protege_motorista() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if current_setting('app.bypass', true) = '1' or public.is_admin() then return new; end if;
  new.status := old.status;
  new.aprovado_em := old.aprovado_em;
  new.aprovado_por := old.aprovado_por;
  new.nota_media := old.nota_media;
  new.total_corridas := old.total_corridas;
  if new.status <> 'aprovado' then new.online := false; end if;
  return new;
end $$;
drop trigger if exists trg_protege_motorista on public.motoristas;
create trigger trg_protege_motorista before update on public.motoristas for each row execute function public.protege_motorista();

-- ---------- RLS ----------
alter table public.profiles enable row level security;
alter table public.dados_privados enable row level security;
alter table public.motoristas enable row level security;
alter table public.motoristas_docs enable row level security;
alter table public.aceites_termos enable row level security;
alter table public.tarifas_cidades enable row level security;
alter table public.corridas enable row level security;
alter table public.corrida_codigos enable row level security;

-- profiles
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin() or public.parceiro_de(id));
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- dados_privados
drop policy if exists dados_select on public.dados_privados;
create policy dados_select on public.dados_privados for select to authenticated
  using (id = auth.uid() or public.is_admin());
drop policy if exists dados_update on public.dados_privados;
create policy dados_update on public.dados_privados for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- motoristas
drop policy if exists mot_select on public.motoristas;
create policy mot_select on public.motoristas for select to authenticated
  using (id = auth.uid() or public.is_admin() or public.parceiro_de(id));
drop policy if exists mot_insert on public.motoristas;
create policy mot_insert on public.motoristas for insert to authenticated
  with check (id = auth.uid() and status = 'pendente'
    and exists (select 1 from profiles p where p.id = auth.uid() and p.role in ('motorista', 'admin')));
drop policy if exists mot_update on public.motoristas;
create policy mot_update on public.motoristas for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- motoristas_docs
drop policy if exists docs_select on public.motoristas_docs;
create policy docs_select on public.motoristas_docs for select to authenticated
  using (id = auth.uid() or public.is_admin());
drop policy if exists docs_insert on public.motoristas_docs;
create policy docs_insert on public.motoristas_docs for insert to authenticated with check (id = auth.uid());
drop policy if exists docs_update on public.motoristas_docs;
create policy docs_update on public.motoristas_docs for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- aceites (só leitura do próprio; a gravação é pelo trigger e pela função aceitar_clausulas_motorista)
drop policy if exists aceites_select on public.aceites_termos;
create policy aceites_select on public.aceites_termos for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- tarifas: qualquer um lê; só admin altera
drop policy if exists tarifas_select on public.tarifas_cidades;
create policy tarifas_select on public.tarifas_cidades for select to anon, authenticated using (true);
drop policy if exists tarifas_admin on public.tarifas_cidades;
create policy tarifas_admin on public.tarifas_cidades for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- corridas: leitura. Gravação SÓ pelas funções abaixo.
drop policy if exists corridas_select on public.corridas;
create policy corridas_select on public.corridas for select to authenticated
  using (passageiro_id = auth.uid() or motorista_id = auth.uid() or public.is_admin()
         or (status = 'buscando' and public.motorista_aprovado()));

-- código: só o passageiro dono da corrida
drop policy if exists codigos_select on public.corrida_codigos;
create policy codigos_select on public.corrida_codigos for select to authenticated
  using (exists (select 1 from corridas c where c.id = corrida_id and c.passageiro_id = auth.uid()) or public.is_admin());

-- ---------- funções da corrida (o servidor decide preço, código e quem pode o quê) ----------
create or replace function public.criar_corrida(
  p_origem_nome text, p_origem_lat double precision, p_origem_lng double precision,
  p_destino_nome text, p_destino_lat double precision, p_destino_lng double precision,
  p_cidade_destino text, p_pagamento text, p_dividida boolean
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_role app_role; v_km numeric; v_preco numeric; v_det jsonb; t tarifas_cidades%rowtype;
  v_kmc numeric; v_extra numeric; v_id uuid; v_tem_tarifa boolean;
begin
  select role into v_role from profiles where id = auth.uid();
  if v_role is null or v_role not in ('passageiro', 'admin') then raise exception 'Somente passageiros podem chamar corridas'; end if;
  if exists (select 1 from corridas where passageiro_id = auth.uid() and status in ('buscando', 'aceita', 'chegou', 'em_andamento')) then
    raise exception 'Você já tem uma corrida em andamento';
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
  elsif v_km <= 20 then
    v_preco := greatest(8, round(6 + 2.5 * v_km));
    v_det := jsonb_build_object('tipo', 'local', 'km', round(v_km, 1));
  else
    v_preco := round(8 + 1.9 * v_km);
    v_det := jsonb_build_object('tipo', 'outro', 'km', round(v_km, 1));
  end if;

  if p_dividida and (v_tem_tarifa or v_km > 15) then
    v_preco := round(v_preco * 0.65);
    v_det := v_det || jsonb_build_object('dividida', true);
  else
    p_dividida := false;
  end if;

  insert into corridas (passageiro_id, origem_nome, origem_lat, origem_lng, destino_nome, destino_lat, destino_lng,
                        cidade_destino, distancia_km, preco, preco_detalhe, pagamento, dividida)
  values (auth.uid(), left(p_origem_nome, 200), p_origem_lat, p_origem_lng, left(p_destino_nome, 200), p_destino_lat, p_destino_lng,
          t.cidade, round(v_km, 1), v_preco, v_det, p_pagamento, p_dividida)
  returning id into v_id;
  insert into corrida_codigos (corrida_id, codigo) values (v_id, lpad(floor(random() * 10000)::int::text, 4, '0'));
  return v_id;
end $$;

create or replace function public.aceitar_corrida(p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from motoristas where id = auth.uid() and status = 'aprovado' and online) then
    raise exception 'Motorista não habilitado ou offline';
  end if;
  if exists (select 1 from corridas where motorista_id = auth.uid() and status in ('aceita', 'chegou', 'em_andamento')) then
    raise exception 'Você já tem uma corrida ativa';
  end if;
  update corridas set motorista_id = auth.uid(), status = 'aceita', aceita_em = now()
   where id = p_id and status = 'buscando' and motorista_id is null and passageiro_id <> auth.uid();
  return found;
end $$;

create or replace function public.motorista_chegou(p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update corridas set status = 'chegou' where id = p_id and motorista_id = auth.uid() and status = 'aceita';
  return found;
end $$;

create or replace function public.iniciar_corrida(p_id uuid, p_codigo text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from corridas c join corrida_codigos k on k.corrida_id = c.id
                  where c.id = p_id and c.motorista_id = auth.uid() and c.status = 'chegou' and k.codigo = trim(p_codigo)) then
    return false;
  end if;
  update corridas set status = 'em_andamento', iniciada_em = now() where id = p_id;
  return true;
end $$;

create or replace function public.finalizar_corrida(p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update corridas set status = 'finalizada', finalizada_em = now()
   where id = p_id and motorista_id = auth.uid() and status = 'em_andamento';
  if found then
    perform set_config('app.bypass', '1', true);
    update motoristas set total_corridas = total_corridas + 1 where id = auth.uid();
    return true;
  end if;
  return false;
end $$;

-- Passageiro cancela (vira "cancelada"). Motorista que desiste devolve a corrida para a fila.
create or replace function public.cancelar_corrida(p_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update corridas set status = 'cancelada', cancelada_em = now()
   where id = p_id and passageiro_id = auth.uid() and status in ('buscando', 'aceita', 'chegou');
  if found then return true; end if;
  update corridas set status = 'buscando', motorista_id = null, aceita_em = null
   where id = p_id and motorista_id = auth.uid() and status in ('aceita', 'chegou');
  return found;
end $$;

create or replace function public.avaliar_corrida(p_id uuid, p_nota int) returns boolean
language plpgsql security definer set search_path = public as $$
declare c corridas%rowtype;
begin
  if p_nota not between 1 and 5 then raise exception 'Nota inválida'; end if;
  select * into c from corridas where id = p_id and status = 'finalizada';
  if not found then return false; end if;
  if c.passageiro_id = auth.uid() then
    update corridas set nota_motorista = p_nota where id = p_id;
    perform set_config('app.bypass', '1', true);
    update motoristas set nota_media = coalesce((select round(avg(nota_motorista)::numeric, 2) from corridas where motorista_id = c.motorista_id and nota_motorista is not null), 5)
     where id = c.motorista_id;
    return true;
  elsif c.motorista_id = auth.uid() then
    update corridas set nota_passageiro = p_nota where id = p_id;
    return true;
  end if;
  return false;
end $$;

create or replace function public.aceitar_clausulas_motorista(p_versao text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from profiles where id = auth.uid() and role in ('motorista', 'admin')) then
    raise exception 'Somente motoristas';
  end if;
  insert into aceites_termos (user_id, tipo, versao) values (auth.uid(), 'clausulas_motorista', p_versao);
end $$;

-- ---------- tarifas de exemplo (ajuste os valores no painel do Supabase) ----------
insert into public.tarifas_cidades (cidade, lat, lng, base, raio_km, km_extra) values
  ('Cambira',      -23.5847, -51.5736,  38, 4,  2.2),
  ('Marumbi',      -23.7094, -51.6417,  40, 3,  2.2),
  ('Mandaguari',   -23.5469, -51.6700,  45, 5,  2.2),
  ('Apucarana',    -23.5510, -51.4610,  48, 6,  2.2),
  ('Bom Sucesso',  -23.7050, -51.7679,  55, 3,  2.2),
  ('Maringá',      -23.4205, -51.9331,  95, 8,  2.2),
  ('Londrina',     -23.3045, -51.1696, 150, 10, 2.5)
on conflict (cidade) do nothing;

-- ---------- Realtime (acompanhar corrida e posição do carro ao vivo) ----------
do $$ begin
  begin alter publication supabase_realtime add table public.corridas; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.motoristas; exception when duplicate_object then null; end;
end $$;

-- ---------- Storage ----------
insert into storage.buckets (id, name, public) values ('documentos', 'documentos', false) on conflict (id) do nothing;
insert into storage.buckets (id, name, public) values ('fotos', 'fotos', true) on conflict (id) do nothing;

drop policy if exists docs_dono_envia on storage.objects;
create policy docs_dono_envia on storage.objects for insert to authenticated
  with check (bucket_id = 'documentos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists docs_dono_troca on storage.objects;
create policy docs_dono_troca on storage.objects for update to authenticated
  using (bucket_id = 'documentos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists docs_dono_le on storage.objects;
create policy docs_dono_le on storage.objects for select to authenticated
  using (bucket_id = 'documentos' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

drop policy if exists fotos_leitura on storage.objects;
create policy fotos_leitura on storage.objects for select to anon, authenticated using (bucket_id = 'fotos');
drop policy if exists fotos_dono_envia on storage.objects;
create policy fotos_dono_envia on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists fotos_dono_troca on storage.objects;
create policy fotos_dono_troca on storage.objects for update to authenticated
  using (bucket_id = 'fotos' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- como virar admin (rode manualmente, trocando o e-mail) ----------
-- Veja o README (passo de virar administrador): é preciso desligar a trava trg_protege_profile antes.
-- ---------- como aprovar um motorista (depois de conferir os documentos) ----------
-- update public.motoristas set status = 'aprovado', aprovado_em = now() where placa = 'ABC1D23';
-- Painel de administração: função para aprovar, reprovar, suspender motoristas.
-- Pode rodar quantas vezes quiser.
create or replace function public.admin_definir_status_motorista(p_id uuid, p_status text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Somente administrador'; end if;
  if p_status not in ('pendente', 'aprovado', 'suspenso', 'reprovado') then raise exception 'Status inválido'; end if;
  update motoristas set
    status = p_status,
    online = case when p_status = 'aprovado' then online else false end,
    aprovado_em = case when p_status = 'aprovado' then now() else aprovado_em end,
    aprovado_por = case when p_status = 'aprovado' then auth.uid() else aprovado_por end
  where id = p_id;
  return found;
end $$;
revoke all on function public.admin_definir_status_motorista(uuid, text) from public, anon;
grant execute on function public.admin_definir_status_motorista(uuid, text) to authenticated;

-- ---------- permissões de acesso à API (necessário em projetos novos do Supabase) ----------
-- O RLS acima é quem decide o que cada pessoa vê. Aqui só liberamos a "porta" das tabelas.
grant usage on schema public to anon, authenticated;
grant select, insert, update on all tables in schema public to authenticated;
grant select on public.tarifas_cidades to anon;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
grant execute on function public.email_por_cpf(text) to anon;

-- O Supabase cria o perfil do novo usuário por esta função. Sem estas permissões o cadastro falha
-- com "Database error saving new user" em projetos novos.
grant usage on schema public to supabase_auth_admin;
grant execute on function public.handle_new_user() to supabase_auth_admin;
-- ===================== Rota Justa v2 =====================
-- Login por CPF + senha (sem e-mail), configurações do app, redefinir senha e métricas.
-- Pode rodar quantas vezes quiser.

-- ---------- Configurações do app (nome, cores, WhatsApp, aviso) ----------
create table if not exists public.config_app (
  id int primary key default 1 check (id = 1),
  nome text not null default 'Rota Justa',
  tema text not null default 'turquesa',
  cor1 text check (cor1 is null or cor1 ~ '^#[0-9a-fA-F]{6}$'),
  cor2 text check (cor2 is null or cor2 ~ '^#[0-9a-fA-F]{6}$'),
  whatsapp text,
  aviso text,
  atualizado_em timestamptz not null default now()
);
insert into public.config_app (id) values (1) on conflict do nothing;
alter table public.config_app enable row level security;
drop policy if exists config_ler on public.config_app;
create policy config_ler on public.config_app for select using (true);
drop policy if exists config_admin on public.config_app;
create policy config_admin on public.config_app for update using (public.is_admin()) with check (public.is_admin());
grant select on public.config_app to anon, authenticated;
grant update on public.config_app to authenticated;

-- ---------- Cadastro sem e-mail ----------
-- Cria a conta direto no banco. O "e-mail" interno é só o CPF + um domínio de mentira,
-- nunca recebe mensagem. Assim não existe limite de envio nem confirmação.
create or replace function public.cadastrar_conta(
  p_cpf text, p_senha text, p_nome text, p_telefone text, p_role text, p_termos text
) returns boolean
language plpgsql security definer set search_path = public, extensions, auth as $$
declare
  v_cpf text := regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g');
  v_id uuid := gen_random_uuid();
  v_email text;
  v_role text := case when p_role = 'motorista' then 'motorista' else 'passageiro' end;
begin
  if not public.cpf_valido(v_cpf) then raise exception 'CPF inválido. Confira os números.'; end if;
  if length(coalesce(p_senha, '')) < 6 then raise exception 'A senha precisa ter pelo menos 6 caracteres.'; end if;
  if length(trim(coalesce(p_nome, ''))) < 5 then raise exception 'Informe seu nome completo.'; end if;
  if exists (select 1 from public.dados_privados where cpf = v_cpf) then
    raise exception 'Este CPF já tem conta. Toque em Entrar.';
  end if;
  v_email := v_cpf || '@cpf.rotajusta.app';

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
    crypt(p_senha, gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}',
    jsonb_build_object('nome', trim(p_nome), 'cpf', v_cpf, 'telefone', regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g'),
      'role', v_role, 'termos_versao', p_termos),
    now(), now(), '', '', '', '');

  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id, v_id::text,
    jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true),
    'email', now(), now(), now());
  return true;
end $$;
revoke all on function public.cadastrar_conta(text, text, text, text, text, text) from public;
grant execute on function public.cadastrar_conta(text, text, text, text, text, text) to anon, authenticated;

-- ---------- Admin: redefinir a senha de alguém (substitui o "esqueci minha senha" por e-mail) ----------
create or replace function public.admin_redefinir_senha(p_id uuid, p_senha text) returns boolean
language plpgsql security definer set search_path = public, extensions, auth as $$
begin
  if not public.is_admin() then raise exception 'Somente administrador'; end if;
  if length(coalesce(p_senha, '')) < 6 then raise exception 'A senha precisa ter pelo menos 6 caracteres.'; end if;
  update auth.users set encrypted_password = crypt(p_senha, gen_salt('bf')), updated_at = now() where id = p_id;
  return found;
end $$;
revoke all on function public.admin_redefinir_senha(uuid, text) from public, anon;
grant execute on function public.admin_redefinir_senha(uuid, text) to authenticated;

-- ---------- Admin: métricas por cidade ----------
create or replace function public.admin_metricas_cidades()
returns table (cidade text, corridas bigint, finalizadas bigint, canceladas bigint, faturamento numeric, ticket numeric, km_medio numeric)
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Somente administrador'; end if;
  return query
    select coalesce(c.cidade_destino, 'Outros destinos'),
      count(*), count(*) filter (where c.status = 'finalizada'), count(*) filter (where c.status = 'cancelada'),
      coalesce(sum(c.preco) filter (where c.status = 'finalizada'), 0),
      coalesce(round(avg(c.preco) filter (where c.status = 'finalizada'), 2), 0),
      coalesce(round(avg(c.distancia_km), 1), 0)
    from public.corridas c group by 1 order by 2 desc;
end $$;
revoke all on function public.admin_metricas_cidades() from public, anon;
grant execute on function public.admin_metricas_cidades() to authenticated;
