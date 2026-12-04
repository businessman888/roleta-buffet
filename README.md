# Roleta Buffet

Sistema local (localhost) que transforma as rodadas da roleta em um **gráfico** e aplica princípios de **análise técnica de trading** para dar uma leitura da próxima rodada: preto ou vermelho.

- **Preto** = o gráfico sobe uma linha
- **Vermelho** = o gráfico desce uma linha
- **Zero** = fica no mesmo nível (marcado em verde)

Você observa a roleta, marca cada resultado, o gráfico se desenha e o painel mostra para onde ele tende na próxima rodada, com o motivo de cada indicador. Tudo fica salvo no seu computador, em sessões.

## Como rodar

Precisa do [Node.js](https://nodejs.org) (versão 20 ou mais nova).

**Jeito fácil (Windows):** dê dois cliques em `iniciar.bat`. Na primeira vez ele instala as dependências; depois abre http://localhost:3737 no navegador. Para fechar, feche a janela preta.

**Pelo terminal:**

```bash
npm install      # só na primeira vez
npm start        # gera a versão final e abre em http://localhost:3737
npm run dev      # modo de desenvolvimento (recarrega ao editar o código)
npm test         # testes do motor de análise
npm run simular  # roda o sistema em 20 mil rodadas aleatórias e mostra o placar
```

## Como usar

1. **+ Nova sessão** cria um gráfico do zero (dê um nome e, se quiser, anote a mesa/cassino).
2. A cada rodada, clique em **Preto**, **Vermelho** ou **Zero**, ou use o teclado:
   - `P` ou `↑` preto · `V` ou `↓` vermelho · `Z` zero · `Backspace` ou `Ctrl+Z` desfaz
   - **# Por número** abre a mesa 0–36 (registra o número e a cor certa automaticamente).
3. **Importar histórico** cola uma sequência de uma vez: `PPVVPZ`, `32 15 0 26` ou `⚫🔴🟢`. Marque a opção se a lista vier do mais recente para o mais antigo.
4. O painel **Próxima rodada** mostra a resposta na caixa grande **Previsão final** (já é a soma de todos os indicadores), com a **confiança** em bolinhas (muito baixa → baixa → média → alta), o cabo de guerra dos votos e, embaixo, o **porquê**: cada indicador do que mais puxou para o que menos puxou.
   - No topo do painel você escolhe a estratégia: **Automático**, **Seguir tendência** ou **Prever quebra** (veja abaixo).
5. **Aprender com todas as sessões** (ligado por padrão): cada sessão nova começa o gráfico do zero, mas usa o que foi aprendido nas anteriores.

O gráfico tem modo **Linha** (rodada a rodada, igual ao caderno) e **Velas** (cada vela agrupa 3, 5, 10 ou 20 rodadas). Dá para ligar e desligar médias, Bollinger, suporte/resistência, LTA/LTB, figuras, zigzag e a faixa de acertos.

## A lógica

### 1. A roleta vira um preço
Começa em 0. Preto +1, vermelho −1, zero 0. Sobre esse "preço" rodam 10 indicadores, cada um votando ▲ preto, ▼ vermelho ou ficando sem voto:

| Indicador | O que olha | Leitura |
|---|---|---|
| **Tendência (MM8 × MM21)** | Média móvel curta vs. longa | Curta acima = alta → preto (segue a tendência) |
| **IFR / RSI (14)** | % de pretos nas últimas 14 | > 70 sobrecomprado → vermelho; < 30 sobrevendido → preto |
| **Bollinger (20, 2)** | Média ± 2 desvios | Na banda de cima → volta pra média (vermelho); na de baixo → preto |
| **Sequência** | Cores iguais seguidas | Consulta o histórico: depois de k iguais, continuou ou virou? Só vota com 10+ casos (sem regra fixa) |
| **Padrão das últimas rodadas** | Últimas 2–6 rodadas (ex.: P·V·P·P) | O que veio depois desse padrão no histórico (mín. 15 casos) |
| **Figuras (M, W, OCO)** | Topos e fundos do zigzag | Topo duplo (M) e OCO → vermelho; fundo duplo (W) e OCO invertido → preto |
| **Suporte / resistência** | Níveis tocados 2+ vezes | Teste do nível → rejeição; rompimento (ou nova máxima/mínima da sessão) → continuação |
| **LTA / LTB** | Linha pelos 2 últimos fundos/topos | Tocou a linha → quica; rompeu a linha → vira |
| **Divergência (preço × força)** | Topo/fundo novo vs. o anterior | Preço igualou ou passou o topo anterior com menos força (IFR) → a perna está perdendo fôlego → aposta na virada |
| **Exaustão da perna** | Tamanho da perna atual (linhas desde o último topo/fundo) | Consulta o histórico: pernas desse tamanho continuaram ou viraram? Só vota com 10+ casos |

Topos e fundos vêm de um **zigzag** que só confirma um topo/fundo depois que o preço volta 2 linhas, o que filtra o ruído de cada rodada.

### 2. Os votos são pesados: seguir ou quebrar a sequência
`peso = peso base × estratégia × desempenho`

A **sequência atual** é a cor que está saindo agora. Cada voto ou **segue** essa cor ou **aposta na quebra**. A estratégia decide quanto cada lado vale:

| Estratégia | Votos que seguem | Votos de quebra |
|---|---|---|
| **Automático** (padrão) | 1,4× em tendência, 0,6× em lateral | 0,6× em tendência, 1,4× em lateral |
| **Seguir tendência** | 1,6× | 0,4× |
| **Prever quebra** | 0,4× | 1,6× |

- **Regime** (usado no automático): a eficiência das últimas 20 rodadas (deslocamento ÷ caminho) diz se o gráfico está em **tendência** ou **lateral**. O automático ainda multiplica cada lado pelo acerto real que "seguir" e "quebrar" tiveram no seu histórico.
- **Desempenho:** cada indicador tem placar próprio. Quem acerta mais ganha peso (até 2×), quem erra mais perde (até 0,25×).

`força = Σ(peso × voto × intensidade) ÷ Σ(pesos)`, de −100% (vermelho) a +100% (preto). A confiança mostrada no painel vem dessa força: **muito baixa** (< 10%, praticamente empate), **baixa** (10–20%), **média** (20–35%) e **alta** (≥ 35%). A partir de 20% é um **sinal forte**.

### 3. O placar mede de verdade
Toda previsão é feita **antes** da rodada, só com o passado ("walk-forward"), e depois comparada com o resultado, inclusive no histórico importado. A aba **Placar de acertos** mostra % de acerto, faixa provável (intervalo de 95%), p-valor contra 50%, banca simulada (1 ficha, paga 1:1, zero perde), acerto por indicador e por força do sinal. O botão **Comparar estratégias** refaz o histórico inteiro com as três estratégias e mostra qual teria acertado mais. A aba **Estatísticas** traz o teste de sequências (Wald–Wolfowitz), o qui-quadrado das cores e os intervalos entre zeros.

## O que a matemática diz

Numa roleta justa cada giro é **independente**: a chance é sempre 18/37 (48,6%) para cada cor e 1/37 (2,7%) para o zero, não importa o desenho do gráfico. O `npm run simular` mostra isso:

| Roleta simulada (20 mil rodadas) | Automático | Seguir tendência | Prever quebra |
|---|---|---|---|
| **Justa** | 50,5% | 50,3% | 50,6% |
| **Viciada: repete a cor 60% das vezes** (`npm run simular -- viciada 0.6`) | 60,2% | 60,3% | 52,8% |
| **Viciada: troca de cor 60% das vezes** (`npm run simular -- viciada 0.4`) | 60,1% | 52,2% | 60,2% |

Na roleta justa nenhuma estratégia sai de 50% e a banca termina negativa (o zero leva cerca de 2,7%). Quando existe um vício, a estratégia certa o captura e o automático descobre sozinho qual lado funciona.

Ou seja, o sistema serve como **instrumento de medição**: se a roleta que você observa tiver um padrão real, o placar sobe de forma consistente e os testes estatísticos apontam. Se o placar ficar perto de 50% depois de centenas de rodadas, não há padrão para explorar.

## Dados e backup

As sessões ficam em `data/db.json` (fora do Git). O botão **⤓ Backup** baixa uma cópia de tudo.

## Estrutura

```
server/            servidor Express (API + arquivos) e gravação em data/db.json
src/engine/        motor de análise (indicadores, memória, placar, estatística)
src/components/    gráfico, painel de previsão, placar, estatísticas
scripts/           simulação de rodadas
tests/             testes do motor (npm test)
```
