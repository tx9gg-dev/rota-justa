# Achar a casa pelo número (base de endereços do IBGE)

**Por quê:** no OpenStreetMap quase nenhuma casa de cidade pequena tem número. O IBGE (Censo 2022, CNEFE) tem a coordenada de milhões de endereços **com número**, de graça. O app consulta essa base primeiro.

**Como o app usa:** o passageiro digita "Rua das Flores, 123". Se a casa está na base, aparece exata. Se não está, a posição é **estimada entre as casas vizinhas** e aparece "posição aproximada". Nos casos aproximados, a tela do preço destaca **"Conferir e ajustar o ponto no mapa"** (o mapa abre em cima do endereço; o endereço digitado continua o mesmo). Se a base estiver vazia ou fora do ar, a busca funciona como antes.

## Passo a passo (sem terminal)

1. **Supabase → SQL Editor:** rode, nesta ordem, `supabase/v7.sql`, `v8.sql` e `v9.sql` (cada um copiando o conteúdo, colando e clicando em Run). Pode repetir sem problema.
2. **Baixar do IBGE** (Censo_Demografico_2022 → Coordenadas_enderecos → Municipio → 41_PR) o ZIP de cada cidade. O nome do arquivo é o código do IBGE:
   - Jandaia do Sul `4112108.zip`, Cambira `4103800.zip`, Mandaguari `4114203.zip`, Marumbi `4115507.zip`
   - (o de Jandaia vem da página do IBGE; os outros três de um site não oficial. Se o nome não bater, o painel avisa.)
   - **Não precisa descompactar.**
3. **Painel admin → aba "Endereços":** escolha a cidade, escolha o ZIP, clique em **Importar endereços**. Espere aparecer "Pronto!". Repita para cada cidade. A tabela "Já importado" mostra quantos endereços cada cidade tem.
4. **Testar no app:** digite uma rua e um número que você conhece.

## Problemas comuns
- *"Não achei nenhuma casa com número perto de X… arquivo de outra cidade"*: o ZIP não é da cidade escolhida na lista.
- *"O arquivo tem um formato que eu não conheço" + lista de colunas*: me mande a lista que eu ajusto o leitor.
- *"Falta rodar o v8.sql e o v9.sql"*: rode os SQL do passo 1.
- Acentos quebrados: marque "acentos quebrados" na aba e importe de novo.
- Atualizar uma cidade: é só importar de novo; a cidade é substituída.

## Detalhes
- A tabela `enderecos_base` é fechada: ninguém lê direto. Só `buscar_endereco` (logado, no máximo 3 ruas por busca). A importação é só para administrador e fica na auditoria.
- O IBGE marca o ponto do terreno/fachada, que pode diferir alguns metros: por isso existe o ajuste no mapa.
- Alternativa de terminal (opcional): `node scripts/importar-cnefe.mjs --entrada 4112108.zip --cidade "Jandaia do Sul" --perto -23.6000,-51.6458 --saida jandaia.csv` e importar o CSV pelo Supabase.
- Testes: `tests/v8.sql` e `tests/v9.sql` (PostgreSQL 16), `tests/unit.mjs`, `tests/admin-smoke.mjs` (envia um ZIP de exemplo). **Não testado:** os arquivos reais do IBGE (sem acesso ao site daqui).
