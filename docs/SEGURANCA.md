# Segurança do Rush Corridas: o que está feito e o que VOCÊ precisa ligar

Segurança de verdade não é esconder o endereço. Qualquer código que roda no navegador (HTML e JavaScript) pode ser lido por quem abrir o F12, e isso não tem como impedir. Por isso o painel fica em `/tx9ggadmin/` só para não aparecer nas buscas e não ser chutado por robôs. **A proteção real está em três camadas**: o banco (quem pode ler e mudar o quê), o login do admin (senha mais código no celular) e a Cloudflare na frente (que pode esconder o painel até do F12).

## O que o código já faz

- Cada tabela tem regras de acesso (RLS). A chave `anon` do site só alcança o que as regras permitem. Funções do banco só são chamáveis por quem precisa (`supabase/v4.sql`).
- Preço, código de 4 dígitos e quem pode aceitar, iniciar ou finalizar a corrida são decididos no servidor. O navegador não consegue burlar.
- Ninguém muda o próprio papel, CPF, status de aprovação ou nota. Cadastro nunca vira admin.
- O login por CPF não consulta mais o banco, então não dá para descobrir se um CPF tem conta. Mensagens de erro de login são genéricas.
- Cadastro tem limite por IP (20 tentativas por hora) e limite total. Senha mínima de 8, sem senhas óbvias.
- Admin: código de 6 números do celular (2º fator), saída automática após 15 minutos parado, e registro de tudo que ele faz (tabela `auditoria`, que o app não consegue apagar nem editar).
- Fotos e documentos: limite de tamanho e só imagem ou PDF.
- Cabeçalhos do site (`site/_headers`): CSP (só carrega código dos endereços permitidos), HSTS, sem iframe, sem MIME sniffing, sem câmera, microfone ou pagamento.
- Preço automático com teto: mesmo que alguém inflacione os pedidos, o aumento nunca passa do teto que você definiu.

Os testes de segurança do banco foram rodados num PostgreSQL de verdade (simulando o Supabase) e passaram. Não substituem um teste de invasão feito por um profissional antes de crescer.

## O que você precisa fazer (nessa ordem)

### No Supabase
1. **Authentication > Sign In / Providers**: desligue **Allow new users to sign up**. O cadastro do app não usa essa porta (ele usa a função `cadastrar_conta`). Deixar ligada permite que robôs criem contas direto, sem o limite.
2. **Authentication > Sign In / Providers > Phone**: deixe desligado. **Email > Confirm email**: pode ficar desligado, pois o e-mail das contas é interno.
3. **Authentication > Multi-Factor**: confirme que **TOTP** está ativo.
4. **Authentication > Rate Limits**: deixe os padrões ou diminua o limite de logins por IP.
5. **Project Settings > API**: confira que você NUNCA colou a chave `service_role` no site. Se já colou, gere outra (Rotate).
6. Ative o 2º fator na **sua conta** do Supabase e da Cloudflare e do GitHub (Settings de cada um).
7. Rode no SQL Editor, nesta ordem: `v3.sql`, `v4.sql` (e `clima.sql` se quiser chuva automática: antes ative as extensões `pg_net` e `pg_cron` em Database > Extensions).

### Ligar o código do celular do admin
1. Entre em `/tx9ggadmin/`, vá em **Ajustes > Segurança do painel > Ativar código no celular** e leia o QR code com o Google Authenticator ou o Authy.
2. Saia e entre de novo para confirmar que pede o código.
3. **Só depois**, rode no SQL Editor: `update public.config_seguranca set exigir_mfa_admin = true;` A partir daí o banco só aceita ações de admin de quem entrou com o código. (Se algum dia perder o celular, rode `update public.config_seguranca set exigir_mfa_admin = false;` no SQL Editor para voltar a entrar e configurar um novo.)
4. Guarde a chave secreta que apareceu junto do QR code, num lugar seguro (papel no cofre, por exemplo).

### Na Cloudflare (esconde o painel até do F12)
1. **Zero Trust > Access > Applications > Add an application > Self-hosted.** Endereço: seu domínio e o caminho `/tx9ggadmin/*`. Regra: permitir só o seu e-mail (a Cloudflare manda um código por e-mail). É grátis até 50 pessoas. Depois disso, quem não for você nem recebe o HTML do painel.
2. **SSL/TLS**: modo **Full (strict)** e **Always Use HTTPS** ligado.
3. **Security > Bots**: ligue **Bot Fight Mode**.
4. **Security > WAF > Rate limiting rules**: crie uma regra para `/tx9ggadmin/*` e outra para o seu domínio do Supabase de login se quiser (no plano grátis cabe 1 regra: priorize o painel, 10 pedidos por minuto por IP).
5. **Security > Settings**: nível de segurança **Medium** ou mais.
6. Quando houver domínio próprio, ative **DNSSEC**.

### No GitHub
1. Deixe o repositório **privado**. Ative o **2º fator** na sua conta.
2. **Settings > Branches**: proteja a branch `main` (exigir pull request ou ao menos impedir apagar e forçar push).
3. **Settings > Code security**: ligue **Secret scanning** e **Dependabot alerts**.
4. Nunca coloque senha, chave `service_role` ou arquivos de cliente (CNH, selfie) no repositório.

### Rotina
- Semanal: olhe **Ajustes > Últimas ações no painel** e a aba Corridas. Algo estranho? Troque a senha do admin.
- Faça backup do banco (Supabase > Database > Backups; o plano grátis não guarda, então exporte pelo menos uma vez por semana com `pg_dump` ou pelo painel).
- Quando um motorista sair da empresa, suspenda no painel (as sessões dele deixam de funcionar para corridas).

## O que ainda NÃO está resolvido (seja honesto com você mesmo)

- **Bibliotecas de terceiros** (mapa, Supabase) carregam de CDNs. A CSP limita a quais, mas o ideal é baixar os arquivos para o próprio repositório (assim ninguém de fora pode trocá-los) e adicionar hashes de integridade.
- **Login por CPF e senha** pode sofrer tentativas de adivinhar a senha. O Supabase já limita por IP, e o bloqueio fino por conta (travar após X erros) ainda precisa de uma Edge Function.
- **Mapa, busca de endereço e rotas** usam serviços públicos gratuitos, sem garantia nenhuma. Troque por serviços pagos antes de ter volume.
- **LGPD**: você guarda CPF, telefone, CNH e fotos. Precisa de política de privacidade revisada por advogado, de um responsável para pedidos de titulares e de plano de resposta se houver vazamento (avisar usuários e a ANPD).
- **Pagamento**: o app não cobra, então não há dado de cartão aqui. Se um dia cobrar, use só um provedor homologado e não guarde cartão.
- Um **teste de invasão (pentest)** por profissional antes de lançar de verdade.
