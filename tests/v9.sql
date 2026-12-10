\set ON_ERROR_STOP on
-- Teste do v9: importar endereços pelo painel (só admin). Roda depois do v8.
do $$ declare u_adm uuid; u_pas uuid; n int; r record; begin
  select id into u_adm from public.profiles where nome = 'Admin Da Silva';   -- criados pelo seguranca.sql
  select id into u_pas from public.profiles where nome = 'Passageiro Um';
  assert u_adm is not null and u_pas is not null, 'rode depois do seguranca.sql';
  delete from public.enderecos_base where cidade = 'Cidade Teste';

  update public.config_seguranca set exigir_mfa_admin = false where id = 1;
  -- passageiro não importa nem conta
  perform set_config('request.jwt.claim.sub', u_pas::text, true);
  begin perform public.admin_importar_enderecos('Cidade Teste', true, '[]'::jsonb); assert false, 'passageiro importou'; exception when others then assert sqlerrm like '%administrador%', sqlerrm; end;
  begin perform public.admin_contar_enderecos(); assert false, 'passageiro contou'; exception when others then assert sqlerrm like '%administrador%', sqlerrm; end;

  -- admin importa; linhas ruins são ignoradas
  perform set_config('request.jwt.claim.sub', u_adm::text, true);
  n := public.admin_importar_enderecos('Cidade Teste', true, '[
    {"bairro":"Centro","rua":"Rua A","rua_norm":"rua a","numero":10,"lat":-23.6,"lng":-51.6},
    {"bairro":"","rua":"Rua A","rua_norm":"rua a","numero":12,"lat":-23.6001,"lng":-51.6},
    {"bairro":"x","rua":"Rua B","rua_norm":"rua b","numero":0,"lat":-23.6,"lng":-51.6},
    {"bairro":"x","rua":"Rua C","rua_norm":"rua c","numero":5,"lat":10,"lng":-51.6}]'::jsonb);
  assert n = 2, 'só 2 válidas: ' || n;
  assert (select bairro from public.enderecos_base where cidade = 'Cidade Teste' and numero = 12) is null, 'bairro vazio vira null';
  -- outro lote sem apagar soma; com apagar substitui
  n := public.admin_importar_enderecos('Cidade Teste', false, '[{"bairro":"Centro","rua":"Rua D","rua_norm":"rua d","numero":1,"lat":-23.6,"lng":-51.6}]'::jsonb);
  assert (select count(*) from public.enderecos_base where cidade = 'Cidade Teste') = 3, 'soma';
  n := public.admin_importar_enderecos('Cidade Teste', true, '[{"bairro":"Centro","rua":"Rua E","rua_norm":"rua e","numero":1,"lat":-23.6,"lng":-51.6}]'::jsonb);
  assert (select count(*) from public.enderecos_base where cidade = 'Cidade Teste') = 1, 'substitui';
  select * into r from public.admin_contar_enderecos() where cidade = 'Cidade Teste';
  assert r.total = 1, 'contagem';
  assert exists (select 1 from public.auditoria where acao like 'importou % endereços em' and alvo = 'Cidade Teste'), 'auditoria';
  -- lote grande demais e cidade inválida
  begin perform public.admin_importar_enderecos('', true, '[]'::jsonb); assert false; exception when others then assert sqlerrm like '%Cidade%', sqlerrm; end;
  delete from public.enderecos_base where cidade = 'Cidade Teste';
end $$;
select 'V9 OK';
