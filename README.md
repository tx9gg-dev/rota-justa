# Rota Justa

## Atualização v2 (login por CPF, ajustes, nova tela do passageiro)

Depois de enviar os arquivos novos ao GitHub, rode **uma vez** no Supabase (SQL Editor) o arquivo `supabase/v2.sql`.
Ele cria: o cadastro sem e-mail (`cadastrar_conta`), a tabela de ajustes (`config_app`), a redefinição de senha pelo admin e as métricas por cidade.

- **Endereços:** passageiro em `/` (a tela inicial). Motorista em `/motorista/` (sem link público, passe só para quem for dirigir). Admin em `/tx9ggadmin/`.
- **Login:** CPF + senha, sem e-mail. Quem esquecer a senha fala com você; no admin, aba **Usuários**, toque em **Redefinir senha**.
- **Ajustes:** no admin, aba **Ajustes**: tema de cores, cores próprias, nome do app, WhatsApp de suporte e aviso na tela do passageiro.
- **Logo e compartilhamento:** arquivos em `site/icons/`. A imagem do WhatsApp usa o endereço `https://rota-justa.pages.dev`; se você trocar de domínio, troque esse endereço nas linhas `og:` e `twitter:` dos `index.html`.
- **Mapa:** CARTO Voyager (nomes de ruas, mercados, praças). Gratuito para começar; com muito movimento, use um provedor com conta própria (MapTiler, Mapbox).


Aplicativo de corridas para Jandaia do Sul (PR) e região. Começa como **site** (funciona no celular, iPhone e Android) e depois vira **app** nas lojas.

```
site/
  index.html         app do passageiro (raiz do site)
  passageiro/        app do passageiro (cadastro e login por CPF, cidade -> rua, corrida)
  motorista/         app do motorista (cadastro, documentos, cláusulas, corridas)
  shared/            código usado pelos dois (preço, CPF, mapa, busca de endereço)
  termos/            termos e cláusulas em HTML (gerados de docs/)
  tx9ggadmin/        painel do administrador (aprovar motoristas, corridas, tarifas)
  senha/             “esqueci minha senha”
supabase/schema.sql  banco de dados, segurança (RLS) e funções
docs/                cláusulas do motorista, termos do passageiro, privacidade (editáveis)
tests/               testes (preço, CPF e telas)
```

Passageiro e motorista ficam em **pastas separadas**, cada um com a sua tela e o seu código. O que é comum (preço, CPF, mapa) fica em `shared/`.

## Atualização v5 (navegação e favoritos)

**v8:** tema escuro no app inteiro (Perfil > Aparência), nova tela de corrida com tempo de chegada e carro animado, login e app do motorista redesenhados, carrinhos por perto e mapa do Google opcional (veja `docs/MAPA-GOOGLE.md`). Testes: `node tests/unit*.mjs` e, com Playwright, `smoke`, `home-visual`, `corrida`, `mapa-google`, `admin-smoke`.

A versão v5 adiciona módulos gratuitos de apoio à navegação GPS no próprio app, animação interpolada dos marcadores de veículos, preferências locais, voz pt-BR quando disponível e favoritos de endereços. Para ativar a sincronização dos favoritos entre dispositivos, execute `supabase/v5.sql` no SQL Editor **depois de v4.sql**. O fallback local funciona por usuário e aparelho quando a migração ainda não foi aplicada.

Os módulos de navegação calculam distância, rumo, projeção sobre a rota e distância restante; a orientação curva-a-curva depende de uma geometria de rota fornecida pelo serviço de rotas e de integração com a tela do motorista. A voz usa a síntese nativa do navegador; o bloqueio de tela depende do suporte do dispositivo.

## 1. Banco de dados (Supabase)

1. Crie uma conta em supabase.com e um projeto novo (região **South America (São Paulo)**).
2. Abra **SQL Editor > New query**, cole o conteúdo de `supabase/schema.sql` e clique em **Run**. Rode uma vez só.
3. Em **Project Settings > API**, copie o **Project URL** e a chave **anon public**.
4. Abra `site/shared/config.js` e cole os dois valores. **Nunca** coloque a chave `service_role` aí.
5. Em **Authentication > URL Configuration**, ponha o endereço do seu site (veja o passo 3) em *Site URL*. Para testar sem e-mail de confirmação, desligue *Confirm email* em Authentication > Providers > Email (ligue de volta antes de lançar).
6. Ative o tempo real: **Database > Replication** deve listar `corridas` e `motoristas` (o `schema.sql` já faz isso).

**Virar administrador** (rode no SQL Editor, trocando o e-mail):

```sql
-- O banco trava mudança de papel feita fora de um admin, então desligue a trava só por um instante:
alter table public.profiles disable trigger trg_protege_profile;
update public.profiles set role = 'admin'
where id = (select id from auth.users where lower(email) = lower('seu@email.com'));
alter table public.profiles enable trigger trg_protege_profile;
```

**Aprovar um motorista** (depois de conferir os documentos em Storage > documentos):

```sql
update public.motoristas set status = 'aprovado', aprovado_em = now() where placa = 'ABC1D23';
```

**Ajustar tarifas:** Table Editor > `tarifas_cidades`. Cada cidade tem `base` (cobre até `raio_km` do centro) e `km_extra` (cobrado por km acima do raio). Os valores que vêm prontos são exemplos.

**Ordem dos arquivos SQL** (cada um em New query > Run; todos podem rodar de novo sem estragar nada): `schema.sql`, `admin.sql`, `v3.sql`, `v4.sql`, `v5.sql`, `v6.sql`. Se você já rodou o `schema.sql` antes, rode só os que faltam. O `v6.sql` (novo) liga os carrinhos por perto e o rumo do carro; sem ele o app funciona, só não mostra os carrinhos.
- `v3.sql`: **preço automático**. Dentro da cidade o preço é R$ 8 + R$ 2,00 por km (mínimo R$ 12). O servidor ajusta sozinho por noite, fim de semana à noite, chuva e quantidade de pedidos, sempre dentro do **teto** (padrão +20%) e do desconto máximo (padrão −8%) que você define em Ajustes. O passageiro vê o motivo e só paga o que viu.
- `v4.sql`: **segurança** (veja `docs/SEGURANCA.md`, que também diz o que você precisa ligar no Supabase e na Cloudflare).
- `clima.sql` (opcional): chuva automática pelo Open-Meteo, a cada 10 minutos.

**O painel de administração fica em `/tx9ggadmin/`** (não aparece em buscas). Para virar admin, crie a conta pelo site e rode o comando abaixo no SQL Editor. Depois ative o código do celular (`docs/SEGURANCA.md`).

## 2. GitHub

```bash
cd rota-justa
git remote add origin https://github.com/SEU-USUARIO/rota-justa.git
git branch -M main
git push -u origin main
```

Crie o repositório vazio no GitHub antes (sem README). Deixe **privado** enquanto o projeto estiver em desenvolvimento.

## 3. Cloudflare Pages

1. No painel da Cloudflare: **Workers & Pages > Create > Pages > Connect to Git** e escolha o repositório.
2. **Build command:** deixe vazio. **Build output directory:** `site`.
3. Clique em **Save and Deploy**. O site fica em `https://SEU-PROJETO.pages.dev`.
4. Cada `git push` publica de novo, sozinho.
5. Domínio próprio: Pages > Custom domains. Depois de ter o endereço final, volte ao Supabase (passo 1.5) e atualize a *Site URL*.

Tudo roda sem build. Se um dia você quiser subdomínios separados, crie dois projetos Pages, um com o diretório `site/passageiro` e outro com `site/motorista`, e copie `shared/` para dentro de cada um.

## 4. Do site para o app (iPhone e Android)

Quando o site estiver estável, ele vira app com **Capacitor** (empacota o mesmo código). O que muda:

- **GPS em segundo plano** para o motorista (plugin de geolocalização em segundo plano).
- **Notificações push** para o motorista saber de um pedido com o app fechado.
- **Conta de desenvolvedor:** Apple (cerca de US$ 99 por ano) e Google Play (cerca de US$ 25, uma vez). Confirme os valores atuais nos sites deles.
- A Apple revisa o app e costuma pedir uma conta de teste e uma página de privacidade (já temos o texto em `docs/PRIVACIDADE.md`).

## Som e avisos

- **Motorista:** quando chega um pedido, toca um toque de chamada que repete a cada 3 segundos (e vibra, se o celular permitir) até ele **aceitar** ou tocar em **Agora não**. O sininho 🔔 no painel silencia.
- **Passageiro:** toca um aviso curto quando o motorista aceita e quando ele chega.
- Os sons são gerados no navegador (`site/shared/som.js`), sem arquivo de áudio.
- **Limite do navegador:** o som só toca depois do primeiro toque na tela (o botão de ficar online já serve) e **só com o app aberto**. Com a tela bloqueada ou o app fechado, só notificação push resolve, e ela vem na fase do app de loja.

## 5. Antes de abrir para o público

- [ ] **Advogado** revisa `docs/` (cláusulas do motorista, termos, privacidade) e preenche os trechos entre `[COLCHETES]`. Depois rode `python3 scripts/md2html.py` e faça commit.
- [ ] Conferir com a **prefeitura de Jandaia do Sul** se há lei municipal sobre transporte por aplicativo e se a plataforma precisa de credenciamento. Abrir o **CNPJ**.
- [ ] Trocar o servidor de **mapa** (`MAP_STYLE` e `TILE_URL`) por MapTiler ou Mapbox com chave própria. O da Esri e o da OpenStreetMap servem só para testar (o CARTO gratuito parou de funcionar sem chave).
- [ ] Trocar a **busca de endereço e rotas** (Nominatim, Photon, OSRM públicos) por um serviço pago, chamado por uma Edge Function do Supabase. Os públicos limitam o uso.
- [ ] Seguir **todo** o `docs/SEGURANCA.md` (desligar signup aberto, código do admin, Cloudflare Access no painel, 2º fator nas contas).
- [ ] Ligar a **confirmação de e-mail** e configurar um remetente de e-mail próprio no Supabase.
- [ ] Conferir o nome **Rota Justa** no **INPI** (busca de marcas, classes de transporte e tecnologia), no **registro.br** (domínio) e nas lojas de aplicativos. Só assim você sabe se está livre.
- [ ] Escolher e documentar o **modelo de receita** (cláusula 8 do motorista).
- [ ] Teste real com 3 ou 4 dos seus motoristas, com celulares diferentes.

## Próximas etapas ainda necessárias antes de produção

- Trocar OSRM público por serviço contratado/Edge Function com limites e monitoramento.
- Implementar rastreamento GPS nativo em segundo plano via Capacitor; a PWA não garante localização com o app suspenso/encerrado.
- Configurar push notifications, teste real com aparelhos Android/iOS e teste E2E visual com Playwright.
- Validar Supabase de produção, RLS, permissões de localização e fluxo de privacidade/consentimento.
- Tema do mapa já tem modo claro/escuro; assistente de IA e troca de veículo pelo motorista permanecem fora do escopo desta versão.

## Testes

```bash
node tests/unit.mjs                                     # CPF e preço, só precisa do Node
NODE_PATH=$(npm root -g) node tests/smoke.mjs           # telas, com Supabase falso (precisa de Playwright)
```

Esses testes **não** falam com um Supabase de verdade. O primeiro teste de ponta a ponta com o banco real precisa ser feito por você depois do passo 1.

## Segurança em resumo

Leia `docs/SEGURANCA.md`: lá está o que já foi feito e o que você precisa ligar (Supabase, Cloudflare, GitHub).


- Cada tabela tem RLS ligado. A chave `anon` no site só alcança o que as políticas permitem.
- CPF, telefone, CNH e documentos ficam em tabelas separadas, visíveis só ao dono e ao admin. O parceiro da corrida vê nome, foto, nota e o carro.
- O **preço, o código de 4 dígitos e quem pode aceitar, iniciar ou finalizar** são decididos no servidor (funções SQL). O navegador não consegue burlar.
- Ninguém muda o próprio papel, CPF, status de aprovação ou nota.


### v5.1 — Favoritos conectados ao passageiro

- A tela inicial do passageiro lista os endereços favoritos salvos.
- Na confirmação da corrida, é possível salvar o destino como Casa, Trabalho ou outro favorito nomeado.
- Favoritos podem ser selecionados como destino e excluídos.
- Quando a tabela/RPC da migração ainda não estiver disponível, o módulo usa armazenamento local por usuário; após aplicar `supabase/v5.sql`, os favoritos passam a sincronizar pela conta.
- Teste adicional: `node tests/favoritos.mjs`.

## v6.0 — navegação integrada e experiência

- **Motorista:** navegação dentro do aplicativo com rota de carro, instrução de próxima manobra, nome da via, distância da manobra, estimativa de tempo, centralização do mapa, orientação por voz pt-BR e tentativa de recálculo quando o GPS detecta afastamento da rota.
- **GPS:** enquanto o motorista está online, o app acompanha a posição pelo `watchPosition` e publica coordenadas periodicamente para o passageiro acompanhar o veículo. O marcador do passageiro é interpolado e usa o rumo informado pelo GPS quando disponível.
- **Passageiro e motorista:** preferências locais para avisos sonoros, voz, vibração, manter a tela ativa e anúncios automáticos de navegação, conforme o suporte do navegador.
- **Visual:** hierarquia de mapa e cartões, painel de navegação escuro de alto contraste, superfícies mais limpas, estados e controles refinados. A identidade usa a paleta própria Rota Justa; não copia marca ou interface de terceiros.
- **Favoritos:** permanece integrado no passageiro, com Casa, Trabalho e outros endereços.

### Limites técnicos importantes da v6

A navegação usa o serviço público OSRM para obter rotas e instruções, além de GPS do navegador. O serviço público não oferece SLA e pode limitar requisições; antes de abrir ao público, migre o cálculo de rotas para um provedor contratado e/ou Edge Function. A geolocalização e o Wake Lock exigem HTTPS, permissão e suporte do aparelho. Uma PWA em navegador não garante rastreamento GPS contínuo com tela bloqueada, navegador suspenso ou app encerrado; para isso será necessário empacotar com Capacitor e implementar geolocalização em segundo plano nativa, com consentimento explícito e política de privacidade. Voz depende das vozes instaladas no dispositivo.

### Testes v6

```bash
node --experimental-default-type=module tests/nav-runtime.mjs
```

Os testes automatizados verificam o parser de rota, instruções e avanço de etapas com resposta simulada. Eles não substituem teste em rua com GPS real, nem confirmam disponibilidade do serviço OSRM ou sincronização com um projeto Supabase de produção.
