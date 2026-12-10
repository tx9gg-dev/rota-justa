-- v13: novo nome do app (Rush Corridas). Pode rodar mais de uma vez.
alter table public.config_app alter column nome set default 'Rush Corridas';
update public.config_app set nome = 'Rush Corridas' where id = 1 and nome in ('Rota Justa', 'Rush');

-- Teste de aviso: manda um aviso de teste para o próprio aparelho e diz, em código, onde está o problema.
create table if not exists public.push_teste (user_id uuid primary key, ultimo timestamptz not null default now());
alter table public.push_teste enable row level security;
revoke all on public.push_teste from public, anon, authenticated;

create or replace function public.testar_aviso() returns text
language plpgsql security definer set search_path = public as $$
declare c config_push%rowtype; v_uid uuid := auth.uid(); v_ult timestamptz;
begin
  if v_uid is null then raise exception 'Entre na sua conta primeiro.'; end if;
  select ultimo into v_ult from push_teste where user_id = v_uid;
  if v_ult is not null and v_ult > now() - interval '15 seconds' then return 'muito-rapido'; end if;
  insert into push_teste (user_id, ultimo) values (v_uid, now()) on conflict (user_id) do update set ultimo = now();
  select * into c from config_push where id = 1;
  if not found or not c.ativo or c.url is null or c.segredo is null then return 'servidor-nao-configurado'; end if;
  if not exists (select 1 from push_subs where user_id = v_uid) then return 'sem-aparelho'; end if;
  if to_regproc('net.http_post') is null then return 'sem-pg-net'; end if;
  perform public.notificar(v_uid, 'Teste de aviso', 'Se você viu isto, os avisos estão funcionando.', '/', 'teste');
  return 'enviado';
end $$;
revoke all on function public.testar_aviso() from public, anon;
grant execute on function public.testar_aviso() to authenticated;

-- Tarifas entre cidades (valor fechado até o raio de cada cidade). Troca os valores de todas, mesmo as já editadas.
update public.tarifas_cidades t set base = n.base
from (values ('Cambira', 30), ('Marumbi', 35), ('Mandaguari', 35), ('Apucarana', 40), ('Bom Sucesso', 45), ('Maringá', 80), ('Londrina', 120)) as n(cidade, base)
where t.cidade = n.cidade;
