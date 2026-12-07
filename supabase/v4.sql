-- ===================== Rota Justa v4: segurança =====================
-- Rode DEPOIS do v3.sql. Pode rodar de novo. O que faz:
--  1. fecha as portas das funções e das tabelas (nada fica aberto "por padrão")
--  2. tira o login-por-CPF que revelava se um CPF tem conta (o app agora monta o login sozinho)
--  3. limita cadastros por IP e por hora, exige senha de 8+ caracteres e barra senhas óbvias
--  4. exige 2º fator (app autenticador) do administrador, quando você ligar (passo no tutorial)
--  5. registra tudo que o administrador faz (auditoria que ninguém consegue apagar pelo app)
--  6. limita tamanho e tipo dos arquivos enviados (fotos e documentos)

-- ---------- 1. portas fechadas ----------
revoke all on all tables in schema public from anon;
revoke all on all tables in schema public from authenticated;
grant select, insert, update on all tables in schema public to authenticated;   -- o RLS decide linha a linha
revoke delete, truncate, references, trigger on all tables in schema public from authenticated;
grant select on public.tarifas_cidades, public.config_app to anon;
revoke all on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges in schema public revoke all on tables from anon;

-- funções que as regras de acesso (RLS) e o app chamam estando logado
grant execute on function public.is_admin(), public.motorista_aprovado(), public.parceiro_de(uuid) to authenticated, anon;
grant execute on function public.aceitar_corrida(uuid), public.motorista_chegou(uuid), public.iniciar_corrida(uuid, text),
  public.finalizar_corrida(uuid), public.cancelar_corrida(uuid), public.avaliar_corrida(uuid, int),
  public.aceitar_clausulas_motorista(text),
  public.admin_definir_status_motorista(uuid, text), public.admin_redefinir_senha(uuid, text), public.admin_metricas_cidades()
  to authenticated;
grant execute on function public.ajuste_agora() to anon, authenticated;
grant execute on function public.criar_corrida(text, double precision, double precision, text, double precision, double precision, text, text, boolean, numeric) to authenticated;
grant execute on function public.cadastrar_conta(text, text, text, text, text, text) to anon;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.handle_new_user() to supabase_auth_admin;

-- ---------- travas que também deixam o SQL Editor trabalhar ----------
-- Sem sessão de usuário (SQL Editor do Supabase, chave de serviço) auth.uid() é nulo: aí vale a conta
-- do dono do projeto e a promoção a admin funciona. Usuário comum SEMPRE tem auth.uid(), então não escapa.
create or replace function public.protege_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_admin() then return new; end if;
  new.role := old.role;
  return new;
end $$;
create or replace function public.protege_dados() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_admin() then return new; end if;
  new.cpf := old.cpf;
  new.email := old.email;
  return new;
end $$;
create or replace function public.protege_motorista() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or current_setting('app.bypass', true) = '1' or public.is_admin() then return new; end if;
  new.status := old.status;
  new.aprovado_em := old.aprovado_em;
  new.aprovado_por := old.aprovado_por;
  new.nota_media := old.nota_media;
  new.total_corridas := old.total_corridas;
  if new.status <> 'aprovado' then new.online := false; end if;
  return new;
end $$;
revoke all on function public.protege_profile(), public.protege_dados(), public.protege_motorista() from public, anon, authenticated;

-- ---------- 2. sem consulta de CPF ----------
drop function if exists public.email_por_cpf(text);

-- ---------- 3. cadastro com limite ----------
create table if not exists public.limite_cadastro (
  id bigserial primary key,
  ip text not null,
  criado_em timestamptz not null default now()
);
create index if not exists limite_cadastro_idx on public.limite_cadastro (ip, criado_em);
alter table public.limite_cadastro enable row level security;
revoke all on public.limite_cadastro from anon, authenticated;

-- Devolve 'ok' ou a mensagem de erro (em vez de dar erro), para a tentativa ficar gravada no limite mesmo quando falha.
drop function if exists public.cadastrar_conta(text, text, text, text, text, text);
create or replace function public.cadastrar_conta(
  p_cpf text, p_senha text, p_nome text, p_telefone text, p_role text, p_termos text
) returns text
language plpgsql security definer set search_path = public, extensions, auth as $$
declare
  v_cpf text := regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g');
  v_id uuid := gen_random_uuid();
  v_email text;
  v_role text := case when p_role = 'motorista' then 'motorista' else 'passageiro' end;
  v_h jsonb := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb;
  v_ip text := coalesce(nullif(v_h->>'cf-connecting-ip', ''), nullif(trim(split_part(coalesce(v_h->>'x-forwarded-for', ''), ',', 1)), ''), 'desconhecido');
begin
  -- limite: 20 tentativas por hora por IP (erradas contam também) e 300 por hora no total (contra robôs)
  delete from limite_cadastro where criado_em < now() - interval '2 hours';
  if (select count(*) from limite_cadastro where ip = v_ip and criado_em > now() - interval '1 hour') >= 20
     or (select count(*) from limite_cadastro where criado_em > now() - interval '1 hour') >= 300 then
    return 'Muitos cadastros por aqui. Tente de novo mais tarde ou fale com o suporte.';
  end if;
  insert into limite_cadastro (ip) values (v_ip);

  if not public.cpf_valido(v_cpf) then return 'CPF inválido. Confira os números.'; end if;
  if length(coalesce(p_senha, '')) < 8 then return 'A senha precisa ter pelo menos 8 caracteres.'; end if;
  if length(p_senha) > 72 then return 'A senha é longa demais (máximo 72 caracteres).'; end if;
  if p_senha ~ ('^(.)\1+$') or lower(p_senha) in ('12345678', '123456789', '1234567890', '87654321', 'password', 'senha123', 'senha1234', 'qwerty123', 'abc12345', 'brasil123', 'rotajusta')
     or position(v_cpf in p_senha) > 0 then
    return 'Essa senha é fácil de adivinhar. Escolha outra, com letras e números.';
  end if;
  if length(trim(coalesce(p_nome, ''))) < 5 or length(p_nome) > 120 then return 'Informe seu nome completo.'; end if;
  if exists (select 1 from public.dados_privados where cpf = v_cpf) then
    return 'Este CPF já tem conta. Toque em Entrar.';
  end if;
  v_email := v_cpf || '@cpf.rotajusta.app';

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
    crypt(p_senha, gen_salt('bf', 10)), now(),
    '{"provider":"email","providers":["email"]}',
    jsonb_build_object('nome', trim(p_nome), 'cpf', v_cpf, 'telefone', left(regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g'), 13),
      'role', v_role, 'termos_versao', left(p_termos, 20)),
    now(), now(), '', '', '', '');

  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id, v_id::text,
    jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true),
    'email', now(), now(), now());
  return 'ok';
end $$;
revoke all on function public.cadastrar_conta(text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.cadastrar_conta(text, text, text, text, text, text) to anon;

-- ---------- 4. segundo fator do administrador ----------
create table if not exists public.config_seguranca (
  id int primary key default 1 check (id = 1),
  exigir_mfa_admin boolean not null default false
);
insert into public.config_seguranca (id) values (1) on conflict do nothing;
alter table public.config_seguranca enable row level security;
revoke all on public.config_seguranca from anon, authenticated;

-- Com exigir_mfa_admin = true, só vale como administrador quem entrou com o código do app autenticador (aal2).
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin')
     and (not coalesce((select exigir_mfa_admin from config_seguranca where id = 1), false)
          or coalesce(auth.jwt() ->> 'aal', '') = 'aal2')
$$;

-- ---------- 5. auditoria ----------
create table if not exists public.auditoria (
  id bigserial primary key,
  quando timestamptz not null default now(),
  quem uuid,
  acao text not null,
  alvo text,
  detalhe jsonb
);
alter table public.auditoria enable row level security;
revoke all on public.auditoria from anon, authenticated;
grant select on public.auditoria to authenticated;
drop policy if exists auditoria_admin on public.auditoria;
create policy auditoria_admin on public.auditoria for select to authenticated using (public.is_admin());

create or replace function public.auditar_mudanca() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_alvo text; v_det jsonb;
begin
  if tg_table_name = 'tarifas_cidades' then
    v_alvo := new.cidade; v_det := jsonb_build_object('antes', to_jsonb(old) - 'lat' - 'lng', 'depois', to_jsonb(new) - 'lat' - 'lng');
  elsif tg_table_name = 'config_app' then
    v_alvo := 'config'; v_det := jsonb_build_object('antes', to_jsonb(old), 'depois', to_jsonb(new));
  elsif tg_table_name = 'motoristas' then
    if new.status is not distinct from old.status then return new; end if;
    v_alvo := new.id::text; v_det := jsonb_build_object('de', old.status, 'para', new.status);
  elsif tg_table_name = 'profiles' then
    if new.role is not distinct from old.role then return new; end if;
    v_alvo := new.id::text; v_det := jsonb_build_object('de', old.role, 'para', new.role);
  end if;
  insert into auditoria (quem, acao, alvo, detalhe) values (auth.uid(), 'alterou ' || tg_table_name, v_alvo, v_det);
  return new;
end $$;
revoke all on function public.auditar_mudanca() from public, anon, authenticated;
do $$ declare t text; begin
  foreach t in array array['tarifas_cidades', 'config_app', 'motoristas', 'profiles'] loop
    execute format('drop trigger if exists trg_auditar on public.%I', t);
    execute format('create trigger trg_auditar after update on public.%I for each row execute function public.auditar_mudanca()', t);
  end loop;
end $$;

create or replace function public.admin_redefinir_senha(p_id uuid, p_senha text) returns boolean
language plpgsql security definer set search_path = public, extensions, auth as $$
begin
  if not public.is_admin() then raise exception 'Somente administrador'; end if;
  if length(coalesce(p_senha, '')) < 8 then raise exception 'A senha precisa ter pelo menos 8 caracteres.'; end if;
  if length(p_senha) > 72 then raise exception 'A senha é longa demais (máximo 72 caracteres).'; end if;
  update auth.users set encrypted_password = crypt(p_senha, gen_salt('bf', 10)), updated_at = now() where id = p_id;
  if found then
    insert into auditoria (quem, acao, alvo) values (auth.uid(), 'redefiniu a senha de', p_id::text);
    -- derruba as sessões abertas dessa conta
    delete from auth.sessions where user_id = p_id;
  end if;
  return found;
end $$;
revoke all on function public.admin_redefinir_senha(uuid, text) from public, anon, authenticated;
grant execute on function public.admin_redefinir_senha(uuid, text) to authenticated;

-- ---------- 6. arquivos enviados ----------
update storage.buckets set file_size_limit = 3145728, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'] where id = 'fotos';
update storage.buckets set file_size_limit = 8388608, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] where id = 'documentos';
