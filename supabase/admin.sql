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
