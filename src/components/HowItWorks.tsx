import { CONFIDENCE, INDICATORS, SIGNAL_THRESHOLD } from '../engine/meta.ts';
import { fmtPct } from '../hooks.ts';

export function HowItWorks() {
  return (
    <div className="how">
      <div className="how-grid">
        <div>
          <h4>1. A roleta vira um gráfico</h4>
          <p>
            Cada rodada é um passo: <b>preto sobe uma linha</b>, <b>vermelho desce uma linha</b> e <b>zero fica no mesmo nível</b> (marcado em verde). É o mesmo
            desenho do caderno, e a partir dele dá para aplicar as ferramentas de análise técnica de trading. Também dá para ver em <b>velas</b>: cada vela
            agrupa N rodadas, com abertura, máxima, mínima e fechamento.
          </p>

          <h4>2. Dez indicadores votam</h4>
          <p>
            Antes de cada rodada, cada indicador olha o gráfico e vota em preto (▲), vermelho (▼) ou fica sem voto. Alguns seguem o movimento (médias, rompimentos);
            outros procuram o ponto em que a sequência <b>quebra</b> (IFR, Bollinger, figuras M/W, divergência, exaustão da perna):
          </p>
          <ul className="how-list">
            {INDICATORS.map((m) => (
              <li key={m.id}>
                <b>{m.name}.</b> {m.description}
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h4>3. Como ler o painel “Próxima rodada”</h4>
          <ul className="how-list">
            <li>
              <b>A caixa grande “Previsão final” é a resposta.</b> Ela já é a soma de todos os indicadores. A lista de baixo só mostra quem votou em quê e por quê:
              é normal ter indicadores votando na cor contrária.
            </li>
            <li>
              <b>Confiança</b> (as bolinhas): {CONFIDENCE.map((c) => c.label).join(' → ')}. Com confiança muito baixa os votos estão quase empatados e a previsão
              é praticamente cara ou coroa.
            </li>
            <li>
              <b>Cabo de guerra:</b> a barra mostra quanto do total dos votos puxou para vermelho e quanto para preto.
            </li>
            <li>
              <b>Por quê:</b> os indicadores aparecem do que mais puxou para o que menos puxou, com a etiqueta “segue a sequência” ou “aposta na quebra”.
            </li>
          </ul>

          <h4>4. Seguir ou quebrar a sequência</h4>
          <p>
            A <b>sequência atual</b> é a cor que está saindo agora (ex.: 4 pretos seguidos). Cada voto ou segue essa cor ou aposta que ela vai quebrar. A estratégia
            escolhida no topo do painel decide quanto cada lado vale:
          </p>
          <ul className="how-list">
            <li>
              <b>Automático:</b> em tendência, votos que seguem valem 1,4× e os de quebra 0,6×; em lateral, o contrário. Depois isso é corrigido pelo acerto real
              de cada lado no seu histórico.
            </li>
            <li>
              <b>Seguir tendência:</b> votos que seguem a sequência valem 1,6×, os de quebra 0,4×.
            </li>
            <li>
              <b>Prever quebra:</b> votos que apostam na quebra valem 1,6×, os que seguem 0,4×.
            </li>
          </ul>
          <p>
            Peso de cada voto = peso base × estratégia × desempenho. O <b>desempenho</b> é o placar de cada indicador: quem acerta mais ganha peso (até 2×), quem
            erra mais perde (até 0,25×). A <b>força</b> é a soma dos votos ponderados dividida pela soma dos pesos (de −100% a +100%); a partir de{' '}
            {fmtPct(SIGNAL_THRESHOLD)} ela é um <b>sinal forte</b>. No <b>Placar de acertos</b>, o botão “Comparar estratégias” refaz todo o seu histórico com as três
            e mostra qual teria acertado mais.
          </p>

          <h4>5. O histórico ensina</h4>
          <p>
            Com <b>“Aprender com todas as sessões”</b> ligado, a memória (sequências, padrões e o placar de cada indicador) acumula todas as sessões, das mais antigas
            para a atual. Cada sessão nova começa o gráfico do zero, mas usa tudo o que foi aprendido antes.
          </p>

          <h4>6. O placar mede de verdade</h4>
          <p>
            Toda previsão é registrada <b>antes</b> da rodada, usando só o passado, e depois comparada com o resultado. Até um histórico importado passa por isso
            rodada a rodada. O placar mostra a % de acerto, a faixa provável (intervalo de 95%), uma banca simulada e se o resultado é melhor que o acaso.
          </p>

          <div className="truth">
            <h4>O que a matemática diz</h4>
            <p>
              Numa roleta justa, cada giro é independente: a bola não lembra das rodadas anteriores, e a chance continua 18 em 37 para cada cor, não importa o
              desenho do gráfico. Testei o sistema em 20 mil rodadas aleatórias simuladas: o acerto ficou em <b>50%</b> com as três estratégias (seguir 50,3%,
              quebrar 50,6%, automático 50,5%), como esperado. Com o zero, a banca simulada perde cerca de 2,7% do que é apostado.
            </p>
            <p>
              O valor do sistema é <b>medir</b>: se a roleta que você observa tiver um vício real (sequências que grudam, alternância demais, cor favorecida), os
              indicadores que capturam isso ganham peso e o placar sobe de forma consistente. Numa roleta de teste que repete a cor 60% das vezes, “Seguir” chegou a
              60% e “Prever quebra” ficou em 53%; numa que troca de cor 60% das vezes, foi o inverso (quebra 60%, seguir 52%). O automático chegou a 60% nas
              duas. Se o placar ficar em torno de 50% com centenas de rodadas, é sinal de que não há padrão para explorar.
            </p>
          </div>

          <h4>Atalhos</h4>
          <p>
            <kbd>P</kbd> ou <kbd>↑</kbd> preto · <kbd>V</kbd> ou <kbd>↓</kbd> vermelho · <kbd>Z</kbd> zero · <kbd>⌫</kbd> ou <kbd>Ctrl</kbd>+<kbd>Z</kbd> desfazer
          </p>
        </div>
      </div>
    </div>
  );
}
