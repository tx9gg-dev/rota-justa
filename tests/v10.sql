\set ON_ERROR_STOP on
-- Teste do v10: excluir a própria conta. Roda depois do seguranca.sql (usa as contas criadas lá).
do $$ declare u uuid; adm uuid; n int; begin
  select id into u from public.profiles where nome = 'Passageiro Dois';
  select id into adm from public.profiles where nome = 'Admin Da Silva';
  assert u is not null and adm is not null, 'rode depois do seguranca.sql';
  update public.config_seguranca set exigir_mfa_admin = false where id = 1;

  -- sem login
  perform set_config('request.jwt.claim.sub', '', true);
  begin perform public.excluir_minha_conta(); assert false, 'sem login'; exception when others then assert sqlerrm like '%Entre na conta%', sqlerrm; end;
  -- admin não
  perform set_config('request.jwt.claim.sub', adm::text, true);
  begin perform public.excluir_minha_conta(); assert false, 'admin'; exception when others then assert sqlerrm like '%administrador%', sqlerrm; end;

  -- passageiro com dados pessoais
  perform set_config('request.jwt.claim.sub', u::text, true);
  insert into public.locais_favoritos (user_id, rotulo, nome, lat, lng) values (u, 'Casa', 'Rua X, 1', -23.6, -51.6) on conflict do nothing;
  assert exists (select 1 from public.dados_privados where id = u), 'tinha dados';
  assert public.excluir_minha_conta() = true;
  assert not exists (select 1 from public.dados_privados where id = u), 'dados apagados';
  assert not exists (select 1 from public.locais_favoritos where user_id = u), 'favoritos apagados';
  assert (select nome from public.profiles where id = u) = 'Conta excluída', 'nome';
  assert (select email from auth.users where id = u) like 'excluida-%@excluida.invalid', 'email trocado';
  assert exists (select 1 from public.contas_bloqueadas where id = u), 'bloqueada';
  assert exists (select 1 from public.auditoria where acao = 'excluiu a própria conta' and alvo = u::text), 'auditoria';
end $$;
select 'V10 OK';
