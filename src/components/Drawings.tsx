import type { Prediction } from '../engine/types.ts';
import type { Channel } from '../engine/series.ts';
import type { Memory } from '../engine/memory.ts';
import { shapeName, type ShapeStat } from '../engine/shapes.ts';
import { dirLabel } from '../engine/roulette.ts';
import { fmtPct } from '../hooks.ts';

interface Props {
  next: Prediction;
  channel: Channel;
  memory: Memory | null;
  stats: ShapeStat[];
}

const cls = (d: number) => (d > 0 ? 'b' : 'r');

/** "O que está desenhado agora": cada desenho ativo, para onde aponta e como se saiu antes. */
export function Drawings({ next, channel, memory, stats }: Props) {
  const { shapes, pattern } = next;
  const empty = !shapes.length && !pattern && !channel.label;
  const fig = pattern ? memory?.figs.get(pattern.kind) : undefined;
  const figN = fig ? fig.cont + fig.brk : 0;

  return (
    <div className="drawings">
      <h3 className="section-title">Desenhos no gráfico agora</h3>
      {!empty && <p className="muted small">Cada desenho é um dos votos. A resposta continua sendo a Previsão final, lá em cima.</p>}
      {empty && <p className="muted small">Nenhuma pirâmide, V, figura ou canal ativo.</p>}

      {shapes.map((s) => {
        const st = stats.find((x) => x.kind === s.kind && x.scale === s.scale);
        return (
          <div key={s.scale} className={`drawing ${s.kind}`}>
            <div className="drawing-top">
              <b>
                {s.kind === 'piramide' ? '∧' : '∨'} {shapeName(s.kind, s.scale)} {s.state === 'formando' ? 'se formando' : 'fechou agora'}
              </b>
              <span className={`drawing-dir ${cls(s.expected)}`}>{dirLabel(s.expected)}</span>
            </div>
            <div>
              {s.state === 'formando' ? (
                <>
                  Alvo: nível <b>{s.target}</b> ({s.remaining === 1 ? 'falta 1 linha' : `faltam ${s.remaining} linhas`}). Daqui, numa roleta justa ela fecharia em{' '}
                  {fmtPct(s.chance)} das vezes.
                </>
              ) : (
                <>
                  As duas pontas ficaram no nível <b>{s.target}</b>. A leitura clássica é virar.
                </>
              )}
            </div>
            {st && st.n > 0 && (
              <div className="muted small">
                No seu histórico: fecharam {st.closed} de {st.n} ({fmtPct(st.closed / st.n)}) · no acaso puro seriam {fmtPct(st.expected / st.n)}.
              </div>
            )}
          </div>
        );
      })}

      {pattern && (
        <div className="drawing figure">
          <div className="drawing-top">
            <b>{pattern.label}</b>
            <span className={`drawing-dir ${cls(pattern.dir)}`}>{dirLabel(pattern.dir)}</span>
          </div>
          <div className="muted small">
            Leitura clássica: {dirLabel(pattern.dir)}.{' '}
            {figN ? `No seu histórico se cumpriu em ${fig!.cont} de ${figN} rodadas (${fmtPct(fig!.cont / figN)}).` : 'Ainda sem histórico.'}
          </div>
        </div>
      )}

      {channel.label && (
        <div className="drawing channel">
          <div className="drawing-top">
            <b>{channel.label}</b>
          </div>
          <div className="muted small">Linhas pelos dois últimos topos e fundos. Toque = voltar; rompimento = continuar.</div>
        </div>
      )}
    </div>
  );
}
