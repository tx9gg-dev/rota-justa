# ROTA JUSTA - RESUMO PARA COLAR EM UM CHAT NOVO (atualizado em 08/12/2026, v8)

(Use o resumo anterior como base; abaixo só o que mudou na v8 e o que falta.)

## Feito na v8
- Mapa: Google opcional (Map Tiles API sob o Leaflet) via `GOOGLE_MAPS_KEY`/`MAPA_PROVEDOR` em config.js; volta sozinho ao mapa padrão se falhar. Guia em docs/MAPA-GOOGLE.md. NÃO foi testado contra o Google real (sem rede/chave); o primeiro teste real é do Tiago.
- Tema escuro no app inteiro (Automático/Claro/Escuro; Perfil > Aparência; botão do mapa); contraste testado em todos os temas.
- Passageiro: nova tela de corrida (etapas, tempo/distância ao vivo, progresso, horário de chegada, motorista + placa, código, rota do carro até você, compartilhar, emergência); carro animado suave (animar.js reescrito).
- Carrinhos por perto na home + "N motoristas por perto" (supabase/v6.sql: motoristas_proximos, colunas rumo/vel_kmh). v6.sql NÃO foi executado em Postgres real (não havia Postgres no ambiente); rodar tests/seguranca.sh.
- Login/cadastro redesenhados (passageiro e motorista), com olho de senha.
- Motorista redesenhado: botão Online, ganhos Hoje/Semana, cartões de pedido, etapas; manda rumo/velocidade (a cada 3 s em corrida).
- Bug do v7 corrigido: linha() do map.js (variável inexistente quebrava rota no mapa).
- Servidor de rota reserva (routing.openstreetmap.de).

- v8.1: corrigida a linha reta ao chamar a corrida: rotas por ruas com 3 serviços em paralelo; sem resposta, avisa e tenta de novo (nunca desenha reta). Serviços públicos gratuitos continuam sem garantia: antes de crescer, usar roteador próprio/pago.

## Ordem do SQL
schema, admin, v3, v4, v5, v6 (rodar v5 e v6 de novo se rodar o v4 outra vez). v6 é novo.

## Ainda pendente
- Testar o mapa do Google com chave real (e decidir custo); depois considerar a busca de lugares do Google.
- Rodar v6.sql e tests/seguranca.sh num Postgres/Supabase real; teste de ponta a ponta com 2 celulares.
- Tela de preço/home do passageiro, perfil, histórico e telas de onboarding/pendente do motorista ainda no visual anterior (só ganharam o tema escuro).
- Navegação por voz do motorista: revisar no celular real (iOS exige toque para liberar voz/som).
- Trocar mapa/busca/rota gratuitos por pagos antes de crescer; Capacitor para GPS em segundo plano e push; advogado (cláusulas/LGPD); INPI/registro.br.
- Checklist de segurança do resumo anterior (desativar cadastro aberto, MFA admin, Cloudflare Access, 2FA).
