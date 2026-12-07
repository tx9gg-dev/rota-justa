-- ===================== Clima automático (opcional) =====================
-- A cada 10 minutos o banco pergunta ao Open-Meteo (gratuito, sem chave; confira os termos para uso comercial)
-- se está chovendo em Jandaia do Sul e grava em clima_atual. O preço automático (v3.sql) lê isso.
-- ANTES: no Supabase, Database > Extensions, ative "pg_net" e "pg_cron". Depois rode este arquivo.
-- Se o clima ficar sem atualizar por 40 minutos, o preço ignora a chuva sozinho (nunca fica "preso" em chuva).

create table if not exists public.clima_req (
  id int primary key default 1 check (id = 1),
  req_id bigint
);
alter table public.clima_req enable row level security;
revoke all on public.clima_req from anon, authenticated;

create or replace function public.atualizar_clima() returns void
language plpgsql security definer set search_path = public, extensions, net as $$
declare v_req bigint; v_json jsonb; v_mm numeric;
begin
  -- 1) lê a resposta do pedido feito da última vez
  select req_id into v_req from clima_req where id = 1;
  if v_req is not null then
    select content::jsonb into v_json from net._http_response where id = v_req and status_code = 200;
    if v_json is not null and v_json #> '{current,precipitation}' is not null then
      v_mm := greatest(0, (v_json #>> '{current,precipitation}')::numeric);
      insert into clima_atual (id, mm, atualizado_em) values (1, v_mm, now())
      on conflict (id) do update set mm = excluded.mm, atualizado_em = excluded.atualizado_em;
    end if;
  end if;
  -- 2) faz o pedido seguinte (a resposta chega em segundos e é lida na próxima rodada)
  select net.http_get(url := 'https://api.open-meteo.com/v1/forecast?latitude=-23.60&longitude=-51.6458&current=precipitation&timezone=America%2FSao_Paulo') into v_req;
  insert into clima_req (id, req_id) values (1, v_req)
  on conflict (id) do update set req_id = excluded.req_id;
end $$;
revoke all on function public.atualizar_clima() from public, anon, authenticated;

select cron.unschedule('clima-rota-justa') where exists (select 1 from cron.job where jobname = 'clima-rota-justa');
select cron.schedule('clima-rota-justa', '*/10 * * * *', 'select public.atualizar_clima()');
