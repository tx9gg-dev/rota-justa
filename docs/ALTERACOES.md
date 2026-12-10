# Tudo que já foi feito no Rota Justa (para trocar de chat sem perder nada)

## Instalação e login (primeiras conversas)
- Guia de instalação: Supabase + GitHub + Cloudflare Pages (https://rota-justa.pages.dev).
- Login por CPF + senha (sem e-mail real); cadastro por função `cadastrar_conta`; cliente só vê o app do passageiro, motorista tem página própria.
- Painel admin (aprovar motoristas, tarifas, ajustes); conta admin que também usa os dois apps; correção de erros de permissão, "conta é de passageiro/motorista" e limite de cadastro.
- Motorista aceita corrida: mensagem correta quando outro aceitou ou quando é a própria conta.

## v2 (visual e uso)
- Temas/cores em Ajustes do admin, logo nova, ícone e imagem de compartilhamento (WhatsApp/aba).
- Tela inicial sem lista de cidades: duas abas "Embarque" e "Para onde"; busca de lugares com resultados numerados no mapa; mapa grátis com pontos de referência; preços por cidade.

## v3 / v4 / clima (feitos pela outra conversa — não mexer)
- Preço automático por regras (noite, sexta/sábado, chuva, demanda), teto de 15%, R$ 12,00 até 1,5 km e R$ 2,50/km depois, centavos de 10 em 10, editável em Admin > Ajustes. Preço travado e reconfirmação se mudar.
- Segurança: admin em /tx9ggadmin com código no celular (MFA) e saída por inatividade, auditoria, cadastro com limite por IP, login sem revelar CPF, cabeçalhos CSP/HSTS, banco fechado por padrão.
- Correções de endereço (Mandaguari / Vila Operária), botão de mapa escuro 🌙.

## v5 (esta atualização)
- **Carros online no mapa**: o passageiro vê os motoristas online perto (carrinhos novos, bonitos, em movimento suave) e o aviso "N motoristas online perto de você" (início, confirmar e buscando).
- **Motorista a caminho**: tempo estimado de chegada em minutos, distância, lugar aproximado do motorista, linha da rota até o passageiro e carro que anda animado, virando para a direção certa. Durante a viagem mostra o tempo até o destino.
- **Navegação dentro do app para o motorista** (sem abrir o Google Maps): faixa de manobra no topo, distância até a curva, tempo e km restantes, voz em português (liga/desliga), mapa que segue o carro, botão Seguir, recálculo se sair da rota. O link do Google Maps só aparece se a rota falhar.
- **Ajustes do passageiro** (⚙️ na tela inicial): lugares favoritos (Casa, Trabalho e outros; salvar por busca, localização atual, embarque ou mapa; até 10), mapa escuro, mostrar/ocultar carros, sons, pagamento padrão, perfil, termos, sair. Favoritos e destinos recentes aparecem em "Para onde".
- **Ajustes do motorista** (no perfil): voz da navegação, som de nova corrida, mapa escuro.
- Correção: com corrida em andamento, ao reabrir o app o GPS do motorista não ligava; agora liga.
- Banco: `supabase/v5.sql` (função `motoristas_proximos`, tabela `locais_favoritos` com RLS e limite). Testado num PostgreSQL real.

## v5.1
- Tema escuro agora vale para o **app inteiro** (telas, cartões, campos, botões), não só o mapa. Liga no 🌙 do mapa ou em Ajustes ("Tema escuro"); lembra a escolha; funciona nos apps do passageiro, motorista e demais páginas.
- Mapa escuro com ruas bem mais visíveis (ruas, prédios, água e textos clareados em cima do estilo do OpenFreeMap).
- `supabase/migrar-cpf.sql`: contas antigas (e-mail real) passam a entrar por CPF + mesma senha.
- v5.2: tela inicial do passageiro mais compacta (aviso "N online" ao lado do nome, sem a lista de Recentes, favoritos com espaço certo abaixo da busca e Casa primeiro); o aviso de motoristas online aparece logo ao entrar.

## v6
- **Notificações push** (passageiro e motorista): nova corrida perto, motorista aceitou/chegou, corrida iniciada/finalizada/cancelada, mensagem do chat. Ver docs/PUSH.md.
- **Chat só texto** na corrida (respostas rápidas, não lidas, limite contra spam). Sem ligação.
- **Compartilhar viagem**: link /viagem/#token, sem login, mostra mapa ao vivo, motorista e placa; some ao fim da corrida.
- **Placa em destaque** + foto/carro do motorista na tela do passageiro.
- **Corrida para outra pessoa** (nome de quem vai).
- **Denúncia e bloqueio**: passageiro/motorista denuncia e bloqueia; admin analisa na aba Denúncias e pode bloquear/desbloquear a conta.
- **Ganhos do motorista** (hoje, semana, mês, meta diária) e **mapa de calor** de pedidos.
- **Painel Números** no admin: corridas por dia, horário de pico, motoristas mais ativos.
- Percurso some no mapa conforme o motorista passa; seletor de estilo de mapa em Ajustes.
- Banco: `supabase/v6.sql` (testado em PostgreSQL real: SEGURANCA OK, V5 OK, V6 OK). Não testado em celular/Supabase reais.
- v6.1: tela inicial limpa (sem abas, sem Centro automático; embarque = Minha localização, busca grande, mapa).
- v6.2: acabamento visual premium (sombras, cantos, degradês, tipografia).

## v10.2 (teste: tela de início, painel arrastável, mapa escuro mais claro)
- **Mapa escuro mais claro**: fundo, ruas, prédios, água, parques e textos clareados um pouco (estilo vetorial e mapa de imagens de reserva). Só mudou `clarearEscuro` em `site/shared/map.js` e dois valores no `style.css`.
- **Nova tela de início do passageiro (teste, estilo app de corrida)**: depois do login abre a tela com 3 abas embaixo — **Início** (botão grande "Para onde vamos?", seus lugares, cartões, últimas corridas com "Pedir de novo"), **Corridas** (lista completa e recibo) e **Conta** (perfil, ajustes, tema escuro, sair). O pedido de corrida continua sendo a tela de antes; ela ganhou o botão "‹ Início".
- **Reversível**: em Ajustes (ou Conta) o botão "Nova tela de início (teste)" liga/desliga. Desligado, o app abre direto na tela de pedido, como na v10.1. Para sair do teste de vez, troque `hub: true` por `hub: false` em `PREF_PADRAO` (`site/passageiro/app.js`).
- **Painel arrastável**: segure a barrinha do topo do painel e puxe para baixo — o painel desce e deixa só o campo de Embarque aparecendo (mais mapa); puxe para cima ou toque na barrinha para abrir. Escrever num campo abre sozinho. Vale para pedido, preço e corrida.
- Testes: `tests/hub-folha.mjs` (novo), `tests/smoke.mjs` e mock atualizados.
- Pendente: testar o arrastar com o dedo em celular real (iOS e Android) e ver o mapa escuro com tiles de verdade.

## v10.3 (correções: mapa escuro, nome no tema escuro, arrastar do mapa)
- **Nome "Rota Justa" no tema escuro**: ficava branco sobre etiqueta branca. Agora a etiqueta é escura no tema escuro (vale também no app do motorista). Teste `tests/hub-folha.mjs` (C) confere o contraste.
- **Mapa escuro** (`site/shared/mapa-escuro.js`, novo): fundo cinza-esverdeado igual ao do app escuro e **ruas bem claras** (rua comum com contraste > 4:1 e avenidas > 7:1 sobre o fundo), nomes de ruas mais nítidos. As cores agora são aplicadas ao carregar o estilo e de novo no primeiro quadro desenhado, para não falhar em celular lento. Teste: `tests/unit-mapa-escuro.mjs`. Mapa de imagens de reserva também ficou mais nítido.
- **Mapa "querendo sair da tela" ao arrastar rápido**: a animação nova é só do painel de baixo (barrinha); o mapa não tem animação própria. Reduzi a inércia do arrasto do mapa (para logo em vez de deslizar longe), limitei o mapa à área do Brasil (não foge para o vazio) e desliguei o "puxão" de rolagem da página (`overscroll-behavior`).
- Pendente: confirmar em celular real se o arrasto rápido do mapa ficou bom (ajuste fino em `inertiaMaxSpeed`/`inertiaDeceleration` no `map.js`) e ver as ruas no mapa escuro com tiles de verdade.

## v10.4 (telas de corrida, motorista, primeiro uso e preços)
- **Passageiro, corrida**: cartão do motorista com foto, carro e **placa grande no padrão Mercosul**; tempo de chegada grande com barra de progresso e horário previsto; código de embarque em dígitos; botões alinhados (Chat, Compartilhar, Cancelar); telas de fim de corrida redesenhadas. Aviso (som + vibração) quando o motorista chega.
- **Motorista**: cartão de pedido com **preço grande**, trilho Embarque → Destino e botão "Aceitar" grande (altura mínima 56 px); botões grandes em cheguei/iniciar/finalizar; selos de situação. Correção: "Hoje R$ NaN" quando o servidor não manda o total do dia.
- **Mapa sem internet**: aviso amigável com botão "Tentar de novo" (antes aparecia uma caixa seca).
- **Introdução de 3 telas** na primeira vez (`site/shared/intro.js`, guarda `rj-intro`).
- **Detalhes**: texto grande (passageiro e motorista), vibração liga/desliga, som de aviso.
- **Preços (banco: `supabase/v7.sql`, rode depois do v6)**:
  - Entre cidades ~20% mais barato: Cambira 38→30, Marumbi 40→32, Mandaguari 45→36, Apucarana 48→38, Bom Sucesso 55→44, Maringá 95→76, Londrina 150→120; km extra 2,20→2,00 (Londrina 2,50→2,20). Só muda tarifa que ainda esteja com o valor antigo (a que você editou no painel fica).
  - Chuva: +25% (fraca), +30% (forte), +27% (marcada à mão). Corrida curta de R$ 12 vai para ~R$ 15–16. Teto de aumento 15%→30% (se ainda estava em 15). Entre cidades o aumento automático fica em no máximo 15%.
  - `site/shared/pricing.js`, `supabase/schema.sql` e o teste `tests/unit.mjs` seguem os mesmos valores.
- Testes: `tests/hub-folha.mjs` (A–F), `smoke.mjs`, `unit.mjs`, `unit-mapa-escuro.mjs`, `admin-smoke.mjs` passam. **Não testado**: celular real, Supabase real, tiles reais, SQL do v7 (sem `psql` aqui).

## v10.5 (achar a casa pelo número)
- **Base de endereços com número (IBGE/CNEFE)**: nova tabela fechada `enderecos_base` e função `buscar_endereco` (`supabase/v8.sql`). Casa exata aparece como endereço normal; casa que não está na base é **estimada entre as vizinhas** (mesmo lado da rua) e marcada "posição aproximada".
- **App**: a busca de destino (e da rua dentro da cidade) consulta a base e junta com o OpenStreetMap: número exato do OpenStreetMap primeiro, depois a base do IBGE, depois o resto. Se a base falhar ou estiver vazia, funciona como antes.
- **Ajustar ponto**: quando o endereço é aproximado (ou sem número), a tela do preço destaca "Conferir e ajustar o ponto no mapa"; o mapa abre em cima do endereço com zoom de rua e **mantém o endereço digitado** (antes virava "Ponto marcado no mapa"). Cancelar volta para o preço.
- **Script** `scripts/importar-cnefe.mjs` gera o CSV de cada cidade a partir do arquivo do IBGE; passo a passo em `docs/ENDERECOS.md`.
- **Mapa**: o estilo já era o vetorial gratuito mais detalhado (OpenFreeMap "Liberty"); não mudou.
- Testes: `tests/v8.sql` (rodado em PostgreSQL 16 real junto com a suíte de segurança, v5, v6), `tests/unit.mjs` (separar rua/número, juntar fontes, script), `tests/hub-folha.mjs` G. Também corrigido `tests/seguranca.sql` (Maringá centro = 76 desde o v7).
- **Não testado**: o CSV real do IBGE (sem acesso ao site daqui), celular real, Supabase real.
- Pendente para você: rodar `v7.sql` e `v8.sql`, baixar o CSV do IBGE e importar as cidades (docs/ENDERECOS.md).

## v10.6 (importar endereços pelo painel, sem terminal)
- **Aba "Endereços" no painel admin**: escolhe a cidade, envia o ZIP do IBGE (sem descompactar), o navegador lê, filtra as casas com número e manda para o banco em lotes. Mostra quanto já foi importado por cidade. Avisa se o ZIP for de outra cidade ou tiver colunas desconhecidas.
- `supabase/v9.sql`: `admin_importar_enderecos` e `admin_contar_enderecos` (só administrador, com auditoria).
- `site/shared/cnefe.js`: leitor de ZIP/CSV do IBGE (sem biblioteca), usado pelo painel e pelo script de terminal (que ficou opcional).
- Testes: `tests/v9.sql` (Postgres 16), `tests/admin-smoke.mjs` (ZIP de exemplo `tests/cnefe-exemplo.zip`), `tests/unit.mjs`.
- `docs/ENDERECOS.md` reescrito para o passo a passo sem terminal.

## v10.7 (busca mais limpa)
- Digitou **rua + número** e o endereço foi achado (OpenStreetMap ou base do IBGE): a lista mostra **só esse endereço** (no máximo 3, se a mesma rua existir em mais de uma cidade). Antes aparecia também outras ruas, escolas e lugares parecidos. Se só houver posição aproximada, mostra só as aproximadas. Sem número, ou sem achar o endereço, a lista continua com várias opções.
- Teste: `tests/unit.mjs` (final).

## v11.0 (visual profissional, ícones próprios e preparo para a Play Store)
- **Ícones próprios (SVG)** no lugar de todos os emojis, em passageiro, motorista, intro, chat e mapa: casa, maleta, pino, sino, estrela, escudo, relógio, etc., com traço uniforme e a cor do tema (`site/shared/icones.js`). Setas de navegação, estrelas de avaliação e botão de emergência (SOS) também ficaram desenhados.
- Menu "Conta": ícones em quadradinhos, "Sair" em destaque vermelho; barra inferior com ícones que acendem na aba ativa.
- **Excluir minha conta** (exigência da Google Play e da LGPD): tela de confirmação nos dois apps + `supabase/v10.sql` (apaga CPF, celular, e-mail, foto, documentos, favoritos; mantém corridas sem nome; bloqueia novo login) + página pública `site/excluir-conta/`.
- **Play Store**: `docs/PLAY-STORE.md` (custos, exigências, passo a passo, rascunho de segurança de dados), `extras/play-store/` (ícone 512, imagem de destaque 1024x500, modelo de assetlinks), manifests com `id` e categorias.
- Testes: `tests/v10.sql` (PostgreSQL 16), `tests/hub-folha.mjs` H (excluir conta), smoke/unit ajustados.
- **Pendente (você):** rodar `v10.sql`; preencher [COLCHETES] da Política, Termos e página de exclusão; domínio definitivo; conta de desenvolvedor; tirar capturas de tela reais.

## v11.1 (revisão de segurança, correções e lançamento)
**Rode no Supabase (SQL Editor), depois do v10.sql: `supabase/v11.sql`.** Pode rodar mais de uma vez.

### Segurança (revisão completa do banco e do código)
Conferido em PostgreSQL 16: todas as tabelas com RLS, nenhuma função aberta ao público além das necessárias (login, preço, link de viagem), todas as funções "definer" com `search_path` fixo, nenhum dado de usuário escrito em HTML sem escape (e o CSP bloqueia scripts inline). O que foi encontrado e corrigido:
- **Código de início da corrida** (4 dígitos): um motorista mal-intencionado podia testar os 10.000 números. Agora são **5 erros no máximo** por motorista; outro motorista que aceitar a corrida começa do zero.
- **Veículo travado:** depois de aprovado, o motorista não troca mais placa, modelo, cor e ano sozinho (só o administrador). Antes dava para aprovar um carro e dirigir outro.
- **Avisos no celular (push):** só aceita endereços dos serviços oficiais (Google, Firefox, Apple, Windows). Antes qualquer endereço https era aceito e o servidor poderia ser usado para "bater" em outros sites.
- **Corridas esquecidas:** pedido sem resposta há 30 min some da fila dos motoristas (antes ficava para sempre e ocupava as 20 vagas da lista); corrida aceita e abandonada por 3 h é cancelada; "em andamento" esquecida por 10 h é encerrada. Sem isso, um celular que morria no meio da corrida deixava passageiro e motorista presos.

### Painel admin
- **Ajustes > "Zerar dados de teste":** apaga todas as corridas, mensagens do chat, links de viagem e (se marcar) denúncias; volta o placar e a nota dos motoristas a zero. Mantém contas, documentos, tarifas e configurações. Exige digitar ZERAR e confirmar; fica na auditoria. **Use uma vez, antes de abrir para o público.**

### Play Store
- **Ícone próprio do app Motorista** (azul-marinho com volante), para não confundir com o do passageiro.
- `extras/play-store/`: textos prontos das duas fichas (`ficha-passageiro.md`, `ficha-motorista.md`), imagem de destaque e ícone 512 de cada app, modelos de `twa-manifest` (Bubblewrap) e do `assetlinks.json`.

### Testes
`tests/v11.sql` (PostgreSQL 16: limite de tentativas, veículo travado, zerar, push, corridas esquecidas, RLS), `tests/admin-smoke.mjs` (zerar dados), suíte completa.

### Anotado para depois (risco baixo, não mexi)
- A senha do aviso push (`PUSH_SEGREDO`) é comparada sem tempo constante: aceitável, mas pode trocar por comparação segura.
- Cada motorista pode "finalizar" uma corrida logo depois de iniciar e aumentar o contador de corridas dele. O contador só aparece no perfil; vale monitorar no painel.

## v11.2 (embarque vazio, você escolhe)
- **O embarque não vem mais preenchido** com "Minha localização" ou outro endereço. A tela mostra "De onde você sai?" e você escolhe: **Casa, Trabalho ou outro favorito**, digitar o endereço, marcar no mapa ou tocar em "Usar minha localização".
- Se você escolher o **destino primeiro**, o app pede o embarque e, assim que você escolhe, segue direto para o preço (o destino não se perde). Vale também para "pedir de novo" do histórico.
- Depois de cada corrida, o embarque volta a ficar vazio.
- O app **não pede mais a localização do celular ao abrir**: só pede quando você toca em "Usar minha localização" (melhor para a privacidade e para a análise da Play Store).
- Sem SQL novo (continua o `v11.sql` da v11.1). Testes: `smoke`, `hub-folha` (bloco I novo).

## v12.0 (visual Rota Justa, selo, gorjeta, menos texto)
- **Rodar no Supabase (nesta ordem, depois do v11):** `supabase/v12.sql` (coluna `gorjeta`, função `dar_gorjeta`, `meus_ganhos` com gorjetas). Não rodar o `schema.sql` de novo.
- **Mapa "Rota Justa"** (novo estilo padrão, grátis, em cima do OpenFreeMap): fundo cinza-claro quente, ruas lavanda, casinhas bege, parques verdes, água azul-clara, textos azul-ardósia e lugares coloridos por tipo. Arquivo `site/shared/mapa-rota.js`. Os outros estilos continuam em Ajustes. **Não foi visto com os mapas de verdade** (o ambiente de teste não acessa o servidor de mapas): confira no celular e, se algo ficar estranho, as cores estão todas no topo do arquivo.
- **Selo de motorista verificado** (escudo) ao lado do nome, para motorista aprovado pelo admin. Aparece para o passageiro e no perfil do próprio motorista.
- **Gorjeta opcional** (R$ 2, 5 ou 10): o passageiro escolhe na tela final; o app não cobra nada, o passageiro paga ao motorista junto com a corrida. O motorista recebe aviso e vê "+ R$ x gorjeta" no histórico e o total de gorjetas da semana nos ganhos (fora do total das corridas).
- **Mensagens de erro amigáveis** (`msgAmigavel`): sem conexão, sessão acabou, sem permissão, demorou, dado repetido, app atualizando.
- **Menos texto na tela**: removidos avisos e explicações da tela final, dos ganhos, da tela de espera e dos Ajustes.
- **Animações suaves**: carrinho andando na tela de espera do passageiro, pedido novo do motorista que entra deslizando e sai ao recusar, botões que respondem ao toque. Tudo respeita "reduzir movimento" do celular.
- **Motorista mais ágil**: botão "Recusar" (o pedido continua para os outros motoristas, que já recebem ao mesmo tempo); tela fica acesa enquanto está online; ao voltar para o app confere pedidos na hora; aviso no celular de corrida nova vibra forte e fica na tela até tocar (precisa dos Avisos ativados em Ajustes do motorista).
- Testes: smoke (selo e gorjeta), unit-erros, unit-mapa-rota, `tests/v12.sql` na seguranca.sh.
- Não testado: celular real, Supabase de verdade, mapa com os mapas reais, push no Android.

## v12.1 (motorista: painel recolhível e carro visível)
- **Corrigido:** no app do motorista o painel branco ficava na frente do carro no mapa. Agora (1) o painel tem a **barrinha** para puxar para baixo (ou tocar): recolhido, só ficam à mostra o tempo/distância e os botões Voz/Seguir; (2) ao seguir o carro, o mapa **centraliza o carro na parte livre** (entre a faixa de manobra e o painel), com o painel aberto ou recolhido; (3) pedido novo abre o painel sozinho. Código novo em `site/shared/folha.js` (o app do passageiro continua com o dele, sem mudança).
- Pendente: ver com o dedo no celular real (o teste automático só confere o toque na barrinha e a posição do painel).

## v12.2 (busca de rua e aba Endereços)
- **Busca sem número:** digitar "Ramiro da Silva Rocha" mostrava antes "Rua Capitão Francisco da Rocha" (só tinha "Rocha" em comum, mas estava mais perto). Agora a lista ordena primeiro por **quanto do nome digitado casa** (todas as palavras > metade > pouco) e só depois por distância. Digitando pela metade também funciona. Com número, já funcionava e continua igual.
- **Aba Endereços (admin):** a contagem recarrega toda vez que abre a aba, mostra também cidades que estão no banco e não estão na lista, e o erro "Somente administrador" agora explica a causa provável (login sem confirmar o código do celular/MFA).
- Se aparecer "Somente administrador" com você logado como admin, rode no SQL Editor: `select exigir_mfa_admin from public.config_seguranca;` e `select id, role from public.profiles where role = 'admin';`. Se `exigir_mfa_admin` for true, ative o código do celular na aba Ajustes do painel e entre de novo (ou, só para testar, `update public.config_seguranca set exigir_mfa_admin = false where id = 1;`).

## v12.3 (carro mais ao vivo)
- O motorista envia a posição a cada ~2 s durante a corrida (parado e online, a cada 5 s) e o GPS usa leitura mais fresca.
- No passageiro, o carro desliza durante o mesmo tempo que levou entre duas posições recebidas: movimento contínuo, sem pulo e sem parada. O tempo real do Supabase já era usado; o "plano B" de conferir a cada 5 s continua.
- Custo no plano grátis do Supabase: mais mensagens em tempo real (uma por 2 s por corrida ativa). Para poucas corridas simultâneas cabe folgado; acompanhe o uso no painel do Supabase.
- Aviso com o app fechado: depende de o motorista ativar os Avisos e de tirar o app da economia de bateria do celular (Configurações > Apps > navegador/app > Bateria > Sem restrição). No iPhone só funciona com o app instalado na tela inicial. O app empacotado da Play Store ajuda, mas não elimina isso.

## v13.0 (Rush Corridas: nome, logo, Ajustes enxutos, caixas do app, início com mais coisas)
- **Rodar no Supabase:** `supabase/v13.sql` (nome padrão "Rush Corridas", a função de teste de aviso e as novas tarifas). Rode só ele. Depois, no painel admin, confira o campo "Nome que aparece no app".
- **Novo nome e logo:** Rush Corridas (passageiro) e Rush Motorista. Logo novo (um "R" em itálico com ponto de localização e linhas de vento) em todos os ícones, na tela de entrada, no compartilhamento (WhatsApp) e na Play Store. Gerador em `extras/gerar-icones/gerar.mjs`. Ficam como estavam por dentro (para não quebrar nada): o domínio `rota-justa.pages.dev`, o e-mail interno do login por CPF (`@cpf.rotajusta.app`) e as chaves do aparelho.
- **Marca em destaque:** as telas de entrada (passageiro e motorista) mostram o logo grande, o "RUSH" em itálico e "CORRIDAS"/"MOTORISTA" em coral, com animação suave de entrada.
- **Novas tarifas (valor base):** Cambira 30, Marumbi 35, Mandaguari 35, Apucarana 40, Bom Sucesso 45, Maringá 80, Londrina 120. O `v13.sql` sobrescreve a base dessas 7 cidades no banco; os valores também mudaram nos padrões do app e em `schema.sql`.
- **Arquivos:** tudo dentro de `site/` (suba a pasta inteira) mais rodar `supabase/v13.sql`.
- **Ajustes enxutos (passageiro):** saíram "Nova tela de início", "Texto grande" e "Pagamento padrão" (o cliente escolhe na hora). O mapa tem 3 estilos: Rush, Detalhado e Satélite. Ficam: tema escuro, vibração, carros online no mapa, sons, avisos e favoritos. No motorista saiu o "Texto grande" e as explicações pequenas.
- **Tela de início sempre nova** (a antiga foi retirada). Mais coisas, estilo Uber: atalhos Casa/Trabalho, "Explorar" (outras cidades com tarifa, convidar amigos pelo menu de compartilhar do celular, ajuda por WhatsApp se o número estiver nas configurações do admin), selos "Preço fechado" e "Verificados" e últimas corridas com "Pedir de novo".
- **Menos texto** nas telas de preço, destino, confirmação, mapa e conta.
- **Tudo dentro do app, sem janelas do navegador:** o "Cancelar esta corrida?" (e todas as outras confirmações, inclusive no painel admin e a nova senha) agora é uma caixa do próprio app. Saíram os links para o Google Maps (passageiro e motorista; se a rota não carregar, aparece "Tentar de novo").
- **Som de pedido:** trocado o toque de telefone por três bipes agudos rápidos (e vibração). Em celular com som travado aparece o botão "Tocar para ativar o som".
- **Teste de som e aviso:** em Ajustes (passageiro e motorista), "Testar som e aviso" toca o som e manda um aviso de verdade pelo servidor, e diz em português onde está o problema (servidor de avisos não ligado, aparelho não inscrito, pg_net ausente). Se aparecer "servidor não configurado", siga `docs/PUSH.md`: é o motivo mais comum de não chegar notificação.
- Testes: smoke (incluindo cancelar com caixa do app), hub-folha (ajustes enxutos), admin-smoke, unit.
- Não testado: celular real, Supabase real, mapa com os mapas reais, push no Android, logo no aparelho.
