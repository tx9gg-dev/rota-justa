-- ===================== Rota Justa v6 =====================
-- Avisos no celular (push), chat de texto, link de viagem, denúncia e bloqueio, corrida para outra pessoa,
-- ganhos e meta do motorista, mapa de calor e números do painel. Seguro para rodar de novo.
-- Rode DEPOIS de schema, v3, v4 e v5.

-- ====================================================================
-- 1) AVISOS NO CELULAR (Web Push)
-- ====================================================================
create table if not exists public.push_subs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) between 20 and 1000),
  p256dh text not null check (char_length(p256dh) between 10 and 200),
  auth text not null check (char_length(auth) between 6 and 100),
  criado_em timestamptz not null default now()
);
create index if not exists push_subs_user_idx on public.push_subs(user_id);
alter table public.push_subs enable row level security;
revoke all on public.push_subs from public, anon, authenticated;
grant select, delete on public.push_subs to authenticated;
drop policy if exists push_ler on public.push_subs;
create policy push_ler on public.push_subs for select to authenticated using (user_id = auth.uid());
drop policy if exists push_apagar on public.push_subs;
create policy push_apagar on public.push_subs for delete to authenticated using (user_id = auth.uid());

-- Salva (ou move para este usuário) a inscrição deste aparelho. Máximo 5 aparelhos por conta.
create or replace function public.salvar_push(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Entre na sua conta'; end if;
  if p_endpoint !~ '^https://' then raise exception 'Inscrição inválida'; end if;
  delete from push_subs where id in (
    select id from push_subs where user_id = auth.uid() and endpoint <> p_endpoint order by criado_em desc offset 4);
  insert into push_subs (user_id, endpoint, p256dh, auth) values (auth.uid(), p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = auth.uid(), p256dh = excluded.p256dh, auth = excluded.auth;
end $$;
revoke all on function public.salvar_push(text, text, text) from public, anon, authenticated;
grant execute on function public.salvar_push(text, text, text) to authenticated;

-- Endereço da função de envio (Supabase Edge Function) e senha combinada. Ninguém do app lê isto.
create table if not exists public.config_push (
  id int primary key default 1 check (id = 1),
  url text, segredo text, ativo boolean not null default false
);
insert into public.config_push (id) values (1) on conflict do nothing;
alter table public.config_push enable row level security;
revoke all on public.config_push from public, anon, authenticated;

-- Manda um aviso. Nunca derruba a corrida: qualquer erro aqui é ignorado.
create or replace function public.notificar(p_user uuid, p_titulo text, p_corpo text, p_url text default '/', p_tag text default null) returns void
language plpgsql security definer set search_path = public as $$
declare c config_push%rowtype;
begin
  select * into c from config_push where id = 1;
  if not found or not c.ativo or c.url is null or c.segredo is null then return; end if;
  if p_user is null or not exists (select 1 from push_subs where user_id = p_user) then return; end if;
  if to_regproc('net.http_post') is null then return; end if;
  execute 'select net.http_post(url := $1, headers := $2, body := $3)'
    using c.url, jsonb_build_object('Content-Type', 'application/json', 'x-segredo', c.segredo),
          jsonb_build_object('user_id', p_user, 'titulo', left(p_titulo, 80), 'corpo', left(p_corpo, 160), 'url', p_url, 'tag', p_tag);
exception when others then null;
end $$;
revoke all on function public.notificar(uuid, text, text, text, text) from public, anon, authenticated;

-- ====================================================================
-- 2) CORRIDA PARA OUTRA PESSOA
-- ====================================================================
alter table public.corridas add column if not exists para_nome text check (para_nome is null or char_length(para_nome) between 1 and 60);

create or replace function public.definir_para_quem(p_corrida uuid, p_nome text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if p_nome is not null and char_length(trim(p_nome)) not between 1 and 60 then raise exception 'Nome inválido'; end if;
  update corridas set para_nome = nullif(trim(p_nome), '')
   where id = p_corrida and passageiro_id = auth.uid() and status in ('buscando', 'aceita', 'chegou');
  return found;
end $$;
revoke all on function public.definir_para_quem(uuid, text) from public, anon, authenticated;
grant execute on function public.definir_para_quem(uuid, text) to authenticated;

-- ====================================================================
-- 3) CHAT DE TEXTO (sem ligação)
-- ====================================================================
create table if not exists public.corrida_msgs (
  id uuid primary key default gen_random_uuid(),
  corrida_id uuid not null references public.corridas(id) on delete cascade,
  de uuid not null default auth.uid() references auth.users(id),
  texto text not null check (char_length(texto) between 1 and 500),
  criado_em timestamptz not null default now()
);
create index if not exists corrida_msgs_idx on public.corrida_msgs(corrida_id, criado_em);
alter table public.corrida_msgs enable row level security;
revoke all on public.corrida_msgs from public, anon, authenticated;
grant select, insert on public.corrida_msgs to authenticated;
drop policy if exists msg_ler on public.corrida_msgs;
create policy msg_ler on public.corrida_msgs for select to authenticated using (
  exists (select 1 from public.corridas c where c.id = corrida_id and (c.passageiro_id = auth.uid() or c.motorista_id = auth.uid())));
drop policy if exists msg_criar on public.corrida_msgs;
create policy msg_criar on public.corrida_msgs for insert to authenticated with check (
  de = auth.uid() and exists (select 1 from public.corridas c where c.id = corrida_id
    and c.status in ('aceita', 'chegou', 'em_andamento') and (c.passageiro_id = auth.uid() or c.motorista_id = auth.uid())));

create or replace function public.msg_antes() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.texto := btrim(new.texto);
  if char_length(new.texto) = 0 then raise exception 'Mensagem vazia'; end if;
  if (select count(*) from corrida_msgs where de = new.de and criado_em > now() - interval '10 seconds') >= 6 then
    raise exception 'Devagar: muitas mensagens seguidas';
  end if;
  return new;
end $$;
revoke all on function public.msg_antes() from public, anon, authenticated;
drop trigger if exists trg_msg_antes on public.corrida_msgs;
create trigger trg_msg_antes before insert on public.corrida_msgs for each row execute function public.msg_antes();

create or replace function public.msg_depois() returns trigger language plpgsql security definer set search_path = public as $$
declare c corridas%rowtype; v_dest uuid; v_nome text;
begin
  select * into c from corridas where id = new.corrida_id;
  v_dest := case when new.de = c.passageiro_id then c.motorista_id else c.passageiro_id end;
  select split_part(nome, ' ', 1) into v_nome from profiles where id = new.de;
  perform public.notificar(v_dest, '💬 ' || coalesce(v_nome, 'Mensagem'), new.texto,
    case when v_dest = c.passageiro_id then '/' else '/motorista/' end, 'msg-' || c.id);
  return new;
end $$;
revoke all on function public.msg_depois() from public, anon, authenticated;
drop trigger if exists trg_msg_depois on public.corrida_msgs;
create trigger trg_msg_depois after insert on public.corrida_msgs for each row execute function public.msg_depois();

do $$ begin
  begin alter publication supabase_realtime add table public.corrida_msgs; exception when duplicate_object then null; when undefined_object then null; end;
end $$;

-- ====================================================================
-- 4) AVISOS AUTOMÁTICOS DA CORRIDA
-- ====================================================================
create or replace function public.corrida_avisos() returns trigger language plpgsql security definer set search_path = public as $$
declare m record; v_nome text; r record; v_ator uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    if new.status = 'buscando' then
      for r in
        select mo.id from motoristas mo
         where mo.status = 'aprovado' and mo.online and mo.lat is not null and mo.loc_atualizada_em > now() - interval '5 minutes'
           and public.haversine_km(new.origem_lat, new.origem_lng, mo.lat, mo.lng) <= 10
           and not exists (select 1 from corridas c where c.motorista_id = mo.id and c.status in ('aceita', 'chegou', 'em_andamento'))
         order by public.haversine_km(new.origem_lat, new.origem_lng, mo.lat, mo.lng) limit 15
      loop
        perform public.notificar(r.id, '🚗 Nova corrida perto de você', coalesce(new.origem_nome, 'Embarque') || ' → ' || coalesce(new.destino_nome, 'destino') || ' · R$ ' || to_char(new.preco, 'FM999990D00'), '/motorista/', 'nova-corrida');
      end loop;
    end if;
    return new;
  end if;
  if new.status is not distinct from old.status then return new; end if;
  select mo.veiculo_modelo, mo.veiculo_cor, mo.placa, split_part(p.nome, ' ', 1) as nome into m
    from motoristas mo join profiles p on p.id = mo.id where mo.id = new.motorista_id;
  if new.status = 'aceita' then
    perform public.notificar(new.passageiro_id, '🚗 Motorista a caminho', coalesce(m.nome, 'Seu motorista') || ' · ' || coalesce(m.veiculo_modelo, '') || ' ' || coalesce(m.veiculo_cor, '') || ' · placa ' || coalesce(m.placa, ''), '/', 'corrida-' || new.id);
  elsif new.status = 'chegou' then
    perform public.notificar(new.passageiro_id, '📍 Seu motorista chegou', 'Confira a placa ' || coalesce(m.placa, '') || ' e diga o código de segurança.', '/', 'corrida-' || new.id);
  elsif new.status = 'em_andamento' then
    perform public.notificar(new.passageiro_id, '▶️ Corrida iniciada', 'Boa viagem! Você pode compartilhar a viagem com alguém.', '/', 'corrida-' || new.id);
  elsif new.status = 'finalizada' then
    perform public.notificar(new.passageiro_id, '✅ Corrida finalizada', 'Obrigado! Avalie o motorista.', '/', 'corrida-' || new.id);
  elsif new.status = 'cancelada' then
    if new.passageiro_id is distinct from v_ator then perform public.notificar(new.passageiro_id, '❌ Corrida cancelada', 'A corrida foi cancelada.', '/', 'corrida-' || new.id); end if;
    if new.motorista_id is not null and new.motorista_id is distinct from v_ator then perform public.notificar(new.motorista_id, '❌ Corrida cancelada', 'O passageiro cancelou a corrida.', '/motorista/', 'corrida-' || new.id); end if;
  end if;
  return new;
exception when others then
  return new;   -- aviso nunca pode impedir a corrida
end $$;
revoke all on function public.corrida_avisos() from public, anon, authenticated;
drop trigger if exists trg_corrida_avisos_i on public.corridas;
create trigger trg_corrida_avisos_i after insert on public.corridas for each row execute function public.corrida_avisos();
drop trigger if exists trg_corrida_avisos_u on public.corridas;
create trigger trg_corrida_avisos_u after update of status on public.corridas for each row execute function public.corrida_avisos();

-- ====================================================================
-- 5) COMPARTILHAR VIAGEM (link público, só leitura, some sozinho)
-- ====================================================================
create table if not exists public.viagem_links (
  token text primary key default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  corrida_id uuid not null references public.corridas(id) on delete cascade,
  criado_por uuid not null default auth.uid(),
  criado_em timestamptz not null default now(),
  revogado boolean not null default false
);
create index if not exists viagem_links_corrida_idx on public.viagem_links(corrida_id);
alter table public.viagem_links enable row level security;
revoke all on public.viagem_links from public, anon, authenticated;

create or replace function public.criar_link_viagem(p_corrida uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_t text;
begin
  if not exists (select 1 from corridas where id = p_corrida and passageiro_id = auth.uid() and status in ('buscando', 'aceita', 'chegou', 'em_andamento')) then
    raise exception 'Só dá para compartilhar uma corrida sua que está em andamento';
  end if;
  select token into v_t from viagem_links where corrida_id = p_corrida and not revogado order by criado_em desc limit 1;
  if v_t is null then
    insert into viagem_links (corrida_id) values (p_corrida) returning token into v_t;
  end if;
  return v_t;
end $$;
revoke all on function public.criar_link_viagem(uuid) from public, anon, authenticated;
grant execute on function public.criar_link_viagem(uuid) to authenticated;

create or replace function public.parar_compartilhar(p_corrida uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update viagem_links set revogado = true
   where corrida_id = p_corrida and exists (select 1 from corridas c where c.id = p_corrida and c.passageiro_id = auth.uid());
end $$;
revoke all on function public.parar_compartilhar(uuid) from public, anon, authenticated;
grant execute on function public.parar_compartilhar(uuid) to authenticated;

-- Quem tem o link vê: trajeto, status, primeiro nome, carro, placa e posição do carro. Nada de telefone, CPF ou preço.
create or replace function public.viagem_publica(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c corridas%rowtype; mo motoristas%rowtype; v_pn text; v_mn text; v_fim timestamptz;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return null; end if;
  select c2.* into c from corridas c2 join viagem_links l on l.corrida_id = c2.id where l.token = p_token and not l.revogado;
  if not found then return null; end if;
  v_fim := coalesce(c.finalizada_em, c.cancelada_em);
  if c.status in ('finalizada', 'cancelada') and v_fim < now() - interval '15 minutes' then return null; end if;
  select split_part(nome, ' ', 1) into v_pn from profiles where id = c.passageiro_id;
  if c.motorista_id is not null then
    select * into mo from motoristas where id = c.motorista_id;
    select split_part(nome, ' ', 1) into v_mn from profiles where id = c.motorista_id;
  end if;
  return jsonb_build_object(
    'status', c.status, 'passageiro', v_pn, 'origem_nome', c.origem_nome, 'origem_lat', c.origem_lat, 'origem_lng', c.origem_lng,
    'destino_nome', c.destino_nome, 'destino_lat', c.destino_lat, 'destino_lng', c.destino_lng,
    'motorista', case when c.motorista_id is null then null else jsonb_build_object(
      'nome', v_mn, 'modelo', mo.veiculo_modelo, 'cor', mo.veiculo_cor, 'placa', mo.placa,
      'lat', round(mo.lat::numeric, 5), 'lng', round(mo.lng::numeric, 5), 'visto_em', mo.loc_atualizada_em) end,
    'agora', now());
end $$;
revoke all on function public.viagem_publica(text) from public, anon, authenticated;
grant execute on function public.viagem_publica(text) to anon, authenticated;

-- ====================================================================
-- 6) DENÚNCIA E BLOQUEIO
-- ====================================================================
create table if not exists public.bloqueios (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  alvo_id uuid not null references auth.users(id) on delete cascade,
  criado_em timestamptz not null default now(),
  primary key (user_id, alvo_id),
  check (user_id <> alvo_id)
);
alter table public.bloqueios enable row level security;
revoke all on public.bloqueios from public, anon, authenticated;
grant select, delete on public.bloqueios to authenticated;
drop policy if exists bloq_ler on public.bloqueios;
create policy bloq_ler on public.bloqueios for select to authenticated using (user_id = auth.uid());
drop policy if exists bloq_apagar on public.bloqueios;
create policy bloq_apagar on public.bloqueios for delete to authenticated using (user_id = auth.uid());

create table if not exists public.denuncias (
  id uuid primary key default gen_random_uuid(),
  de uuid not null references auth.users(id) on delete cascade,
  contra uuid not null references auth.users(id) on delete cascade,
  corrida_id uuid references public.corridas(id) on delete set null,
  motivo text not null check (motivo in ('comportamento', 'seguranca', 'cobranca', 'veiculo', 'outro')),
  texto text check (texto is null or char_length(texto) <= 500),
  status text not null default 'aberta' check (status in ('aberta', 'analisada', 'arquivada')),
  resposta text,
  resolvido_por uuid,
  criado_em timestamptz not null default now(),
  resolvido_em timestamptz
);
create index if not exists denuncias_status_idx on public.denuncias(status, criado_em desc);
alter table public.denuncias enable row level security;
revoke all on public.denuncias from public, anon, authenticated;
grant select on public.denuncias to authenticated;
drop policy if exists den_ler on public.denuncias;
create policy den_ler on public.denuncias for select to authenticated using (de = auth.uid() or public.is_admin());

create table if not exists public.contas_bloqueadas (
  id uuid primary key references auth.users(id) on delete cascade,
  motivo text, por uuid, criado_em timestamptz not null default now()
);
alter table public.contas_bloqueadas enable row level security;
revoke all on public.contas_bloqueadas from public, anon, authenticated;
grant select on public.contas_bloqueadas to authenticated;
drop policy if exists cb_admin on public.contas_bloqueadas;
create policy cb_admin on public.contas_bloqueadas for select to authenticated using (public.is_admin());

-- Os dois já dividiram uma corrida? (só assim dá para denunciar ou bloquear)
create or replace function public.dividiram_corrida(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from corridas c where (c.passageiro_id = a and c.motorista_id = b) or (c.passageiro_id = b and c.motorista_id = a))
$$;
revoke all on function public.dividiram_corrida(uuid, uuid) from public, anon, authenticated;

create or replace function public.denunciar(p_contra uuid, p_corrida uuid, p_motivo text, p_texto text, p_bloquear boolean default false) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.uid() is null or p_contra = auth.uid() then raise exception 'Denúncia inválida'; end if;
  if not public.dividiram_corrida(auth.uid(), p_contra) then raise exception 'Só dá para denunciar quem esteve numa corrida com você'; end if;
  if (select count(*) from denuncias where de = auth.uid() and criado_em > now() - interval '1 day') >= 5 then
    raise exception 'Você já enviou várias denúncias hoje. Aguarde a análise.';
  end if;
  insert into denuncias (de, contra, corrida_id, motivo, texto)
  values (auth.uid(), p_contra, p_corrida, p_motivo, nullif(left(btrim(coalesce(p_texto, '')), 500), '')) returning id into v_id;
  if p_bloquear then
    insert into bloqueios (user_id, alvo_id) values (auth.uid(), p_contra) on conflict do nothing;
  end if;
  return v_id;
end $$;
revoke all on function public.denunciar(uuid, uuid, text, text, boolean) from public, anon, authenticated;
grant execute on function public.denunciar(uuid, uuid, text, text, boolean) to authenticated;

create or replace function public.bloquear_usuario(p_alvo uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or p_alvo = auth.uid() then raise exception 'Bloqueio inválido'; end if;
  if not public.dividiram_corrida(auth.uid(), p_alvo) then raise exception 'Só dá para bloquear quem esteve numa corrida com você'; end if;
  insert into bloqueios (user_id, alvo_id) values (auth.uid(), p_alvo) on conflict do nothing;
end $$;
revoke all on function public.bloquear_usuario(uuid) from public, anon, authenticated;
grant execute on function public.bloquear_usuario(uuid) to authenticated;

-- Corrida entre bloqueados não acontece; conta bloqueada pelo admin não chama corrida.
create or replace function public.corrida_bloqueios() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if exists (select 1 from contas_bloqueadas where id = new.passageiro_id) then raise exception 'Sua conta está bloqueada. Fale com o suporte.'; end if;
  elsif new.motorista_id is not null and new.motorista_id is distinct from old.motorista_id then
    if exists (select 1 from bloqueios b where (b.user_id = new.passageiro_id and b.alvo_id = new.motorista_id) or (b.user_id = new.motorista_id and b.alvo_id = new.passageiro_id))
       or exists (select 1 from contas_bloqueadas where id = new.motorista_id) then
      raise exception 'Essa corrida não está disponível para você.';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.corrida_bloqueios() from public, anon, authenticated;
drop trigger if exists trg_corrida_bloq_i on public.corridas;
create trigger trg_corrida_bloq_i before insert on public.corridas for each row execute function public.corrida_bloqueios();
drop trigger if exists trg_corrida_bloq_u on public.corridas;
create trigger trg_corrida_bloq_u before update of motorista_id on public.corridas for each row execute function public.corrida_bloqueios();

-- Admin: lista denúncias com nomes
create or replace function public.admin_denuncias(p_status text default 'aberta')
returns table (id uuid, criado_em timestamptz, status text, motivo text, texto text, resposta text, de_id uuid, de_nome text, contra_id uuid, contra_nome text, contra_role text, contra_bloqueado boolean, corrida_id uuid)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Somente administrador'; end if;
  return query
    select d.id, d.criado_em, d.status, d.motivo, d.texto, d.resposta, d.de, pf.nome, d.contra, pc.nome, pc.role::text,
           exists (select 1 from contas_bloqueadas cb where cb.id = d.contra), d.corrida_id
      from denuncias d join profiles pf on pf.id = d.de join profiles pc on pc.id = d.contra
     where p_status is null or d.status = p_status
     order by d.criado_em desc limit 100;
end $$;
revoke all on function public.admin_denuncias(text) from public, anon, authenticated;
grant execute on function public.admin_denuncias(text) to authenticated;

-- Admin: resolve a denúncia e, se quiser, bloqueia/desbloqueia a conta (não entra mais no app).
create or replace function public.admin_resolver_denuncia(p_id uuid, p_status text, p_resposta text, p_bloquear boolean default null) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_contra uuid;
begin
  if not public.is_admin() then raise exception 'Somente administrador'; end if;
  if p_status not in ('analisada', 'arquivada') then raise exception 'Status inválido'; end if;
  update denuncias set status = p_status, resposta = left(p_resposta, 500), resolvido_por = auth.uid(), resolvido_em = now()
   where id = p_id returning contra into v_contra;
  if v_contra is null then return false; end if;
  if p_bloquear is true then perform public.admin_bloquear_conta(v_contra, true, 'denúncia ' || p_id::text);
  elsif p_bloquear is false then perform public.admin_bloquear_conta(v_contra, false, null); end if;
  return true;
end $$;
revoke all on function public.admin_resolver_denuncia(uuid, text, text, boolean) from public, anon, authenticated;
grant execute on function public.admin_resolver_denuncia(uuid, text, text, boolean) to authenticated;

create or replace function public.admin_bloquear_conta(p_id uuid, p_bloquear boolean, p_motivo text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Somente administrador'; end if;
  if p_id = auth.uid() then raise exception 'Você não pode bloquear a si mesmo'; end if;
  if (select role from profiles where id = p_id) = 'admin' then raise exception 'Não dá para bloquear um administrador'; end if;
  if p_bloquear then
    insert into contas_bloqueadas (id, motivo, por) values (p_id, left(p_motivo, 300), auth.uid())
    on conflict (id) do update set motivo = excluded.motivo, por = excluded.por, criado_em = now();
    update auth.users set banned_until = 'infinity' where id = p_id;
    update motoristas set online = false, status = case when status = 'aprovado' then 'suspenso' else status end where id = p_id;
  else
    delete from contas_bloqueadas where id = p_id;
    update auth.users set banned_until = null where id = p_id;
  end if;
  insert into auditoria (quem, acao, alvo, detalhe) values (auth.uid(), case when p_bloquear then 'bloqueou conta' else 'desbloqueou conta' end, p_id::text, jsonb_build_object('motivo', p_motivo));
end $$;
revoke all on function public.admin_bloquear_conta(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.admin_bloquear_conta(uuid, boolean, text) to authenticated;

-- ====================================================================
-- 7) GANHOS DO MOTORISTA, META DIÁRIA E MAPA DE CALOR
-- ====================================================================
create table if not exists public.motoristas_meta (
  id uuid primary key references public.motoristas(id) on delete cascade,
  meta_diaria numeric(10, 2) not null default 0 check (meta_diaria between 0 and 5000)
);
alter table public.motoristas_meta enable row level security;
revoke all on public.motoristas_meta from public, anon, authenticated;

create or replace function public.definir_meta_diaria(p_valor numeric) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from motoristas where id = auth.uid()) then raise exception 'Somente motoristas'; end if;
  if p_valor is null or p_valor < 0 or p_valor > 5000 then raise exception 'Meta inválida'; end if;
  insert into motoristas_meta (id, meta_diaria) values (auth.uid(), p_valor)
  on conflict (id) do update set meta_diaria = excluded.meta_diaria;
end $$;
revoke all on function public.definir_meta_diaria(numeric) from public, anon, authenticated;
grant execute on function public.definir_meta_diaria(numeric) to authenticated;

create or replace function public.meus_ganhos() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_hoje date := (now() at time zone 'America/Sao_Paulo')::date; v_sem date; v_res jsonb;
begin
  if not exists (select 1 from motoristas where id = auth.uid()) then raise exception 'Somente motoristas'; end if;
  v_sem := v_hoje - ((extract(isodow from v_hoje)::int) - 1);   -- segunda-feira desta semana
  with f as (
    select (c.finalizada_em at time zone 'America/Sao_Paulo')::date as dia, c.preco
      from corridas c where c.motorista_id = auth.uid() and c.status = 'finalizada' and c.finalizada_em >= now() - interval '40 days'
  )
  select jsonb_build_object(
    'hoje', coalesce((select sum(preco) from f where dia = v_hoje), 0),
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

-- Onde estão os pedidos: quadradinhos de ~1 km com a quantidade de pedidos da última hora (sem dados de ninguém).
create or replace function public.demanda_agora(p_lat double precision, p_lng double precision)
returns table (lat double precision, lng double precision, pedidos int, abertos int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from motoristas where id = auth.uid() and status = 'aprovado') then raise exception 'Somente motoristas aprovados'; end if;
  if p_lat is null or p_lng is null then raise exception 'Local inválido'; end if;
  return query
    select (floor(c.origem_lat / 0.01) * 0.01 + 0.005)::double precision, (floor(c.origem_lng / 0.01) * 0.01 + 0.005)::double precision,
           count(*)::int, (count(*) filter (where c.status = 'buscando'))::int
      from corridas c
     where c.criado_em > now() - interval '60 minutes' and c.status <> 'cancelada'
       and public.haversine_km(p_lat, p_lng, c.origem_lat, c.origem_lng) <= 25
     group by 1, 2 order by 3 desc limit 30;
end $$;
revoke all on function public.demanda_agora(double precision, double precision) from public, anon, authenticated;
grant execute on function public.demanda_agora(double precision, double precision) to authenticated;

-- ====================================================================
-- 8) NÚMEROS DO PAINEL (admin)
-- ====================================================================
create or replace function public.admin_numeros(p_dias int default 14) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_d int := least(greatest(coalesce(p_dias, 14), 1), 90); v_hoje date := (now() at time zone 'America/Sao_Paulo')::date; v_res jsonb;
begin
  if not public.is_admin() then raise exception 'Somente administrador'; end if;
  with c as (
    select (criado_em at time zone 'America/Sao_Paulo') as t, status, preco, motorista_id from corridas
     where criado_em >= now() - make_interval(days => v_d + 1)
  )
  select jsonb_build_object(
    'por_dia', (select jsonb_agg(jsonb_build_object('dia', d::date,
        'corridas', (select count(*) from c where c.t::date = d::date),
        'finalizadas', (select count(*) from c where c.t::date = d::date and c.status = 'finalizada'),
        'faturamento', coalesce((select sum(preco) from c where c.t::date = d::date and c.status = 'finalizada'), 0)) order by d)
      from generate_series(v_hoje - (v_d - 1), v_hoje, interval '1 day') d),
    'por_hora', (select jsonb_agg(jsonb_build_object('hora', h, 'corridas', (select count(*) from c where extract(hour from c.t)::int = h)) order by h)
      from generate_series(0, 23) h),
    'top_motoristas', (select coalesce(jsonb_agg(x order by (x->>'faturamento')::numeric desc), '[]'::jsonb) from (
        select jsonb_build_object('nome', p.nome, 'corridas', count(*), 'faturamento', coalesce(sum(c.preco), 0), 'nota', m.nota_media) as x
          from c join motoristas m on m.id = c.motorista_id join profiles p on p.id = m.id
         where c.status = 'finalizada' group by p.nome, m.nota_media order by coalesce(sum(c.preco), 0) desc limit 10) q),
    'totais', jsonb_build_object(
      'corridas', (select count(*) from c), 'finalizadas', (select count(*) from c where status = 'finalizada'),
      'canceladas', (select count(*) from c where status = 'cancelada'),
      'faturamento', coalesce((select sum(preco) from c where status = 'finalizada'), 0),
      'motoristas_online', (select count(*) from motoristas where online and status = 'aprovado'),
      'denuncias_abertas', (select count(*) from denuncias where status = 'aberta'))
  ) into v_res;
  return v_res;
end $$;
revoke all on function public.admin_numeros(int) from public, anon, authenticated;
grant execute on function public.admin_numeros(int) to authenticated;
