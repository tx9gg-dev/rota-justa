-- v10.6: importar os endereços do IBGE pela aba "Endereços" do painel admin (sem terminal).
-- Rode DEPOIS do v8.sql. Pode rodar mais de uma vez.

-- Só administrador. Troca todos os endereços de uma cidade (p_apagar = true no primeiro lote) e insere até 5000 linhas por chamada.
create or replace function public.admin_importar_enderecos(p_cidade text, p_apagar boolean, p_linhas jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.is_admin() then raise exception 'Somente administrador'; end if;
  p_cidade := btrim(coalesce(p_cidade, ''));
  if length(p_cidade) < 2 or length(p_cidade) > 60 then raise exception 'Cidade inválida'; end if;
  if jsonb_typeof(p_linhas) <> 'array' or jsonb_array_length(p_linhas) > 5000 then raise exception 'Lote inválido (máximo 5000 linhas)'; end if;
  if p_apagar then delete from public.enderecos_base where cidade = p_cidade; end if;
  insert into public.enderecos_base (cidade, bairro, rua, rua_norm, numero, lat, lng)
    select p_cidade, nullif(left(x.bairro, 80), ''), left(x.rua, 120), left(x.rua_norm, 120), x.numero, x.lat, x.lng
    from jsonb_to_recordset(p_linhas) as x(bairro text, rua text, rua_norm text, numero integer, lat double precision, lng double precision)
    where x.rua is not null and x.rua_norm is not null and x.numero between 1 and 99999
      and x.lat between -35 and 6 and x.lng between -75 and -30;
  get diagnostics n = row_count;
  insert into public.auditoria (quem, acao, alvo) values (auth.uid(), 'importou ' || n || ' endereços em', p_cidade);
  return n;
end $$;
revoke all on function public.admin_importar_enderecos(text, boolean, jsonb) from public, anon, authenticated;
grant execute on function public.admin_importar_enderecos(text, boolean, jsonb) to authenticated;

-- Quantos endereços há por cidade (para a aba mostrar o que já foi importado).
create or replace function public.admin_contar_enderecos()
returns table (cidade text, total bigint) language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Somente administrador'; end if;
  return query select b.cidade, count(*) from public.enderecos_base b group by b.cidade order by b.cidade;
end $$;
revoke all on function public.admin_contar_enderecos() from public, anon, authenticated;
grant execute on function public.admin_contar_enderecos() to authenticated;
