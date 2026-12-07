# Rota Justa — continuidade v5

## Implementado nesta revisão
- `site/shared/animar.js`: animação interpolada de marcadores com suavização e cancelamento do quadro anterior.
- `site/shared/nav.js`: distância Haversine, rumo, preparação da rota, projeção, distância restante e ETA estimado.
- `site/shared/prefs.js`: preferências locais com defaults seguros.
- `site/shared/voz.js`: voz pt-BR via Web Speech API e Wake Lock opcional.
- `site/shared/favoritos.js`: favoritos por usuário, fallback local, limite de 8 destinos extras.
- `site/shared/map.js`: animação do carro, frota, ponto de localização, pulso, seguimento de câmera e encurtamento de linha. As telas atuais já chamavam `moverCarro`, portanto passam a animar o marcador sem alterar o fluxo de corridas.
- `supabase/v5.sql`: tabela privada de favoritos e RPCs com validação do usuário autenticado.
- `tests/unit-nav.mjs`: testes unitários dos cálculos de navegação.

## Validação
- `node tests/unit.mjs`: aprovado.
- `node tests/unit-nav.mjs`: executado nesta revisão (verificar resultado final no pacote).
- `node --check` em 22 arquivos JS: sem erros de sintaxe.
- `tests/smoke.mjs` e `tests/admin-smoke.mjs`: não executados por falta do pacote `playwright` no ambiente.
- A migração SQL não foi executada contra o projeto Supabase real; precisa ser aplicada pelo responsável no SQL Editor.

## Pendências para próxima sessão
1. Integrar os componentes de favoritos às telas do passageiro (atalhos Casa/Trabalho, salvar destino, listar e apagar).
2. Integrar navegação curva-a-curva à tela do motorista: iniciar/parar navegação, instrução de próxima manobra, voz, recenter e Wake Lock.
3. Rever atualização da posição do motorista e privacidade/consentimento para compartilhamento em tempo real.
4. Rodar testes Playwright após instalar dependências e validar manualmente em Android/iOS.
5. Aplicar `supabase/v5.sql` no Supabase e executar `tests/seguranca-v5.sql` quando a migração de segurança estiver disponível.
6. Validar rotas com provedor externo, limites de uso, fallback offline e termos de uso dos tiles.


## Atualização v5.1 — integração da interface de favoritos

Concluída a ligação de `site/shared/favoritos.js` à tela do passageiro (`site/passageiro/app.js`):
- carrega favoritos ao iniciar sessão;
- exibe Casa/Trabalho/outros na tela inicial;
- permite escolher um favorito como destino;
- permite salvar o destino da tela de confirmação como Casa, Trabalho ou favorito nomeado;
- permite excluir favoritos com confirmação;
- identifica quando o armazenamento está em modo local.

Estilos adicionados em `site/shared/style.css`; versão do app atualizada para `v5.1`.
Teste `tests/favoritos.mjs` cobre fallback local, substituição de Casa, limite de oito favoritos adicionais e exclusão.

**Atenção:** a sincronização em nuvem depende de a migração `supabase/v5.sql` ter sido executada no projeto Supabase correto e de a aplicação publicada conter este ZIP. O fallback local não sincroniza entre aparelhos.

## Atualização v6.0

A versão 6 acrescenta a integração de navegação do motorista à interface: cálculo de rota OSRM com steps, orientação visual e por voz, avanço de manobras conforme GPS, tentativa de recálculo ao sair da rota, controle de centralização e Wake Lock opcional. O rastreamento existente do motorista continua atualizando a tabela `motoristas` periodicamente enquanto online; o passageiro interpola o marcador com os pontos recebidos. Foram adicionadas preferências no perfil de passageiro e motorista e refinamento visual dos cartões e do painel de navegação. Não exige nova migração SQL.

Limitações: serviço OSRM público sem SLA; GPS e Wake Lock dependem de permissões e suporte do navegador; rastreamento em segundo plano com PWA não é garantido; requer app nativo/Capacitor para operação confiável com tela bloqueada. Playwright não está instalado neste ambiente, então os testes E2E visuais não foram executados.
