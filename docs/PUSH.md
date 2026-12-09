# Notificações push — passo a passo (uma vez só)

1. Supabase > Database > Extensions: ligue **pg_net**.
2. Rode no SQL Editor, nesta ordem: schema, admin, v3, v4, (clima), v5, (migrar-cpf se tiver contas antigas), **v6**.
3. Supabase > Edge Functions > criar função `enviar-push`, colando `supabase/functions/enviar-push/index.ts`. Deixe **Verify JWT DESLIGADO**.
4. Edge Functions > Secrets, crie: `VAPID_PUBLIC` (a mesma de site/shared/config.js), `VAPID_PRIVATE`, `VAPID_SUBJECT` (mailto:seu-email), `PUSH_SEGREDO`.
5. No SQL Editor:
   `update public.config_push set url='https://lwowiatxtljqnnajhuux.supabase.co/functions/v1/enviar-push', segredo='<PUSH_SEGREDO>', ativo=true where id=1;`
6. iPhone: o app precisa estar na Tela de Início (Compartilhar > Adicionar à Tela de Início) para receber push.

NUNCA coloque a chave privada nem o PUSH_SEGREDO no GitHub ou no zip.
