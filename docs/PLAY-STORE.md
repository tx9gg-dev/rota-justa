# Publicar o Rota Justa na Google Play

O app é um site instalável (PWA). Para a Play Store ele vira um app Android do tipo **TWA** (Trusted Web Activity): uma "casca" que abre o seu site em tela cheia, sem barra de endereço. Você não precisa reescrever nada.

São **dois apps** na loja: **Passageiro** (`/`) e **Motorista** (`/motorista/`). Cada um tem a sua ficha e o seu pacote.

## 1. Custos e exigências (conferidas no site da Google em 09/12/2026)
- **Taxa única de US$ 25** (não é anual) para a conta de desenvolvedor. Em reais depende do dólar do dia e do IOF do cartão; faça a conta com a cotação do dia. Cartão de crédito no seu nome (não vale pré-pago). [Fonte](https://support.google.com/googleplay/android-developer/answer/6112435)
- A Google pode pedir **documento de identidade e cartão no seu nome**; precisa ter 18 anos ou mais, e instalar o app **Play Console** no celular Android para confirmar que você tem um aparelho.
- **Conta pessoal nova:** antes de publicar, é preciso um **teste fechado com pelo menos 12 testadores durante 14 dias seguidos**, e depois pedir "acesso à produção" (resposta em até uns 7 dias). [Fonte](https://support.google.com/googleplay/android-developer/answer/14151465) Conta de empresa (CNPJ) segue regras de verificação diferentes.
- Ferramentas para gerar o app: grátis (PWABuilder ou Bubblewrap). Domínio próprio: recomendado antes de publicar (veja o item 6).

**Linha do tempo realista:** 1 a 2 dias para criar a conta e a ficha; 14 dias de teste fechado; cerca de 1 semana de análise. Total: cerca de 3 a 4 semanas até estar público. Comece o teste fechado o quanto antes.

## 2. O que precisa estar pronto no app (marque)
- [ ] **Política de Privacidade** sem colchetes: troque [RAZÃO SOCIAL], [CNPJ], [E-MAIL], [DEFINIR PRAZOS] em `site/termos/privacidade.html` e tire o aviso "Modelo de partida". **Revisão de advogado/LGPD recomendada.** A Google exige o link público.
- [ ] Mesma coisa nos Termos (`site/termos/passageiro.html` e `motorista.html`).
- [ ] Página de **exclusão de conta**: `site/excluir-conta/index.html` (troque [E-MAIL DO SUPORTE]). O app já tem "Excluir minha conta" (rode `supabase/v10.sql`). A Google exige as duas coisas para apps com cadastro.
- [ ] Domínio definitivo no ar, com HTTPS (a Play Store e o `assetlinks.json` amarram o app ao domínio; trocar depois dá trabalho).
- [ ] Supabase: Site URL e Redirect URLs com o domínio novo.
- [ ] Contas de teste para a análise da Google (veja o item 5).

## 3. Passo a passo
1. **Conta de desenvolvedor:** play.google.com/console, "criar conta", escolha **pessoal** (ou organização, se tiver CNPJ), pague, verifique identidade e o aparelho.
2. **Gerar o app Android** de cada um (Passageiro e Motorista), o jeito mais fácil sem instalar nada:
   - Abra **pwabuilder.com**, cole o endereço do site (`https://SEUSITE/` e depois `https://SEUSITE/motorista/`), clique em "Package for stores" > **Android**.
   - Nome do pacote sugerido: `br.com.SEUSITE.rotajusta` e `br.com.SEUSITE.rotajusta.motorista`. **Guarde para sempre** o arquivo de assinatura (keystore) e a senha que ele gerar.
   - Baixe o arquivo **.aab** (é o formato que a Play aceita).
   - Se preferir o Bubblewrap, já deixei `extras/play-store/twa-manifest.passageiro.modelo.json` e `twa-manifest.motorista.modelo.json` (troque SEU-DOMINIO e o pacote). A localização do celular já vem ligada no app.
   - Alternativa para quem prefere terminal: Bubblewrap (`npm i -g @bubblewrap/cli`, `bubblewrap init --manifest https://SEUSITE/manifest.webmanifest`, `bubblewrap build`). [Guia oficial](https://developer.chrome.com/docs/android/trusted-web-activity/quick-start)
3. **Criar o app no Play Console** (um para cada), enviar o .aab no **teste fechado**, convidar os **12 testadores** (amigos, motoristas parceiros: eles precisam aceitar o convite e ficar 14 dias). Dica: peça 15 a 20 pessoas, porque alguns desistem.
4. **Digital Asset Links** (para o app abrir sem barra do navegador): no Play Console, em **Integridade do app > Assinatura de apps**, copie o **SHA-256** do certificado de assinatura. Crie `site/.well-known/assetlinks.json` a partir de `extras/play-store/assetlinks.modelo.json` (troque o nome do pacote e o SHA-256; use o do Play, e também o do upload se usar PWABuilder), publique, e teste abrindo `https://SEUSITE/.well-known/assetlinks.json` no navegador. Sem isso, o app abre com a barra de endereço do Chrome.
5. **Ficha da loja** (para cada app): os textos prontos estão em `extras/play-store/ficha-passageiro.md` e `ficha-motorista.md` (revise cada frase). Itens: nome, descrição curta e longa, ícone 512x512 e **imagem de destaque 1024x500** (em `extras/play-store/`, um par para cada app: `...-passageiro` e `...-motorista`), **capturas de tela** (mínimo 2, tire do celular com o app funcionando), categoria (Mapas e navegação ou Viagens), e-mail de contato, link da política de privacidade.
6. Preencher: **Segurança dos dados** (item 4 abaixo), **classificação de conteúdo** (questionário; para este app tende a sair "Livre"/12+ com localização e interação entre usuários), **público-alvo: 18 anos ou mais**, anúncios: não, **acesso ao app** (item 5).
7. Depois dos 14 dias: **solicitar acesso à produção**, esperar a análise e publicar.

## 4. "Segurança dos dados" (rascunho das respostas)
Confirme cada item com a sua Política de Privacidade final.
- **Coleta dados?** Sim. **Compartilha com terceiros?** Os dados vão para o prestador de hospedagem/banco (Supabase) e, para o endereço digitado, para serviços de mapa/busca (OpenStreetMap/OSRM/Photon). Confirme no modelo atual da Google se isso conta como "compartilhamento" ou como "prestador de serviço".
- **Dados coletados:** nome, e-mail, celular, CPF (identificador governamental), **localização precisa** (para achar o motorista e a corrida), fotos (perfil e documentos do motorista), histórico de corridas e mensagens do chat, identificadores do aparelho para avisos (push).
- **Criptografados em trânsito:** sim (HTTPS). **O usuário pode pedir exclusão:** sim (no app e pela página de exclusão).
- **Localização em segundo plano:** o app usa localização só com ele aberto (web). Não declare "em segundo plano".

## 5. Acesso do revisor da Google
A Google testa o app. Em "Acesso ao app" informe **uma conta de passageiro e uma de motorista de teste** (criadas por você, com motorista já aprovado no painel) e explique em uma frase como pedir e aceitar uma corrida. Sem isso, a análise costuma rejeitar. Dica: deixe um motorista de teste online no dia da análise.

## 6. Pontos de atenção
- **Domínio:** use o definitivo (não o "orçabancada"). Trocar o domínio depois de publicado exige novo `assetlinks.json` e nova versão do app.
- **Pagamento:** o app não cobra nada, o passageiro paga o motorista direto (Pix, cartão ou dinheiro). Isso evita a regra de pagamentos da Play, mas mantenha escrito na ficha.
- **Avisos no celular (push):** em TWA funcionam pelo Chrome do aparelho. Teste num Android real antes de enviar.
- **Regras de transporte da sua cidade:** cheque com um contador/advogado a regularização de motoristas parceiros e do serviço (não é exigência da Google, mas é risco do negócio).
- **iPhone:** a Apple exige conta paga anual (US$ 99) e outro caminho; por enquanto o iPhone usa o site instalável (Safari > Compartilhar > Adicionar à Tela de Início).
- Sempre que mudar o site, **não precisa** subir nova versão na Play: o app abre o site ao vivo. Só atualize o app se mudar o pacote, ícone ou nome.
