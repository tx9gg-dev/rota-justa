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
