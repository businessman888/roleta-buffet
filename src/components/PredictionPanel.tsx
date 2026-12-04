import type { Outcome, Prediction, Reading, Strategy } from '../engine/types.ts';
import type { Memory } from '../engine/memory.ts';
import { BUCKETS, CONFIDENCE, INDICATORS, STRATEGY_LABEL, bucketOf } from '../engine/meta.ts';
import { STRATEGIES } from '../engine/compare.ts';
import { colorWord, dirLabel } from '../engine/roulette.ts';
import { lastStreak } from '../engine/series.ts';
import { fmtNum, fmtPct } from '../hooks.ts';
import type { Channel } from '../engine/series.ts';
import type { ShapeStat } from '../engine/shapes.ts';
import { Drawings } from './Drawings.tsx';

interface Props {
  next: Prediction | null;
  seq: Outcome[];
  memory: Memory | null;
  sinceZero: number | null;
  strategy: Strategy;
  onStrategy: (s: Strategy) => void;
  channel: Channel;
  shapeStats: ShapeStat[];
}

const icon = (d: number) => (d > 0 ? '▲' : d < 0 ? '▼' : '•');
const colorCls = (d: number) => (d > 0 ? 'b' : d < 0 ? 'r' : 'n');

const STRATEGY_HINT: Record<Strategy, string> = {
  auto: 'O regime do gráfico e o seu histórico decidem quanto vale seguir ou quebrar a sequência atual.',
  seguir: 'Votos que seguem a sequência atual valem 4× mais do que os que apostam na quebra.',
  quebra: 'Votos que apostam na quebra da sequência atual valem 4× mais do que os que seguem.',
};

function plainSentence(level: number, dir: number): string {
  const c = dirLabel(dir as 1 | -1 | 0);
  if (level === 0) return 'Os indicadores estão quase empatados. Isso não é uma previsão: na prática, é cara ou coroa.';
  if (level === 1) return `Leve vantagem para ${c}, mas o sinal é fraco.`;
  if (level === 2) return `A maioria dos indicadores aponta ${c}.`;
  return `Os indicadores estão bem alinhados em ${c}.`;
}

function ReadingRow({ r, idx, share, memory }: { r: Reading; idx: number; share: number; memory: Memory | null }) {
  const t = memory?.track[idx];
  return (
    <li className="reading">
      <span className={`r-icon ${colorCls(r.dir)}`}>{r.available ? icon(r.dir) : '∅'}</span>
      <div className="r-body">
        <div className="r-top">
          <span className="r-name">{INDICATORS[idx].name}</span>
          {r.dir !== 0 && <span className="r-share">{fmtPct(share)}</span>}
        </div>
        {r.dir !== 0 && (
          <div className="r-bar-row">
            <span className="r-bar">
              <span className={colorCls(r.dir)} style={{ width: `${Math.max(3, share * 100)}%` }} />
            </span>
            {r.side && <span className={`side-tag ${r.side}`}>{r.side === 'favor' ? 'segue a sequência' : 'aposta na quebra'}</span>}
          </div>
        )}
        <div className="r-text">{r.text}</div>
        {t && t.n >= 20 && (
          <div className="r-acc" title={`peso ${fmtNum(r.weight, 2)}× = base ${INDICATORS[idx].baseWeight} × estratégia ${fmtNum(r.strategyFactor, 2)} × desempenho ${fmtNum(r.perfFactor, 2)}`}>
            acerta {fmtPct(t.hits / t.n)} em {t.n} votos · peso {fmtNum(r.weight, 2)}×
          </div>
        )}
      </div>
    </li>
  );
}

export function PredictionPanel({ next, seq, memory, sinceZero, strategy, onStrategy, channel, shapeStats }: Props) {
  if (!next) return <section className="card predict" />;
  const dir = next.dir;
  const abs = Math.abs(next.score);
  const level = bucketOf(abs);
  const conf = CONFIDENCE[level];
  const bucket = memory?.buckets[level];
  const cls = colorCls(dir);
  const { black, red } = next.pull;
  const total = black + red;

  const indexed = next.readings.map((r, idx) => ({ r, idx }));
  const voting = indexed.filter(({ r }) => r.available && r.dir !== 0).sort((a, b) => Math.abs(b.r.contrib) - Math.abs(a.r.contrib));
  const silent = indexed.filter(({ r }) => !r.available || r.dir === 0);
  const nBlack = voting.filter(({ r }) => r.dir > 0).length;
  const nRed = voting.length - nBlack;
  const top = voting.find(({ r }) => r.dir === dir);

  const streak = lastStreak(seq, seq.length);
  const streakTxt = streak.color
    ? streak.k === 1
      ? `última foi ${colorWord(streak.color, 1)}`
      : `${streak.k} ${colorWord(streak.color, streak.k)} seguidos`
    : seq.length
      ? 'última foi zero'
      : 'nenhuma rodada';
  const favor = memory?.side[0];
  const contra = memory?.side[1];

  return (
    <section className="card predict">
      <header className="predict-head">
        <span>Próxima rodada</span>
        <span className="muted">#{seq.length + 1}</span>
      </header>

      <div className="strategy">
        <div className="seg small" role="group" aria-label="Estratégia">
          {STRATEGIES.map((s) => (
            <button key={s} className={strategy === s ? 'on' : ''} onClick={(e) => { onStrategy(s); e.currentTarget.blur(); }}>
              {STRATEGY_LABEL[s]}
            </button>
          ))}
        </div>
        <p className="muted small">{STRATEGY_HINT[strategy]}</p>
      </div>

      <div className="answer-tag">Previsão final · soma de todos os indicadores</div>
      <div className={`predict-main ${cls} ${level >= 2 ? 'strong' : 'weak'}`}>
        <div className="big-arrow">{dir === 0 ? '–' : icon(dir)}</div>
        <div className="big-text">
          <div className="big-label">{dir === 0 ? 'SEM LEITURA' : dirLabel(dir)}</div>
          {dir !== 0 && (
            <div className="conf">
              <span className="dots" aria-hidden>
                {[1, 2, 3, 4].map((d) => (
                  <i key={d} className={d <= conf.dots ? 'on' : ''} />
                ))}
              </span>
              Confiança {conf.label} · força {fmtPct(abs)}
            </div>
          )}
        </div>
      </div>
      <p className={`plain level-${level}`}>
        {dir === 0
          ? seq.length < 10
            ? 'Registre mais rodadas para os indicadores começarem a votar.'
            : 'Nenhum indicador votou ou os votos se anularam.'
          : plainSentence(level, dir)}
        {dir !== 0 && bucket && bucket.n >= 10 && (
          <>
            {' '}
            Até agora, previsões com confiança {conf.label} acertaram <b>{fmtPct(bucket.hits / bucket.n)}</b> de {bucket.n}.
          </>
        )}
      </p>

      {total > 0 && (
        <div className="tug">
          <div className="tug-labels">
            <span className="r">▼ Vermelho {fmtPct(red / total)}</span>
            <span className="muted small">cabo de guerra dos votos</span>
            <span className="b">{fmtPct(black / total)} Preto ▲</span>
          </div>
          <div className="tug-bar">
            <span className="r" style={{ width: `${(red / total) * 100}%` }} />
            <span className="b" style={{ width: `${(black / total) * 100}%` }} />
          </div>
          <div className="tug-count">
            {nRed} {nRed === 1 ? 'vota' : 'votam'} vermelho · {nBlack} {nBlack === 1 ? 'vota' : 'votam'} preto · {silent.length} sem voto
            {top && (
              <>
                {' '}
                · quem mais puxou: <b>{INDICATORS[top.idx].name}</b>
              </>
            )}
          </div>
        </div>
      )}

      <div className="context">
        <div>
          <b>Sequência atual:</b> {streakTxt}
          {next.leg && ` · perna de ${next.leg.dir > 0 ? 'alta' : 'baixa'} com ${next.leg.len} linha${next.leg.len === 1 ? '' : 's'}${next.leg.atTip ? ' (na ponta)' : ''}`}
        </div>
        <div>
          <b>Regime:</b> {next.regime.text}
        </div>
        {favor && contra && favor.n + contra.n >= 20 && (
          <div>
            <b>No seu histórico:</b> votos que seguem a sequência acertaram {favor.n ? fmtPct(favor.hits / favor.n) : '—'} ({favor.n}); votos de quebra,{' '}
            {contra.n ? fmtPct(contra.hits / contra.n) : '—'} ({contra.n}).
          </div>
        )}
      </div>

      <Drawings next={next} channel={channel} memory={memory} stats={shapeStats} />

      <h3 className="section-title">Por quê · do voto mais forte ao mais fraco</h3>
      {voting.length ? (
        <ul className="readings">
          {voting.map(({ r, idx }) => (
            <ReadingRow key={r.id} r={r} idx={idx} share={total ? Math.abs(r.contrib) / total : 0} memory={memory} />
          ))}
        </ul>
      ) : (
        <p className="muted small">Nenhum indicador votou nesta rodada.</p>
      )}

      {silent.length > 0 && (
        <details className="silent">
          <summary>Sem voto agora ({silent.length})</summary>
          <ul className="readings">
            {silent.map(({ r, idx }) => (
              <ReadingRow key={r.id} r={r} idx={idx} share={0} memory={memory} />
            ))}
          </ul>
        </details>
      )}

      <div className="zero-box">
        <span className="zero-chip">0</span>
        <div>
          <b>Zero:</b> {sinceZero === null ? 'ainda não saiu nesta sessão' : sinceZero === 0 ? 'acabou de sair' : `${sinceZero} rodadas desde o último`}. A
          chance é sempre 1 em 37 (2,7%), não aumenta com a espera.
        </div>
      </div>

      <div className="theory">
        Chance matemática de cada rodada (roleta europeia): <b>Preto 48,6%</b> · <b>Vermelho 48,6%</b> · <b>Zero 2,7%</b>. Força {BUCKETS[0].label.toLowerCase()} = empate
        técnico.
      </div>
    </section>
  );
}
