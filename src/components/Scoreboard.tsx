import { useState } from 'react';
import type { Summary } from '../engine/stats.ts';
import { verdict, wilson } from '../engine/stats.ts';
import { BUCKETS, INDICATORS, SIGNAL_THRESHOLD } from '../engine/meta.ts';
import type { Memory } from '../engine/memory.ts';
import { fmtNum, fmtPct } from '../hooks.ts';
import { MiniChart } from './MiniChart.tsx';

interface Props {
  session: Summary;
  global: Summary;
  memory: Memory | null;
  useGlobal: boolean;
  sessionsUsed: number;
}

const acc = (h: number, n: number) => (n ? fmtPct(h / n, 1) : '—');

export function Scoreboard({ session, global, memory, useGlobal, sessionsUsed }: Props) {
  const [scope, setScope] = useState<'sessao' | 'todas'>('sessao');
  const s = scope === 'sessao' ? session : global;
  const v = verdict(s.hits, s.n);
  const [lo, hi] = wilson(s.hits, s.n);

  return (
    <div className="scoreboard">
      <div className="tab-toolbar">
        <div className="seg">
          <button className={scope === 'sessao' ? 'on' : ''} onClick={() => setScope('sessao')}>
            Esta sessão
          </button>
          <button className={scope === 'todas' ? 'on' : ''} onClick={() => setScope('todas')}>
            Todas as sessões {useGlobal ? `(${sessionsUsed})` : '(aprendizado desligado)'}
          </button>
        </div>
        <span className="muted small">
          Cada previsão foi feita antes da rodada acontecer, usando só o passado. Zeros contam como perda na banca, mas ficam fora da % de acerto.
        </span>
      </div>

      <div className="tiles">
        <div className="tile">
          <span className="tile-label">Acerto das leituras</span>
          <span className="tile-value">{acc(s.hits, s.n)}</span>
          <span className="tile-sub">
            {s.hits} de {s.n} {s.n ? `· faixa provável ${fmtPct(lo)}–${fmtPct(hi)}` : ''}
          </span>
        </div>
        <div className="tile">
          <span className="tile-label">Acerto dos sinais fortes</span>
          <span className="tile-value">{acc(s.sigHits, s.sigN)}</span>
          <span className="tile-sub">
            {s.sigHits} de {s.sigN} · força ≥ {fmtPct(SIGNAL_THRESHOLD)}
          </span>
        </div>
        <div className="tile">
          <span className="tile-label">Banca simulada (todas)</span>
          <span className={`tile-value ${s.bankAll.at(-1)! > 0 ? 'pos' : s.bankAll.at(-1)! < 0 ? 'neg' : ''}`}>
            {s.bankAll.at(-1)! > 0 ? '+' : ''}
            {s.bankAll.at(-1)} fichas
          </span>
          <span className="tile-sub">1 ficha por leitura, paga 1:1, zero perde</span>
        </div>
        <div className="tile">
          <span className="tile-label">Banca só sinais fortes</span>
          <span className={`tile-value ${s.bankSig.at(-1)! > 0 ? 'pos' : s.bankSig.at(-1)! < 0 ? 'neg' : ''}`}>
            {s.bankSig.at(-1)! > 0 ? '+' : ''}
            {s.bankSig.at(-1)} fichas
          </span>
          <span className="tile-sub">{s.zeros} zeros caíram durante previsões</span>
        </div>
      </div>

      <div className={`verdict ${v.level}`}>
        <b>Conclusão:</b> {v.text}
      </div>

      <div className="two-col">
        <div>
          <h4>Banca simulada</h4>
          <MiniChart
            series={[
              { values: s.bankAll, color: '#141414', label: 'Todas as leituras' },
              { values: s.bankSig, color: '#f2b705', label: 'Só sinais fortes' },
            ]}
            reference={0}
            referenceLabel="0"
            format={(x) => fmtNum(x, 0)}
            empty="A banca aparece depois das primeiras previsões."
          />
        </div>
        <div>
          <h4>Acerto móvel (últimas 30 leituras)</h4>
          <MiniChart
            series={[{ values: s.rolling, color: '#2563eb', label: 'Acerto móvel' }]}
            reference={0.5}
            referenceLabel="50% (acaso)"
            fixedRange={[0.2, 0.8]}
            format={(x) => fmtPct(x)}
            empty="Aparece depois de 10 leituras."
          />
        </div>
      </div>

      <div className="two-col">
        <div>
          <h4>Por indicador</h4>
          <table className="table">
            <thead>
              <tr>
                <th>Indicador</th>
                <th>Votos</th>
                <th>Acerto</th>
                <th>Faixa provável</th>
                <th title="Peso atual pelo desempenho (vai de 0,25× a 2×)">Peso</th>
              </tr>
            </thead>
            <tbody>
              {INDICATORS.map((m, i) => {
                const t = s.perIndicator[i];
                const [a, b] = wilson(t.hits, t.n);
                return (
                  <tr key={m.id}>
                    <td>{m.name}</td>
                    <td>{t.n}</td>
                    <td className={t.n >= 30 && a > 0.5 ? 'pos' : t.n >= 30 && b < 0.5 ? 'neg' : ''}>{acc(t.hits, t.n)}</td>
                    <td className="muted">{t.n ? `${fmtPct(a)}–${fmtPct(b)}` : '—'}</td>
                    <td>{memory ? `${fmtNum(memory.perfFactor(i), 2)}×` : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div>
          <h4>Por força da leitura</h4>
          <table className="table">
            <thead>
              <tr>
                <th>Força</th>
                <th>Leituras</th>
                <th>Acerto</th>
              </tr>
            </thead>
            <tbody>
              {BUCKETS.map((b, i) => (
                <tr key={b.label}>
                  <td>{b.label}</td>
                  <td>{s.buckets[i].n}</td>
                  <td>{acc(s.buckets[i].hits, s.buckets[i].n)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted small">
            Se os sinais mais fortes realmente fossem melhores, o acerto subiria de cima para baixo nesta tabela. A "faixa provável" é o intervalo de confiança de 95%:
            enquanto ela incluir 50%, o resultado ainda pode ser sorte.
          </p>
        </div>
      </div>
    </div>
  );
}
