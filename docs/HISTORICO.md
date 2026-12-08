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
