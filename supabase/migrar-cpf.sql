-- Contas antigas (criadas com e-mail real) passam a entrar por CPF + a mesma senha.
-- Seguro de repetir. Rode no SQL Editor do Supabase. Não troca senha nem papel.
do $$
declare r record; novo text; n int := 0;
begin
  for r in
    select u.id, u.email, d.cpf
      from auth.users u join public.dados_privados d on d.id = u.id
     where d.cpf ~ '^[0-9]{11}$' and u.email is distinct from d.cpf || '@cpf.rotajusta.app'
  loop
    novo := r.cpf || '@cpf.rotajusta.app';
    if exists (select 1 from auth.users where email = novo and id <> r.id) then
      raise notice 'CPF % já usado por outra conta; pulei %', r.cpf, r.email; continue;
    end if;
    update auth.users set email = novo, email_confirmed_at = coalesce(email_confirmed_at, now()),
           raw_user_meta_data = coalesce(raw_user_meta_data,'{}'::jsonb) || jsonb_build_object('email', novo, 'email_verified', true)
     where id = r.id;
    update auth.identities set identity_data = identity_data || jsonb_build_object('email', novo), provider_id = novo
     where user_id = r.id and provider = 'email';
    n := n + 1;
    raise notice 'ok: % -> CPF %', r.email, r.cpf;
  end loop;
  raise notice 'contas migradas: %', n;
end $$;

-- conferência: deve listar todas as contas com e-mail terminando em @cpf.rotajusta.app
select u.email, p.role, p.nome from auth.users u join public.profiles p on p.id = u.id order by p.role;
