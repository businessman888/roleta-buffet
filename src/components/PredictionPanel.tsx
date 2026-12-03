import type { Prediction } from '../engine/types.ts';
import type { Memory } from '../engine/memory.ts';
import { BUCKETS, INDICATORS, SIGNAL_THRESHOLD, bucketOf } from '../engine/meta.ts';
import { dirLabel } from '../engine/roulette.ts';
import { fmtNum, fmtPct } from '../hooks.ts';

interface Props {
  next: Prediction | null;
  spinsCount: number;
  memory: Memory | null;
  sinceZero: number | null;
}

const icon = (d: number) => (d > 0 ? '▲' : d < 0 ? '▼' : '•');

export function PredictionPanel({ next, spinsCount, memory, sinceZero }: Props) {
  if (!next) return <section className="card predict" />;
  const dir = next.dir;
  const abs = Math.abs(next.score);
  const bucket = memory ? memory.buckets[bucketOf(abs)] : null;
  const cls = dir > 0 ? 'b' : dir < 0 ? 'r' : 'n';

  return (
    <section className="card predict">
      <header className="predict-head">
        <span>Próxima rodada</span>
        <span className="muted">#{spinsCount + 1}</span>
      </header>

      <div className={`predict-main ${cls} ${next.signal ? 'strong' : 'weak'}`}>
        <div className="big-arrow">{dir === 0 ? '–' : icon(dir)}</div>
        <div>
          <div className="big-label">{dir === 0 ? 'SEM LEITURA' : dirLabel(dir)}</div>
          <div className="big-sub">
            {dir === 0
              ? spinsCount < 10
                ? 'Registre mais rodadas para os indicadores acordarem.'
                : 'Indicadores empatados.'
              : next.signal
                ? 'Sinal forte (os indicadores concordam)'
                : 'Sinal fraco: só uma inclinação'}
          </div>
        </div>
      </div>

      <div className="meter" aria-label={`Força ${fmtPct(abs)}`}>
        <div className="meter-track">
          <span className="meter-threshold" style={{ left: `${50 - SIGNAL_THRESHOLD * 50}%` }} />
          <span className="meter-threshold" style={{ left: `${50 + SIGNAL_THRESHOLD * 50}%` }} />
          <span className={`meter-fill ${cls}`} style={dir >= 0 ? { left: '50%', width: `${abs * 50}%` } : { right: '50%', width: `${abs * 50}%` }} />
        </div>
        <div className="meter-legend">
          <span>◀ Vermelho</span>
          <span>
            Força <b>{fmtPct(abs)}</b>
          </span>
          <span>Preto ▶</span>
        </div>
      </div>

      {dir !== 0 && bucket && (
        <p className="calib">
          {bucket.n >= 10 ? (
            <>
              Histórico de leituras com força <b>{BUCKETS[bucketOf(abs)].label.toLowerCase()}</b>: acertou <b>{fmtPct(bucket.hits / bucket.n)}</b> de {bucket.n}.
            </>
          ) : (
            <>Ainda sem histórico suficiente de leituras com essa força ({bucket.n}).</>
          )}
        </p>
      )}

      <div className={`regime ${next.regime.kind}`}>
        <b>Regime:</b> {next.regime.text}
      </div>

      <div className="theory">
        Chance matemática por rodada (roleta europeia): <b>Preto 48,6%</b> · <b>Vermelho 48,6%</b> · <b>Zero 2,7%</b>
      </div>

      <h3 className="section-title">Leitura dos indicadores</h3>
      <ul className="readings">
        {next.readings.map((r, idx) => {
          const t = memory?.track[idx];
          return (
            <li key={r.id} className={`reading ${r.available ? '' : 'off'}`}>
              <span className={`r-icon ${r.dir > 0 ? 'b' : r.dir < 0 ? 'r' : 'n'}`}>{r.available ? icon(r.dir) : '∅'}</span>
              <div className="r-body">
                <div className="r-top">
                  <span className="r-name">{INDICATORS[idx].name}</span>
                  {r.available && (
                    <span className="r-weight" title={`peso base ${INDICATORS[idx].baseWeight} × regime ${fmtNum(r.regimeFactor, 2)} × desempenho ${fmtNum(r.perfFactor, 2)}`}>
                      peso {fmtNum(r.weight, 2)}×
                    </span>
                  )}
                </div>
                <div className="r-text">{r.text}</div>
                {t && t.n >= 20 && (
                  <div className="r-acc">
                    acerta {fmtPct(t.hits / t.n)} em {t.n} votos
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <div className="zero-box">
        <span className="zero-chip">0</span>
        <div>
          <b>Zero:</b> {sinceZero === null ? 'ainda não saiu nesta sessão' : sinceZero === 0 ? 'acabou de sair' : `${sinceZero} rodadas desde o último`}. A
          chance é sempre 1 em 37 (2,7%), não aumenta com a espera. Média de 1 zero a cada 37 rodadas.
        </div>
      </div>
    </section>
  );
}
