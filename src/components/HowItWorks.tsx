import { INDICATORS, SIGNAL_THRESHOLD } from '../engine/meta.ts';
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

          <h4>2. Oito indicadores votam</h4>
          <p>Antes de cada rodada, cada indicador olha o gráfico e vota em preto (▲), vermelho (▼) ou fica neutro (•):</p>
          <ul className="how-list">
            {INDICATORS.map((m) => (
              <li key={m.id}>
                <b>{m.name}.</b> {m.description}
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h4>3. Os votos são pesados</h4>
          <p>Peso de cada voto = peso base × regime × desempenho.</p>
          <ul className="how-list">
            <li>
              <b>Regime do gráfico.</b> A eficiência das últimas 20 rodadas (deslocamento ÷ caminho) diz se o gráfico está em <b>tendência</b> (sinais que seguem o
              movimento valem 1,4×, os de reversão 0,6×) ou <b>lateral</b> (o contrário).
            </li>
            <li>
              <b>Desempenho.</b> Cada indicador tem um placar próprio. Quem acerta mais ganha peso (até 2×), quem erra mais perde (até 0,25×). Começa neutro e vai se
              ajustando conforme o histórico cresce.
            </li>
          </ul>
          <p>
            A <b>força</b> é a soma dos votos ponderados dividida pela soma dos pesos (de −100% a +100%). Positivo = preto, negativo = vermelho. A partir de{' '}
            {fmtPct(SIGNAL_THRESHOLD)} ela é chamada de <b>sinal forte</b>.
          </p>

          <h4>4. O histórico ensina</h4>
          <p>
            Com <b>“Aprender com todas as sessões”</b> ligado, a memória (sequências, padrões e o placar de cada indicador) acumula todas as sessões, das mais antigas
            para a atual. Cada sessão nova começa o gráfico do zero, mas usa tudo o que foi aprendido antes.
          </p>

          <h4>5. O placar mede de verdade</h4>
          <p>
            Toda previsão é registrada <b>antes</b> da rodada, usando só o passado, e depois comparada com o resultado. Até um histórico importado passa por isso
            rodada a rodada. O placar mostra a % de acerto, a faixa provável (intervalo de 95%), uma banca simulada e se o resultado é melhor que o acaso.
          </p>

          <div className="truth">
            <h4>O que a matemática diz</h4>
            <p>
              Numa roleta justa, cada giro é independente: a bola não lembra das rodadas anteriores, e a chance continua 18 em 37 para cada cor, não importa o
              desenho do gráfico. Testei o sistema em 20 mil rodadas aleatórias simuladas e o acerto foi <b>50,0%</b>, como esperado. Com o zero, a banca
              simulada perde cerca de 2,7% do que é apostado.
            </p>
            <p>
              O valor do sistema é <b>medir</b>: se a roleta que você observa tiver um vício real (sequências que grudam, alternância demais, cor favorecida), os
              indicadores que capturam isso ganham peso e o placar sobe de forma consistente. Numa simulação de roleta viciada (repete a cor 60% das vezes), ele
              chegou a 59% de acerto. Se o placar ficar em torno de 50% com centenas de rodadas, é sinal de que não há padrão para explorar.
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
