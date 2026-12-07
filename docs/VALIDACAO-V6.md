# Rota Justa v6.0 — registro de validação

## Implementado no código

1. **Veículo em movimento:** marcador interpolado no mapa do passageiro; atualização de posição do motorista enquanto online (ciclo de envio de até 5 s), recebimento por Supabase Realtime com consulta periódica de contingência; orientação do ícone conforme rumo GPS quando disponível.
2. **GPS interno:** tela de navegação no app do motorista para o trecho até o embarque e, após iniciar a corrida, até o destino; instrução de manobra, rua, distância aproximada, estimativa de tempo, voz pt-BR, centralização, Wake Lock opcional e tentativa de novo cálculo se sair da rota. Não abre Google Maps.
3. **Favoritos:** Casa, Trabalho e endereços personalizados no passageiro, seleção como destino, exclusão, Supabase com fallback local.
4. **Preferências:** passageiro e motorista podem configurar sons, voz, vibração, manter tela ativa e comportamento de avisos, respeitando suporte do navegador.
5. **Visual:** refinamento do mapa, cartões, painel de navegação, estados, botões e superfícies com identidade própria Rota Justa.

## Verificações executadas

- `node --check` em todos os arquivos JavaScript do site: aprovado.
- `tests/unit.mjs`: aprovado.
- `tests/unit-nav.mjs`: aprovado.
- `tests/favoritos.mjs`: aprovado.
- `tests/nav-runtime.mjs`: aprovado com resposta OSRM simulada.
- Verificação de imports relativos: nenhum arquivo ausente.
- ZIP: teste de integridade aprovado.

## Verificações não executadas

- Playwright ausente; `tests/smoke.mjs` e `tests/admin-smoke.mjs` não executaram.
- `psql` ausente; teste SQL automatizado não executou.
- Não foi possível fazer teste de rua com GPS real, aparelhos iOS/Android ou projeto Supabase de produção.

## Dependências e limites

- O serviço de rotas utilizado por padrão é OSRM público, sem SLA e sujeito a limites. Antes de produção, migrar para provedor contratado/Edge Function.
- PWA em navegador não garante GPS contínuo com tela bloqueada, app suspenso ou encerrado. Para rastreamento confiável em segundo plano, empacotar com Capacitor e plugin nativo de background geolocation, com consentimento e revisão de privacidade.
- GPS e Wake Lock exigem HTTPS, permissão e suporte do dispositivo.
- Não há nova migração SQL nesta versão; a estrutura existente de corridas e motoristas é reutilizada.
