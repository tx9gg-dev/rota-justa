# Achar a casa pelo número (base de endereços do IBGE)

**Por quê:** no OpenStreetMap, quase nenhuma casa de cidade pequena tem número cadastrado. O IBGE (Censo 2022, arquivo CNEFE) tem a coordenada de milhões de endereços **com número**, de graça. O app passa a consultar essa base primeiro.

**Como o app usa:**
1. O passageiro digita "Rua das Flores, 123".
2. Se a casa 123 está na base: aparece o endereço exato.
3. Se não está: o servidor estima a posição entre as casas vizinhas (mesmo lado da rua) e o app mostra **"posição aproximada"**.
4. Nos dois casos de dúvida, a tela do preço pede para **"Conferir e ajustar o ponto no mapa"**: o mapa abre já em cima do endereço, com zoom de rua; o passageiro toca na porta certa e o endereço digitado continua o mesmo.
5. Se a base estiver vazia ou fora do ar, a busca funciona como antes (só OpenStreetMap).

## Passo a passo (uma vez)

1. No Supabase (SQL Editor), rode `supabase/v7.sql` (preços) e depois `supabase/v8.sql` (tabela `enderecos_base` e a busca). Pode rodar de novo sem problema.
2. Baixe o arquivo de endereços do seu estado (CNEFE 2022, formato CSV) no site do IBGE:
   https://www.ibge.gov.br/estatisticas/sociais/populacao/38734-cadastro-nacional-de-enderecos-para-fins-estatisticos.html
   Descompacte. O arquivo é grande (centenas de MB); não precisa abrir.
3. No seu computador (precisa do Node), na pasta do projeto, rode **uma vez por cidade**:

```
node scripts/importar-cnefe.mjs --entrada ARQUIVO.csv --cidade "Jandaia do Sul" --perto -23.6000,-51.6458 --raio 10 --saida jandaia.csv
node scripts/importar-cnefe.mjs --entrada ARQUIVO.csv --cidade "Cambira"        --perto -23.5847,-51.5736 --raio 6  --saida cambira.csv
node scripts/importar-cnefe.mjs --entrada ARQUIVO.csv --cidade "Mandaguari"     --perto -23.5469,-51.6700 --raio 8  --saida mandaguari.csv
node scripts/importar-cnefe.mjs --entrada ARQUIVO.csv --cidade "Marumbi"        --perto -23.7094,-51.6417 --raio 4  --saida marumbi.csv
```

   - Cada comando guarda só as casas **com número** perto do ponto (`--raio` em km). O nome da cidade é o que aparece para o passageiro.
   - Se os acentos saírem quebrados, acrescente `--latin1`.
   - Se o script disser que não achou as colunas, ele mostra as colunas do arquivo; me mande essa lista que eu ajusto.
4. No Supabase: **Table Editor → enderecos_base → Insert → Import data from CSV**, envie cada CSV gerado. Se o painel pedir, mapeie as colunas pelo mesmo nome (cidade, bairro, rua, rua_norm, numero, lat, lng). A coluna `id` fica em branco.
5. Teste no app: digite uma rua e um número que você conhece.

## Detalhes e limites
- A tabela é fechada: ninguém lê direto (nem o app). Só a função `buscar_endereco` responde, para quem está logado, com no máximo 3 ruas por busca.
- O IBGE pode ter pontos com pequena diferença (centro do terreno, da fachada). Por isso o aviso "posição aproximada" e o ajuste no mapa existem.
- Para atualizar: apague as linhas da cidade (`delete from enderecos_base where cidade = 'Cambira'`) e importe de novo.
- Teste do SQL: `tests/v8.sql` (rodado em PostgreSQL 16). O CSV real do IBGE não foi testado aqui (sem acesso ao site); o script foi testado com um arquivo de exemplo no formato do dicionário do CNEFE.
