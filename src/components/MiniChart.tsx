import { useWidth } from '../hooks.ts';

interface Series {
  values: (number | null)[];
  color: string;
  label: string;
}

interface Props {
  series: Series[];
  reference?: number;
  referenceLabel?: string;
  format?: (v: number) => string;
  fixedRange?: [number, number];
  height?: number;
  empty?: string;
}

/** Gráfico de linha simples para o placar. */
export function MiniChart({ series, reference, referenceLabel, format = String, fixedRange, height = 180, empty = 'Sem dados ainda.' }: Props) {
  const [ref, W] = useWidth<HTMLDivElement>(400);
  const len = Math.max(0, ...series.map((s) => s.values.length));
  const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  if (len < 2 || all.length < 2) {
    return (
      <div ref={ref} className="mini-empty" style={{ height }}>
        {empty}
      </div>
    );
  }
  let [lo, hi] = fixedRange ?? [Math.min(...all), Math.max(...all)];
  if (reference !== undefined && !fixedRange) {
    lo = Math.min(lo, reference);
    hi = Math.max(hi, reference);
  }
  if (hi === lo) {
    hi += 1;
    lo -= 1;
  }
  const pad = { l: 44, r: 10, t: 10, b: 20 };
  const x = (i: number) => pad.l + (i / (len - 1)) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + ((hi - v) / (hi - lo)) * (height - pad.t - pad.b);
  return (
    <div ref={ref} className="mini">
      <svg width={W} height={height}>
        {[lo, (lo + hi) / 2, hi].map((v, k) => (
          <g key={k}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="#ece8df" />
            <text x={pad.l - 6} y={y(v) + 4} textAnchor="end" className="axis-label small">
              {format(v)}
            </text>
          </g>
        ))}
        {reference !== undefined && (
          <g>
            <line x1={pad.l} x2={W - pad.r} y1={y(reference)} y2={y(reference)} stroke="#8a857b" strokeDasharray="4 4" />
            {referenceLabel && (
              <text x={W - pad.r} y={y(reference) - 5} textAnchor="end" className="axis-label small">
                {referenceLabel}
              </text>
            )}
          </g>
        )}
        {series.map((s) => {
          let d = '';
          let pen = false;
          s.values.forEach((v, i) => {
            if (v === null) {
              pen = false;
              return;
            }
            d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
            pen = true;
          });
          return <path key={s.label} d={d} stroke={s.color} strokeWidth={1.8} fill="none" />;
        })}
        <text x={pad.l} y={height - 4} className="axis-label small">
          rodada 0
        </text>
        <text x={W - pad.r} y={height - 4} textAnchor="end" className="axis-label small">
          {len - 1}
        </text>
      </svg>
      <div className="mini-legend">
        {series.map((s) => (
          <span key={s.label}>
            <i style={{ background: s.color }} /> {s.label}
          </span>
        ))}
      </div>
    </div>
  );
}
