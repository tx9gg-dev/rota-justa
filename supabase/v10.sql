-- v11: exclusão de conta pelo próprio usuário (exigência da Google Play e da LGPD).
-- Rode DEPOIS do v9.sql. Pode rodar mais de uma vez.
--
-- O que faz: apaga os dados pessoais (CPF, celular, e-mail, contato de emergência, documentos, favoritos, avisos, foto),
-- troca o nome por "Conta excluída", impede novo login e libera o CPF para um novo cadastro.
-- As corridas antigas ficam, sem nome (histórico financeiro e de segurança), como diz a Política de Privacidade.

create or replace function public.excluir_minha_conta() returns boolean
language plpgsql security definer set search_path = public, extensions, auth as $$
declare v uuid := auth.uid();
begin
  if v is null then raise exception 'Entre na conta primeiro.'; end if;
  if public.is_admin() then raise exception 'Conta de administrador não pode ser excluída por aqui.'; end if;
  if exists (select 1 from public.corridas where (passageiro_id = v or motorista_id = v)
             and status in ('buscando', 'aceita', 'chegou', 'em_andamento')) then
    raise exception 'Termine ou cancele a corrida em andamento antes de excluir a conta.';
  end if;

  perform set_config('app.bypass', '1', true);
  -- dados pessoais
  delete from public.dados_privados where id = v;
  delete from public.motoristas_docs where id = v;
  delete from public.locais_favoritos where user_id = v;
  delete from public.push_subs where user_id = v;
  delete from public.bloqueios where user_id = v;
  delete from public.motoristas_meta where id = v;
  update public.motoristas set status = 'suspenso', online = false, lat = null, lng = null,
         placa = 'EXC' || left(replace(v::text, '-', ''), 12), veiculo_modelo = 'Excluído', veiculo_cor = '-'
   where id = v;
  update public.profiles set nome = 'Conta excluída', foto_url = null where id = v;
  insert into public.contas_bloqueadas (id, motivo) values (v, 'Conta excluída pelo próprio usuário') on conflict (id) do nothing;

  -- arquivos enviados (documentos e foto), se o armazenamento existir
  if to_regclass('storage.objects') is not null then
    execute 'delete from storage.objects where bucket_id in (''documentos'', ''fotos'') and (storage.foldername(name))[1] = $1' using v::text;
  end if;

  -- login: troca o e-mail, a senha, e derruba as sessões
  update auth.users set email = 'excluida-' || replace(v::text, '-', '') || '@excluida.invalid',
         encrypted_password = crypt(gen_random_uuid()::text, gen_salt('bf')), updated_at = now() where id = v;
  begin
    execute 'update auth.users set banned_until = ''infinity'' where id = $1' using v;
  exception when undefined_column then null;
  end;
  delete from auth.sessions where user_id = v;

  insert into public.auditoria (quem, acao, alvo) values (v, 'excluiu a própria conta', v::text);
  return true;
end $$;
revoke all on function public.excluir_minha_conta() from public, anon, authenticated;
grant execute on function public.excluir_minha_conta() to authenticated;
