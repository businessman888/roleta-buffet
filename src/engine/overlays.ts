import { BB_LEN, MM_FAST, MM_SLOW } from './indicators.ts';
import { channelAt, detectPattern, levelsAt, sma, std, zigzag, type Channel, type Level, type Pattern, type Pivot } from './series.ts';
import { activeShapes, shapeHistory, type ActiveShape, type DrawnShape } from './shapes.ts';

export interface Overlays {
  mmFast: (number | null)[];
  mmSlow: (number | null)[];
  bbUp: (number | null)[];
  bbMid: (number | null)[];
  bbLo: (number | null)[];
  pivots: Pivot[];
  levels: Level[];
  channel: Channel;
  pattern: Pattern | null;
  /** Pirâmides e V que já apareceram na sessão. */
  shapes: DrawnShape[];
  /** Pirâmides e V em formação agora. */
  forming: ActiveShape[];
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
  return {
    mmFast,
    mmSlow,
    bbUp,
    bbMid,
    bbLo,
    pivots: zz.pivots,
    levels: t >= 10 ? levelsAt(zz, t) : [],
    channel: t >= 15 ? channelAt(zz, t) : { upper: null, lower: null, label: null },
    pattern: t >= 10 ? detectPattern(prices, t, zz) : null,
    shapes: shapeHistory(prices).drawn,
    forming: activeShapes(prices, t),
  };
}
