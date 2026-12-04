import { useState } from 'react';
import type { Summary } from '../engine/stats.ts';
import { verdict, wilson } from '../engine/stats.ts';
import { BUCKETS, INDICATORS, SIGNAL_THRESHOLD, STRATEGY_LABEL } from '../engine/meta.ts';
import { STRATEGIES } from '../engine/compare.ts';
import type { Strategy } from '../engine/types.ts';
import type { Memory } from '../engine/memory.ts';
import { fmtNum, fmtPct } from '../hooks.ts';
import { MiniChart } from './MiniChart.tsx';

interface Props {
  session: Summary;
  global: Summary;
  memory: Memory | null;
  useGlobal: boolean;
  sessionsUsed: number;
  strategy: Strategy;
  onCompare: () => Record<Strategy, Summary>;
}

const acc = (h: number, n: number) => (n ? fmtPct(h / n, 1) : '—');

const signed = (x: number) => `${x > 0 ? '+' : ''}${x}`;
const tone = (x: number) => (x > 0 ? 'pos' : x < 0 ? 'neg' : '');

function StrategyCompare({ strategy, onCompare, total }: { strategy: Strategy; onCompare: () => Record<Strategy, Summary>; total: number }) {
  const [result, setResult] = useState<{ at: number; data: Record<Strategy, Summary> } | null>(null);
  const [busy, setBusy] = useState(false);
  const run = () => {
    setBusy(true);
    // deixa o botão mostrar "calculando" antes do trabalho pesado
    setTimeout(() => {
      setResult({ at: total, data: onCompare() });
      setBusy(false);
    }, 20);
  };
  const best = result ? STRATEGIES.reduce((a, b) => (rate(result.data[b]) > rate(result.data[a]) ? b : a)) : null;
  return (
    <div className="compare">
      <div className="compare-head">
        <h4>Seguir ou quebrar? Comparação no seu histórico</h4>
        <button className="ghost" onClick={run} disabled={busy}>
          {busy ? 'Calculando…' : result ? 'Recalcular' : 'Comparar estratégias'}
        </button>
      </div>
      <p className="muted small">
        Refaz todas as previsões do histórico com cada estratégia (sempre só com o passado de cada rodada) e mostra qual teria acertado mais.
        {result && result.at !== total && ' Há rodadas novas desde o último cálculo: clique em Recalcular.'}
      </p>
      {result && (
        <table className="table">
          <thead>
            <tr>
              <th>Estratégia</th>
              <th>Leituras</th>
              <th>Acerto</th>
              <th>Faixa provável</th>
              <th>Sinais fortes</th>
              <th>Banca</th>
            </tr>
          </thead>
          <tbody>
            {STRATEGIES.map((st) => {
              const r = result.data[st];
              const [a, b] = wilson(r.hits, r.n);
              return (
                <tr key={st} className={st === strategy ? 'current' : ''}>
                  <td>
                    {STRATEGY_LABEL[st]}
                    {st === strategy && <span className="muted small"> · em uso</span>}
                    {st === best && r.n > 0 && <span className="best-tag">melhor</span>}
                  </td>
                  <td>{r.n}</td>
                  <td>{acc(r.hits, r.n)}</td>
                  <td className="muted">{r.n ? `${fmtPct(a)}–${fmtPct(b)}` : '—'}</td>
                  <td>
                    {acc(r.sigHits, r.sigN)} <span className="muted small">({r.sigN})</span>
                  </td>
                  <td className={tone(r.bankAll.at(-1)!)}>{signed(r.bankAll.at(-1)!)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {result && (
        <p className="muted small">
          Se as faixas prováveis das três se sobrepõem, a diferença ainda pode ser sorte. Só vale trocar de estratégia quando uma fica claramente acima das outras
          com centenas de leituras.
        </p>
      )}
    </div>
  );
}

const rate = (s: Summary) => (s.n ? s.hits / s.n : 0);

export function Scoreboard({ session, global, memory, useGlobal, sessionsUsed, strategy, onCompare }: Props) {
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

      <StrategyCompare strategy={strategy} onCompare={onCompare} total={global.predicted} />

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
