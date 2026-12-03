import { BB_LEN, MM_FAST, MM_SLOW } from './indicators.ts';
import {
  detectPattern,
  levelsAt,
  sma,
  std,
  trendLines,
  zigzag,
  type Level,
  type Pattern,
  type Pivot,
  type TrendLine,
} from './series.ts';

export interface Overlays {
  mmFast: (number | null)[];
  mmSlow: (number | null)[];
  bbUp: (number | null)[];
  bbMid: (number | null)[];
  bbLo: (number | null)[];
  pivots: Pivot[];
  levels: Level[];
  lta: TrendLine | null;
  ltb: TrendLine | null;
  pattern: Pattern | null;
}

/** Tudo o que é desenhado sobre o gráfico da sessão (no instante atual). */
export function computeOverlays(prices: number[]): Overlays {
  const t = prices.length - 1;
  const series = (len: number, f: (i: number) => number) => prices.map((_, i) => (i >= len - 1 ? f(i) : null));
  const mmFast = series(MM_FAST, (i) => sma(prices, i, MM_FAST));
  const mmSlow = series(MM_SLOW, (i) => sma(prices, i, MM_SLOW));
  const bbMid = series(BB_LEN, (i) => sma(prices, i, BB_LEN));
  const bbSd = series(BB_LEN, (i) => std(prices, i, BB_LEN));
  const bbUp = bbMid.map((m, i) => (m === null ? null : m + 2 * (bbSd[i] as number)));
  const bbLo = bbMid.map((m, i) => (m === null ? null : m - 2 * (bbSd[i] as number)));
  const zz = zigzag(prices, t);
  const { lta, ltb } = trendLines(zz, t);
  return {
    mmFast,
    mmSlow,
    bbUp,
    bbMid,
    bbLo,
    pivots: zz.pivots,
    levels: t >= 10 ? levelsAt(zz, t) : [],
    lta: t >= 15 ? lta : null,
    ltb: t >= 15 ? ltb : null,
    pattern: t >= 10 ? detectPattern(prices, t, zz) : null,
  };
}
