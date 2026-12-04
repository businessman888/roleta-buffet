import { useMemo, useState, type MouseEvent } from 'react';
import type { EvalRecord, Prediction, Spin } from '../engine/types.ts';
import type { Overlays } from '../engine/overlays.ts';
import { lineAt } from '../engine/series.ts';
import { dirLabel, LABEL } from '../engine/roulette.ts';
import type { Settings } from '../settings.ts';
import { fmtPct, useWidth } from '../hooks.ts';

export const COLORS = {
  B: '#141414',
  R: '#d4202c',
  Z: '#12a150',
  hit: '#f2b705',
  miss: '#dcd8cf',
  mmFast: '#2563eb',
  mmSlow: '#f97316',
  bb: '#38bdf8',
  level: '#64748b',
  lta: '#0d9488',
  ltb: '#db2777',
  fig: '#9333ea',
  piramide: '#7c3aed',
  v: '#0891b2',
  zz: '#a8a29e',
  grid: '#ece8df',
  gridStrong: '#d9d3c6',
  axis: '#8a857b',
};

interface Props {
  spins: Spin[];
  prices: number[];
  overlays: Overlays;
  next: Prediction | null;
  evals: EvalRecord[];
  settings: Settings;
}

const H = 440;
const PAD = { l: 40, r: 70, t: 20, b: 44 };

/** Monta um caminho SVG a partir de uma série com buracos (null). */
function pathOf(values: (number | null)[], from: number, to: number, x: (i: number) => number, y: (v: number) => number) {
  let d = '';
  let pen = false;
  for (let i = from; i <= to; i++) {
    const v = values[i];
    if (v === null || v === undefined) {
      pen = false;
      continue;
    }
    d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
    pen = true;
  }
  return d;
}

/** Área entre duas séries (banda de Bollinger). */
function bandPath(up: (number | null)[], lo: (number | null)[], from: number, to: number, x: (i: number) => number, y: (v: number) => number) {
  const idx: number[] = [];
  for (let i = from; i <= to; i++) if (up[i] != null && lo[i] != null) idx.push(i);
  if (idx.length < 2) return '';
  const top = idx.map((i) => `${x(i).toFixed(1)},${y(up[i] as number).toFixed(1)}`);
  const bottom = idx.reverse().map((i) => `${x(i).toFixed(1)},${y(lo[i] as number).toFixed(1)}`);
  return `M${top.join('L')}L${bottom.join('L')}Z`;
}

function niceStep(span: number, target: number) {
  const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];
  return steps.find((s) => span / s <= target) ?? 2000;
}

export function Chart(props: Props) {
  const [ref, width] = useWidth<HTMLDivElement>(900);
  return (
    <div className="chart-wrap" ref={ref}>
      {props.settings.mode === 'linha' ? <LineChart {...props} W={width} /> : <CandleChart {...props} W={width} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Gráfico de linha (rodada a rodada)
// ---------------------------------------------------------------------------

function LineChart({ spins, prices, overlays: ov, next, evals, settings: s, W }: Props & { W: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const n = spins.length;
  const start = s.windowSize ? Math.max(0, n - s.windowSize) : 0;
  // abre espaço à direita para a projeção das figuras em formação
  const forming = s.show.shapes ? ov.forming.filter((f) => f.state === 'formando') : [];
  const ahead = Math.min(8, Math.max(1, ...forming.map((f) => f.remaining)));
  const span = n + ahead - start;
  const plotW = W - PAD.l - PAD.r;
  const plotH = H - PAD.t - PAD.b;

  const [lo, hi] = useMemo(() => {
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = start; i <= n; i++) {
      lo = Math.min(lo, prices[i]);
      hi = Math.max(hi, prices[i]);
    }
    if (next?.dir) {
      lo = Math.min(lo, prices[n] + next.dir);
      hi = Math.max(hi, prices[n] + next.dir);
    }
    if (s.show.shapes) {
      for (const f of ov.forming) {
        lo = Math.min(lo, f.target);
        hi = Math.max(hi, f.target);
      }
    }
    if (s.show.bb) {
      for (let i = start; i <= n; i++) {
        if (ov.bbUp[i] !== null) hi = Math.max(hi, ov.bbUp[i] as number);
        if (ov.bbLo[i] !== null) lo = Math.min(lo, ov.bbLo[i] as number);
      }
    }
    if (hi - lo < 8) {
      const mid = (hi + lo) / 2;
      lo = mid - 4;
      hi = mid + 4;
    }
    return [Math.floor(lo) - 1, Math.ceil(hi) + 2];
  }, [prices, start, n, next, s.show.bb, s.show.shapes, ov]);

  const x = (i: number) => PAD.l + ((i - start) / Math.max(1, span)) * plotW;
  const y = (p: number) => PAD.t + ((hi - p) / (hi - lo)) * plotH;
  const yStep = niceStep(hi - lo, 14);
  const xStep = niceStep(span, Math.max(4, Math.floor(plotW / 70)));
  const dots = span <= 160;
  const sw = span <= 60 ? 2.6 : span <= 200 ? 2 : 1.4;
  const P = prices[n];

  const onMove = (e: MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const i = Math.round(start + ((mx - PAD.l) / plotW) * span);
    setHover(i >= start && i <= n ? i : null);
  };

  const levels: number[] = [];
  for (let p = lo; p <= hi; p++) levels.push(p);

  const lines = [ov.channel.upper, ov.channel.lower].filter((l) => l !== null);
  const pat = ov.pattern;
  const shapes = s.show.shapes ? ov.shapes.filter((d) => d.right.i > start) : [];
  // só os três últimos desenhos ganham nome, para não poluir
  const named = new Set(shapes.slice(-3));
  const lineColor = (side: 'cima' | 'baixo') => (side === 'baixo' ? COLORS.lta : COLORS.ltb);
  const hoverEval = hover !== null && hover > 0 ? evals[hover - 1] : undefined;

  return (
    <>
      <svg width={W} height={H} onMouseMove={onMove} onMouseLeave={() => setHover(null)} className="chart-svg" role="img" aria-label="Gráfico da sessão">
        <defs>
          <clipPath id="plot">
            <rect x={PAD.l} y={PAD.t - 4} width={plotW + 8} height={plotH + 8} />
          </clipPath>
        </defs>

        {/* linhas do "caderno": uma por nível */}
        {levels.map((p) => (
          <g key={p}>
            <line x1={PAD.l} x2={PAD.l + plotW} y1={y(p)} y2={y(p)} stroke={p === 0 ? COLORS.gridStrong : COLORS.grid} strokeWidth={p === 0 ? 1.5 : 1} />
            {p % yStep === 0 && (
              <text x={PAD.l - 8} y={y(p) + 4} textAnchor="end" className="axis-label">
                {p}
              </text>
            )}
          </g>
        ))}
        {/* eixo x */}
        {Array.from({ length: Math.floor(n / xStep) + 1 }, (_, k) => k * xStep)
          .filter((i) => i >= start)
          .map((i) => (
            <g key={i}>
              <line x1={x(i)} x2={x(i)} y1={PAD.t} y2={PAD.t + plotH} stroke={COLORS.grid} strokeDasharray="2 4" />
              <text x={x(i)} y={H - 8} textAnchor="middle" className="axis-label">
                {i}
              </text>
            </g>
          ))}

        <g clipPath="url(#plot)">
          {/* Bollinger */}
          {s.show.bb && (
            <>
              <path d={bandPath(ov.bbUp, ov.bbLo, start, n, x, y)} fill="rgba(56,189,248,0.08)" stroke="none" />
              <path d={pathOf(ov.bbUp, start, n, x, y)} stroke={COLORS.bb} fill="none" strokeWidth={1} />
              <path d={pathOf(ov.bbLo, start, n, x, y)} stroke={COLORS.bb} fill="none" strokeWidth={1} />
              <path d={pathOf(ov.bbMid, start, n, x, y)} stroke={COLORS.bb} fill="none" strokeWidth={1} strokeDasharray="3 3" />
            </>
          )}

          {/* Pirâmides e V que apareceram */}
          {shapes.map((d) => {
            const color = COLORS[d.kind];
            return (
              <g key={`${d.kind}-${d.apex.i}`}>
                <polygon
                  points={[d.left, d.apex, d.right].map((p) => `${x(p.i)},${y(p.p)}`).join(' ')}
                  fill={color}
                  fillOpacity={d.equal ? 0.13 : 0.07}
                  stroke={color}
                  strokeOpacity={0.5}
                  strokeWidth={1}
                />
                {d.equal &&
                  [d.left, d.right].map((p) => <rect key={p.i} x={x(p.i) - 3} y={y(p.p) - 3} width={6} height={6} fill="none" stroke={color} strokeWidth={1.4} />)}
              </g>
            );
          })}

          {/* Suportes e resistências */}
          {s.show.niveis &&
            ov.levels.map((l) => (
              <g key={l.p}>
                <line x1={PAD.l} x2={PAD.l + plotW} y1={y(l.p)} y2={y(l.p)} stroke={COLORS.level} strokeDasharray="6 4" strokeWidth={1.3} />
              </g>
            ))}

          {/* ZigZag */}
          {s.show.zz && ov.pivots.length > 0 && (
            <polyline
              points={[...ov.pivots.map((p) => [p.i, p.p]), [n, P]].map(([i, p]) => `${x(i)},${y(p)}`).join(' ')}
              fill="none"
              stroke={COLORS.zz}
              strokeWidth={1.2}
              strokeDasharray="1 3"
            />
          )}

          {/* Médias móveis */}
          {s.show.mm && (
            <>
              <path d={pathOf(ov.mmSlow, start, n, x, y)} stroke={COLORS.mmSlow} fill="none" strokeWidth={1.6} opacity={0.85} />
              <path d={pathOf(ov.mmFast, start, n, x, y)} stroke={COLORS.mmFast} fill="none" strokeWidth={1.6} opacity={0.85} />
            </>
          )}

          {/* Linhas, canais e triângulos */}
          {s.show.lt &&
            lines.map((l) => {
              const x0 = Math.max(l.a.i, start);
              return (
                <line key={l.side} x1={x(x0)} y1={y(lineAt(l, x0))} x2={x(n + 1)} y2={y(lineAt(l, n + 1))} stroke={lineColor(l.side)} strokeWidth={1.6} />
              );
            })}

          {/* Figura ativa */}
          {s.show.fig && pat && (
            <g>
              <polyline
                points={pat.points.map((p) => `${x(p.i)},${y(p.p)}`).join(' ')}
                fill="none"
                stroke={COLORS.fig}
                strokeWidth={2.4}
                opacity={0.35}
              />
              <line x1={x(pat.points[0].i)} x2={x(n + 1)} y1={y(pat.neck)} y2={y(pat.neck)} stroke={COLORS.fig} strokeDasharray="4 3" strokeWidth={1.2} />
              {pat.points.map((p) => (
                <circle key={p.i} cx={x(p.i)} cy={y(p.p)} r={4.5} fill="none" stroke={COLORS.fig} strokeWidth={1.5} />
              ))}
              <text
                x={x(pat.points[Math.floor(pat.points.length / 2)].i)}
                y={y(pat.dir < 0 ? Math.max(...pat.points.map((p) => p.p)) : Math.min(...pat.points.map((p) => p.p))) + (pat.dir < 0 ? -12 : 20)}
                textAnchor="middle"
                className="ov-label fig-label"
                fill={COLORS.fig}
              >
                {pat.label}
              </text>
            </g>
          )}

          {/* O gráfico das rodadas */}
          {spins.slice(start, n).map((sp, k) => {
            const i = start + k + 1;
            return <line key={i} x1={x(i - 1)} y1={y(prices[i - 1])} x2={x(i)} y2={y(prices[i])} stroke={COLORS[sp.o]} strokeWidth={sw} strokeLinecap="round" />;
          })}
          {dots &&
            spins.slice(start, n).map((sp, k) => {
              const i = start + k + 1;
              return sp.o === 'Z' ? (
                <circle key={i} cx={x(i)} cy={y(prices[i])} r={4.5} fill={COLORS.Z} stroke="#fff" strokeWidth={1.5} />
              ) : (
                <circle key={i} cx={x(i)} cy={y(prices[i])} r={2.4} fill={COLORS[sp.o]} />
              );
            })}
          {!dots &&
            spins.slice(start, n).map((sp, k) =>
              sp.o === 'Z' ? <circle key={k} cx={x(start + k + 1)} cy={y(prices[start + k + 1])} r={3} fill={COLORS.Z} /> : null,
            )}

          {/* Figuras em formação: onde o lado direito fecharia */}
          {forming.map((f) => {
            const color = COLORS[f.kind];
            const end = n + Math.min(ahead, f.remaining);
            return (
              <g key={f.scale}>
                <line x1={x(f.base.i)} y1={y(f.target)} x2={x(end)} y2={y(f.target)} stroke={color} strokeDasharray="2 3" strokeWidth={1.4} />
                <polyline
                  points={`${x(f.base.i)},${y(f.base.p)} ${x(f.apex.i)},${y(f.apex.p)}`}
                  fill="none"
                  stroke={color}
                  strokeWidth={5}
                  strokeOpacity={0.22}
                />
                <line x1={x(n)} y1={y(P)} x2={x(end)} y2={y(f.target)} stroke={color} strokeDasharray="6 4" strokeWidth={1.8} />
                <circle cx={x(end)} cy={y(f.target)} r={4.5} fill="none" stroke={color} strokeWidth={2} />
              </g>
            );
          })}

          {/* Projeção da próxima rodada */}
          {next && n > 0 && next.dir !== 0 && (
            <g className="projection">
              <line
                x1={x(n)}
                y1={y(P)}
                x2={x(n + 1)}
                y2={y(P + next.dir)}
                stroke={COLORS[next.dir > 0 ? 'B' : 'R']}
                strokeWidth={2.6}
                strokeDasharray="5 4"
                opacity={next.signal ? 1 : 0.55}
              />
              <circle className="pulse" cx={x(n + 1)} cy={y(P + next.dir)} r={5} fill={COLORS[next.dir > 0 ? 'B' : 'R']} opacity={next.signal ? 1 : 0.6} />
            </g>
          )}
          {n > 0 && <circle cx={x(n)} cy={y(P)} r={4} fill="#fff" stroke={COLORS[spins[n - 1].o]} strokeWidth={2.2} />}
        </g>

        {/* Rótulos fora do recorte */}
        {s.show.lt &&
          lines.map((l) => {
            const ly = Math.min(PAD.t + plotH, Math.max(PAD.t, y(lineAt(l, n + 1))));
            return (
              <text key={l.side} x={x(n) - 4} y={ly + (l.side === 'baixo' ? 14 : -6)} textAnchor="end" className="ov-label fig-label" fill={lineColor(l.side)}>
                {l.name}
              </text>
            );
          })}
        {s.show.lt && ov.channel.label && (
          <text x={PAD.l + 6} y={PAD.t + 12} className="ov-label fig-label" fill={COLORS.lta}>
            Linhas: {ov.channel.label.toLowerCase()}
          </text>
        )}
        {shapes
          .filter((d) => named.has(d))
          .map((d) => (
            <text
              key={`${d.kind}-${d.apex.i}`}
              x={x(d.apex.i)}
              y={y(d.apex.p) + (d.kind === 'piramide' ? -8 : 17)}
              textAnchor="middle"
              className="ov-label fig-label"
              fill={COLORS[d.kind]}
            >
              {d.kind === 'piramide' ? 'pirâmide' : 'V'}
              {d.equal ? ' =' : ''}
            </text>
          ))}
        {forming.map((f) => (
          <text
            key={f.scale}
            x={x(n + Math.min(ahead, f.remaining)) + 6}
            y={y(f.target) + (f.kind === 'piramide' ? 17 : -9)}
            textAnchor="end"
            className="ov-label fig-label"
            fill={COLORS[f.kind]}
          >
            alvo {f.target}
          </text>
        ))}
        {s.show.niveis &&
          ov.levels.map((l) => (
            <text key={l.p} x={PAD.l + plotW + 22} y={y(l.p) + 4} className="ov-label" fill={COLORS.level}>
              {l.p > P ? 'R' : l.p < P ? 'S' : '='} {l.p} · {l.touches}×
            </text>
          ))}
        {next && n > 0 && next.dir !== 0 && (
          <g>
            <rect x={x(n + 1) + 8} y={y(P + next.dir) - 10} width={58} height={20} rx={10} fill={COLORS[next.dir > 0 ? 'B' : 'R']} opacity={next.signal ? 1 : 0.6} />
            <text x={x(n + 1) + 37} y={y(P + next.dir) + 4} textAnchor="middle" className="proj-label">
              {next.dir > 0 ? '▲' : '▼'} {fmtPct(Math.abs(next.score))}
            </text>
          </g>
        )}

        {/* Faixa de acertos */}
        {s.show.acertos && (
          <g>
            <text x={PAD.l - 8} y={PAD.t + plotH + 15} textAnchor="end" className="axis-label small">
              acerto
            </text>
            {evals.slice(start, n).map((r, k) => {
              if (r.dir === 0) return null;
              const i = start + k + 1;
              const win = (r.dir > 0 && r.out === 'B') || (r.dir < 0 && r.out === 'R');
              const w = Math.max(1.5, Math.min(8, plotW / span - 1.5));
              return (
                <rect
                  key={i}
                  x={x(i) - w / 2}
                  y={PAD.t + plotH + 8}
                  width={w}
                  height={r.signal ? 9 : 6}
                  rx={1}
                  fill={win ? COLORS.hit : COLORS.miss}
                />
              );
            })}
          </g>
        )}

        {/* Cursor */}
        {hover !== null && (
          <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={PAD.t + plotH} stroke="#1c1b19" strokeOpacity={0.25} />
        )}
      </svg>

      {hover !== null && (
        <div className="tooltip" style={{ left: Math.min(x(hover) + 14, W - 230), top: 24 }}>
          {hover === 0 ? (
            <div className="tt-title">Início da sessão · nível 0</div>
          ) : (
            <>
              <div className="tt-title">
                Rodada {hover} ·{' '}
                <span className={`tt-color c-${spins[hover - 1].o}`}>
                  {LABEL[spins[hover - 1].o]}
                  {spins[hover - 1].n !== undefined ? ` ${spins[hover - 1].n}` : ''}
                </span>
              </div>
              <div>Nível {prices[hover]}</div>
              {hoverEval && hoverEval.dir !== 0 ? (
                <div>
                  Previsão: {dirLabel(hoverEval.dir)} ({fmtPct(Math.abs(hoverEval.score))}
                  {hoverEval.signal ? ', forte' : ''}) →{' '}
                  {hoverEval.out === 'Z' ? 'zero (perde)' : (hoverEval.dir > 0) === (hoverEval.out === 'B') ? 'acertou' : 'errou'}
                </div>
              ) : (
                <div className="muted">Sem previsão nessa rodada</div>
              )}
              {s.show.mm && ov.mmFast[hover] != null && (
                <div className="muted">
                  MM8 {ov.mmFast[hover]!.toFixed(1)}
                  {ov.mmSlow[hover] != null ? ` · MM21 ${ov.mmSlow[hover]!.toFixed(1)}` : ''}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Velas (cada vela agrupa N rodadas)
// ---------------------------------------------------------------------------

interface Candle {
  k: number;
  a: number;
  b: number;
  open: number;
  close: number;
  high: number;
  low: number;
  blacks: number;
  reds: number;
  zeros: number;
  partial: boolean;
}

function CandleChart({ spins, prices, overlays: ov, next, settings: s, W }: Props & { W: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const g = s.candle;
  const n = spins.length;
  const candles = useMemo(() => {
    const out: Candle[] = [];
    for (let k = 0; k * g < n; k++) {
      const a = k * g;
      const b = Math.min(n, a + g);
      let high = -Infinity, low = Infinity, blacks = 0, reds = 0, zeros = 0;
      for (let i = a; i <= b; i++) {
        high = Math.max(high, prices[i]);
        low = Math.min(low, prices[i]);
      }
      for (let i = a; i < b; i++) {
        if (spins[i].o === 'B') blacks++;
        else if (spins[i].o === 'R') reds++;
        else zeros++;
      }
      out.push({ k, a, b, open: prices[a], close: prices[b], high, low, blacks, reds, zeros, partial: b - a < g });
    }
    return out;
  }, [spins, prices, g, n]);

  const visibleCount = s.windowSize ? Math.ceil(s.windowSize / g) : candles.length;
  const vis = candles.slice(-visibleCount);
  const plotW = W - PAD.l - PAD.r;
  const plotH = H - PAD.t - PAD.b;
  const slots = vis.length + 1;
  const step = plotW / Math.max(1, slots);
  let lo = vis.length ? Math.min(...vis.map((c) => c.low)) : 0;
  let hi = vis.length ? Math.max(...vis.map((c) => c.high)) : 0;
  if (hi - lo < 8) {
    const mid = (hi + lo) / 2;
    lo = mid - 4;
    hi = mid + 4;
  }
  lo = Math.floor(lo) - 1;
  hi = Math.ceil(hi) + 1;
  const y = (p: number) => PAD.t + ((hi - p) / (hi - lo)) * plotH;
  const cx = (j: number) => PAD.l + (j + 0.5) * step;
  const yStep = niceStep(hi - lo, 14);
  const bw = Math.max(3, Math.min(26, step * 0.62));
  const P = prices[n];
  const closes = vis.map((c) => c.close);
  const mm = closes.map((_, j) => (j >= 4 ? closes.slice(j - 4, j + 1).reduce((a, b) => a + b, 0) / 5 : null));
  const levels: number[] = [];
  for (let p = lo; p <= hi; p++) levels.push(p);
  const hc = hover !== null ? vis[hover] : null;

  return (
    <>
      <svg
        width={W}
        height={H}
        className="chart-svg"
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const j = Math.floor((e.clientX - rect.left - PAD.l) / step);
          setHover(j >= 0 && j < vis.length ? j : null);
        }}
        onMouseLeave={() => setHover(null)}
      >
        {levels.map((p) => (
          <g key={p}>
            <line x1={PAD.l} x2={PAD.l + plotW} y1={y(p)} y2={y(p)} stroke={p === 0 ? COLORS.gridStrong : COLORS.grid} />
            {p % yStep === 0 && (
              <text x={PAD.l - 8} y={y(p) + 4} textAnchor="end" className="axis-label">
                {p}
              </text>
            )}
          </g>
        ))}
        {s.show.niveis &&
          ov.levels.map((l) => (
            <g key={l.p}>
              <line x1={PAD.l} x2={PAD.l + plotW} y1={y(l.p)} y2={y(l.p)} stroke={COLORS.level} strokeDasharray="6 4" strokeWidth={1.3} />
              <text x={PAD.l + plotW + 22} y={y(l.p) + 4} className="ov-label" fill={COLORS.level}>
                {l.p > P ? 'R' : l.p < P ? 'S' : '='} {l.p} · {l.touches}×
              </text>
            </g>
          ))}
        {vis.map((c, j) => {
          const color = c.close > c.open ? COLORS.B : c.close < c.open ? COLORS.R : '#8a857b';
          const top = y(Math.max(c.open, c.close));
          const h = Math.max(2, Math.abs(y(c.open) - y(c.close)));
          return (
            <g key={c.k} opacity={c.partial ? 0.55 : 1}>
              <line x1={cx(j)} x2={cx(j)} y1={y(c.high)} y2={y(c.low)} stroke={color} strokeWidth={1.4} />
              <rect x={cx(j) - bw / 2} y={top} width={bw} height={h} fill={color} rx={1.5} strokeDasharray={c.partial ? '3 2' : undefined} />
              {c.zeros > 0 && <circle cx={cx(j)} cy={y(c.low) + 9} r={3.2} fill={COLORS.Z} />}
              {(j % Math.max(1, Math.ceil(vis.length / 12)) === 0 || j === vis.length - 1) && (
                <text x={cx(j)} y={H - 8} textAnchor="middle" className="axis-label">
                  {c.b}
                </text>
              )}
            </g>
          );
        })}
        {s.show.mm && (
          <path
            d={mm.reduce<string>((d, v, j) => (v === null ? d : `${d}${d ? 'L' : 'M'}${cx(j)},${y(v)}`), '')}
            stroke={COLORS.mmFast}
            fill="none"
            strokeWidth={1.6}
            opacity={0.8}
          />
        )}
        {next && next.dir !== 0 && n > 0 && (
          <g opacity={next.signal ? 1 : 0.6}>
            <line x1={cx(vis.length - 1) + bw / 2} x2={cx(vis.length)} y1={y(P)} y2={y(P + next.dir)} stroke={COLORS[next.dir > 0 ? 'B' : 'R']} strokeWidth={2.4} strokeDasharray="5 4" />
            <circle className="pulse" cx={cx(vis.length)} cy={y(P + next.dir)} r={5} fill={COLORS[next.dir > 0 ? 'B' : 'R']} />
            <text x={cx(vis.length)} y={y(P + next.dir) + (next.dir > 0 ? -12 : 20)} textAnchor="middle" className="ov-label" fill={COLORS[next.dir > 0 ? 'B' : 'R']}>
              próxima
            </text>
          </g>
        )}
        {hover !== null && <rect x={PAD.l + hover * step} y={PAD.t} width={step} height={plotH} fill="#1c1b19" opacity={0.05} />}
      </svg>
      {hc && (
        <div className="tooltip" style={{ left: Math.min(cx(hover!) + 16, W - 230), top: 24 }}>
          <div className="tt-title">
            Vela {hc.k + 1} · rodadas {hc.a + 1}–{hc.b}
            {hc.partial ? ' (em formação)' : ''}
          </div>
          <div>
            Abre {hc.open} · Máx {hc.high} · Mín {hc.low} · Fecha {hc.close}
          </div>
          <div className="muted">
            {hc.blacks} pretos · {hc.reds} vermelhos · {hc.zeros} zeros
          </div>
        </div>
      )}
    </>
  );
}
