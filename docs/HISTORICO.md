# Histórico completo – Rota Justa (cole isto num chat novo)

## Produto
App de corrida estilo Uber (passageiro "Rota Justa", motorista "Rota Justa Motorista"). Site estático (GitHub + Cloudflare Pages + Supabase), depois app de loja (Capacitor). Preço travado e mostrado antes; pagamento sempre direto ao motorista (Pix/débito/crédito/dinheiro); app nunca cobra.

## Feito
1. Base: apps separados (passageiro/motorista), login por CPF+senha, cláusulas e documentos do motorista, atalhos de cidade com tarifa que sobe com a distância ao centro, toque de chamada, painel admin.
2. Mapas: Leaflet + OSM, vetorial OpenFreeMap por cima, opção de mapa escuro (localStorage `rj-mapa`).
3. Preço: cidade com tarifa fixa; corrida local R$ 12,00 até 1,5 km + R$ 2,50/km (arredonda 10 centavos), editável no admin; correção da cidade vizinha (R$ 53).
4. Preço automático: noite +4, fim de semana à noite +4, chuva +5/+10, demanda +4/+8/+12, calmo −5, com teto (`teto_pct` 15%); passageiro paga o que viu (tolerância R$ 0,50).
5. Segurança: admin em `/tx9ggadmin`, RLS, RPCs SECURITY DEFINER, MFA admin, auditoria, limite de cadastro por IP, CSP em `_headers`, logout por inatividade (15 min), testes em Postgres real.
6. Endereço: parou de usar "suburb" do OSM (tudo virava "Vila Operária").
7. v6.1: carros no mapa, tempo de chegada, carro animado até o passageiro, favoritos (Casa/Trabalho/outros), navegação própria do motorista com voz.
8. v7 (esta): redesign do app do passageiro — uma tela só, uma caixa "Para onde vamos?", embarque automático com "trocar", Casa/Trabalho + recentes, preço como bilhete escuro com "Como chegamos nesse valor", pagamento em segmentos, único botão coral. Ícones SVG (`shared/icones.js`), sem caixa-alta, sem emoji.

## Pendências do Tiago
SQL no Supabase (v3, v4, v5); desativar cadastro aberto; MFA admin e depois `exigir_mfa_admin=true`; Cloudflare Access em `/tx9ggadmin/*`; trocar serviços gratuitos de mapa/busca por pagos antes de escalar; advogado (cláusulas/LGPD); checar nome no INPI/registro.br; Capacitor para GPS em segundo plano e push.


## v8 (08/12/2026)
- **Mapa do Google (opcional):** `GOOGLE_MAPS_KEY` + `MAPA_PROVEDOR` em config.js; Map Tiles API sob o Leaflet, com volta automática ao mapa padrão. Guia: docs/MAPA-GOOGLE.md. Rotas agora têm um segundo servidor (routing.openstreetmap.de) se o primeiro cair.
- **Tema escuro no app inteiro:** Automático (segue o celular), Claro ou Escuro, em Perfil > Aparência (passageiro e motorista) e no botão do mapa. Cores calculadas em `tema.js` com contraste conferido (WCAG) para todos os temas do admin. CSS migrado para variáveis (`--card`, `--on`, `--al-bg`...).
- **Passageiro, corrida em andamento (nova tela):** etapas (A caminho / No embarque / Em viagem), tempo e distância ao vivo, barra de progresso, horário previsto de chegada, cartão do motorista com placa grande, código, rota no mapa do carro até você (e depois até o destino) que encurta conforme ele anda, aviso "chegando", Compartilhar viagem e Emergência.
- **Carro animado de verdade:** `animar.js` reescrito: anda no ritmo em que chegam as posições, segue as esquinas da rota, gira devagar pelo lado curto.
- **Carrinhos por perto** na tela inicial (+ "N motoristas por perto"): `supabase/v6.sql` cria `motoristas_proximos` (sem id real, posição aproximada, só online e fresco) e as colunas `rumo`/`vel_kmh`. Sem o v6.sql o app segue normal, sem os carrinhos.
- **Login/cadastro redesenhados** (passageiro e motorista): `auth-ui.js`, olho para mostrar a senha.
- **Motorista redesenhado:** botão grande Online, ganhos Hoje e Semana, pedidos como cartões com rota/distâncias, etapas da corrida, Aparência; envia rumo e velocidade e, durante a corrida, atualiza a posição a cada 3 s.
- **Bug corrigido do v7:** `linha()` no map.js usava uma variável inexistente e quebraria as telas de preço/corrida com o mapa carregado.
- Testes novos: unit-tema, unit-animar, mapa-google (simulado), corrida (Leaflet/Supabase falsos), capturas; seguranca-v6.sql (não executado aqui).

### v8.1 - rota pelas ruas (correção)
- **Problema:** ao pedir a corrida o mapa mostrava uma linha reta ("avião"). Causa: se o servidor de rotas gratuito demorasse ou caísse, o app desistia em silêncio e desenhava uma reta entre os dois pontos (e, enquanto carregava, também desenhava a reta).
- **Agora:** `rotaRuas()` (geo.js) consulta 3 serviços ao mesmo tempo (OSRM, OSRM da FOSSGIS e Valhalla) e vale o primeiro que responder; tem cache. Se NENHUM responder, o app **não desenha reta**: mostra "Não consegui traçar o caminho pelas ruas agora... o preço continua certo" com botão "Tentar de novo" e tenta sozinho 3 vezes (4 s, 10 s, 20 s). Vale também para o app do motorista e para o tempo de chegada do passageiro (sem rota, não inventa reta). A navegação por voz do motorista também tem servidor reserva.
- Preço não muda: continua calculado no banco, independente do desenho da rota.
- Testes: tests/unit-rota.mjs e tests/rota-reta.mjs. CSP liberada para valhalla1.openstreetmap.de.
