# Mapa do Google no Rota Justa (para testar)

O app continua funcionando sem Google. O mapa do Google é **opcional**: só liga quando você colocar uma chave em `site/shared/config.js`.
Se a chave estiver vazia, falhar ou a cota acabar, o app volta sozinho para o mapa padrão (OpenFreeMap / OpenStreetMap).

## Como foi ligado
- Usa a **Map Tiles API (tiles 2D, tipo "roadmap")** por baixo do Leaflet. Assim carros animados, rotas, favoritos e navegação continuam iguais; só o fundo do mapa muda.
- Idioma pt-BR e região BR. No modo escuro o app pede ao Google um estilo escuro.
- O nome "Google Maps" e o texto de direitos da área visível aparecem no topo do mapa (o Google exige isso; não remova).
- Busca de endereços e rotas **continuam** usando Nominatim e OSRM (OpenStreetMap), não o Google.
- Código: `site/shared/mapa-google.js` (pedidos ao Google) e `site/shared/map.js` (liga/desliga e volta ao padrão).

## Passo a passo para testar
1. Entre em https://console.cloud.google.com, crie um projeto e **ative o faturamento** (o Google exige cartão, mesmo para o uso gratuito).
2. Em "APIs e serviços", ative **Map Tiles API**.
3. Em "Credenciais", crie uma **chave de API** e restrinja:
   - **Restrições de aplicativo:** referenciadores HTTP, só os seus endereços (ex.: `https://SEU-SITE.pages.dev/*`, `https://seudominio.com.br/*`). Sem isso, qualquer pessoa pode copiar a chave do código e gastar por você.
   - **Restrições de API:** só a Map Tiles API.
4. Em "Faturamento", crie um **alerta de orçamento** (ex.: R$ 20) e, em "Cotas e limites do sistema" da Map Tiles API, **baixe o limite diário** de requisições para ficar dentro da parte gratuita.
5. Em `site/shared/config.js`: `export const GOOGLE_MAPS_KEY = 'SUA_CHAVE';`
6. Publique e abra o app. No console do navegador, se algo falhar, aparece "Mapa do Google desligado" com o motivo.
   Para comparar lado a lado, troque `MAPA_PROVEDOR` para `'osm'` (força o mapa padrão mesmo com chave).

## Custos (conferir antes de decidir; valores vistos nas páginas do Google em dez/2026)
- Modelo pago por uso, com uma cota gratuita mensal por tipo de serviço. Para os tiles 2D a cota gratuita informada foi de **100.000 requisições de tile por mês**; depois disso é cobrado por mil.
- Cada abertura do mapa carrega uns 10 a 20 tiles; contas a olho: algo como 5 a 10 mil aberturas de mapa por mês na parte gratuita. Com 20 motoristas e poucas centenas de passageiros, deve caber; crescendo, não cabe.
- Se você preferir o produto "Maps JavaScript API" (mapa completo do Google), a cota gratuita informada é de 10.000 carregamentos por mês, mas exige reescrever o `map.js` (hoje é Leaflet).
- Regras do Google para tiles (resumo): não guardar/copiar tiles, mostrar a atribuição, usar só por este caminho oficial. Leia https://developers.google.com/maps/documentation/tile/policies antes de ir para produção. Peça ao seu advogado/contador para confirmar o uso comercial.

## Limites desta entrega
- Foi testado **sem falar com o Google de verdade** (sem rede/chave no ambiente de desenvolvimento): `tests/mapa-google.mjs` simula as respostas e confere sessão, URL dos tiles, modo escuro, atribuição e a volta ao mapa padrão. **O primeiro teste real é seu**, com a sua chave.
- Os tiles vêm em 256 px; em celular de tela muito nítida o mapa pode parecer um pouco suave. Há tiles 2x (`scaleFactor2x`) no Google, mas dobram o tamanho dos textos e precisam de teste visual; por isso não estão ligados.

## Comparação rápida com outras opções (confira os preços atuais)
| Opção | Grátis para app comercial? | Observação |
|---|---|---|
| OpenFreeMap + OpenStreetMap (atual) | Sim, sem chave | Sem garantia de disponibilidade; não aguenta crescimento grande |
| Google (Map Tiles API) | Cota mensal grátis, exige cartão | Visual que o passageiro já conhece; endereços/lugares do Google seriam o próximo passo |
| Mapbox | Cota mensal grátis (carregamentos de mapa) | Bom mapa vetorial; mudar exige trocar a camada do mapa |
| MapTiler / Stadia | Planos grátis costumam ser só para uso **não comercial** | Pagos a partir de ~US$ 20–30/mês |
Recomendação prática: testar o Google com cota baixa e alerta de gasto; se o resultado compensar, o passo seguinte é usar também a busca de lugares do Google (melhora muito achar "Cachorro-Quente do Pedrão" e números de casa).
