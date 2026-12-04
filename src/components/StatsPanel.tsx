import { useMemo, useState } from 'react';
import type { Outcome } from '../engine/types.ts';
import { seqStats } from '../engine/stats.ts';
import { shapeName, shapeStats } from '../engine/shapes.ts';
import { colorWord, P_COLOR, P_ZERO } from '../engine/roulette.ts';
import { fmtNum, fmtPct } from '../hooks.ts';

interface Props {
  current: Outcome[];
  all: Outcome[][];
}

export function StatsPanel({ current, all }: Props) {
  const [scope, setScope] = useState<'sessao' | 'todas'>('sessao');
  const st = useMemo(() => seqStats(scope === 'sessao' ? [current] : all), [scope, current, all]);
  const shapes = useMemo(() => shapeStats(scope === 'sessao' ? [current] : all), [scope, current, all]);
  const nz = st.black + st.red;
  const maxRun = Math.max(1, ...st.runs.slice(1));

  return (
    <div className="stats">
      <div className="tab-toolbar">
        <div className="seg">
          <button className={scope === 'sessao' ? 'on' : ''} onClick={() => setScope('sessao')}>
            Esta sessão
          </button>
          <button className={scope === 'todas' ? 'on' : ''} onClick={() => setScope('todas')}>
            Todas as sessões
          </button>
        </div>
      </div>

      <div className="tiles">
        <div className="tile">
          <span className="tile-label">Rodadas</span>
          <span className="tile-value">{st.total}</span>
          <span className="tile-sub">{st.totalRuns} sequências de cor</span>
        </div>
        <div className="tile">
          <span className="tile-label">Pretos</span>
          <span className="tile-value">{st.black}</span>
          <span className="tile-sub">
            {st.total ? fmtPct(st.black / st.total, 1) : '—'} · esperado {fmtPct(P_COLOR, 1)}
          </span>
        </div>
        <div className="tile">
          <span className="tile-label">Vermelhos</span>
          <span className="tile-value red">{st.red}</span>
          <span className="tile-sub">
            {st.total ? fmtPct(st.red / st.total, 1) : '—'} · esperado {fmtPct(P_COLOR, 1)}
          </span>
        </div>
        <div className="tile">
          <span className="tile-label">Zeros</span>
          <span className="tile-value green">{st.zero}</span>
          <span className="tile-sub">
            {st.total ? fmtPct(st.zero / st.total, 1) : '—'} · esperado {fmtPct(P_ZERO, 1)}
          </span>
        </div>
      </div>

      <div className="shape-stats">
        <h4>Pirâmides e V: elas se completam?</h4>
        <table className="table">
          <thead>
            <tr>
              <th>Desenho</th>
              <th>Formações resolvidas</th>
              <th>Fecharam (pontas iguais)</th>
              <th>No seu histórico</th>
              <th>No acaso puro</th>
            </tr>
          </thead>
          <tbody>
            {shapes.map((s) => (
              <tr key={`${s.kind}-${s.scale}`}>
                <td>{shapeName(s.kind, s.scale)}</td>
                <td>{s.n}</td>
                <td>{s.closed}</td>
                <td>{s.n ? fmtPct(s.closed / s.n) : '—'}</td>
                <td className="muted">{s.n ? fmtPct(s.expected / s.n) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted small">
          Compare as duas últimas colunas. Muitas figuras fecham só pela geometria (quando falta pouco, é fácil chegar lá). Um desenho só tem valor se fechar bem mais
          vezes do que no acaso, e isso com dezenas de casos.
        </p>
      </div>

      <div className="two-col">
        <div>
          <h4>Tamanho das sequências (cores iguais seguidas)</h4>
          <table className="table runs">
            <thead>
              <tr>
                <th>Seguidas</th>
                <th>Vezes</th>
                <th></th>
                <th title="Numa roleta justa, metade das sequências tem 1, um quarto tem 2…">Esperado</th>
              </tr>
            </thead>
            <tbody>
              {st.runs.slice(1).map((count, k) => {
                const len = k + 1;
                const exp = len < 10 ? st.totalRuns * 0.5 ** len : st.totalRuns * 0.5 ** 9;
                return (
                  <tr key={len}>
                    <td>{len === 10 ? '10+' : len}</td>
                    <td>{count}</td>
                    <td className="bar-cell">
                      <span className="bar" style={{ width: `${(count / maxRun) * 100}%` }} />
                      <span className="bar exp" style={{ left: `${Math.min(100, (exp / maxRun) * 100)}%` }} />
                    </td>
                    <td className="muted">{fmtNum(exp, 1)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="muted small">
            Maior sequência: <b>{st.longestB}</b> pretos · <b>{st.longestR}</b> vermelhos. Atual:{' '}
            {st.current.color ? `${st.current.k} ${colorWord(st.current.color, st.current.k)}` : '—'}.
          </p>
        </div>

        <div>
          <h4>Essa roleta parece aleatória?</h4>
          <div className="test">
            <b>Teste de sequências (Wald–Wolfowitz)</b>
            {st.runsTest ? (
              <p>
                {st.runsTest.observed} trocas de cor contra {fmtNum(st.runsTest.expected, 1)} esperadas (z = {fmtNum(st.runsTest.z, 2)}, p ={' '}
                {fmtNum(st.runsTest.p, 3)}).{' '}
                {st.runsTest.p < 0.05
                  ? st.runsTest.z < 0
                    ? 'Menos trocas que o acaso: as cores estão "grudando" em sequências. Se isso se mantiver com mais rodadas, seguir a sequência pode ter vantagem real.'
                    : 'Mais trocas que o acaso: as cores alternam demais. Se isso se mantiver com mais rodadas, apostar na troca pode ter vantagem real.'
                  : 'Compatível com o acaso: as sequências têm o tamanho que se espera de rodadas independentes.'}
              </p>
            ) : (
              <p className="muted">Precisa de ao menos 5 pretos e 5 vermelhos.</p>
            )}
          </div>
          <div className="test">
            <b>Equilíbrio de cores (qui-quadrado)</b>
            {st.chi ? (
              <p>
                χ² = {fmtNum(st.chi.x2, 2)}, p = {fmtNum(st.chi.p, 3)}.{' '}
                {st.chi.p < 0.05
                  ? 'As proporções de preto/vermelho/zero fogem do esperado. Pode ser sorte de curto prazo ou viés; acompanhe com mais rodadas.'
                  : 'Proporções dentro do esperado para uma roleta europeia.'}
              </p>
            ) : (
              <p className="muted">Precisa de ao menos 20 rodadas.</p>
            )}
          </div>
          <div className="test">
            <b>Zeros</b>
            <p>
              {st.zeroGaps.length
                ? `Intervalo médio entre zeros: ${fmtNum(st.zeroGaps.reduce((a, b) => a + b, 0) / st.zeroGaps.length, 1)} rodadas (esperado ≈ 37). Maior intervalo: ${Math.max(...st.zeroGaps)}.`
                : 'Ainda não há dois zeros para medir o intervalo.'}{' '}
              {nz > 0 && st.sinceZero !== null && `Último zero há ${st.sinceZero} rodadas.`}
            </p>
          </div>
          <p className="muted small">
            p &lt; 0,05 significa "seria raro por acaso". Com muitos testes e poucas rodadas, resultados raros aparecem de vez em quando por sorte. Confirme com
            mais rodadas antes de confiar.
          </p>
        </div>
      </div>
    </div>
  );
}
