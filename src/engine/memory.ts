import type { Outcome, Prediction } from './types.ts';
import { dirOf } from './roulette.ts';
import { lastStreak } from './series.ts';
import { BUCKETS, INDICATORS, LEG_MAX_KEY, NGRAM_MAX, PERF_PRIOR, STREAK_MAX_KEY, bucketOf } from './meta.ts';

export interface Tally {
  n: number;
  hits: number;
}

export type ContBreak = { cont: number; brk: number };

/** Fator de peso pelo desempenho: acerto alto ganha peso (até 2×), acerto baixo perde (até 0,25×). */
export function perfOf({ n, hits }: Tally): number {
  const acc = (hits + PERF_PRIOR / 2) / (n + PERF_PRIOR);
  return Math.min(2, Math.max(0.25, 1 + 8 * (acc - 0.5)));
}

export const shapeKey = (s: { scale: string; state: string }) => `${s.scale}:${s.state}`;

function count(map: Map<string, ContBreak>, key: string, followed: boolean): void {
  const c = map.get(key) ?? { cont: 0, brk: 0 };
  if (followed) c.cont++;
  else c.brk++;
  map.set(key, c);
}

/**
 * Memória aprendida com o histórico. Só é atualizada DEPOIS de cada rodada acontecer,
 * então toda previsão usa apenas o passado (sem "olhar o futuro").
 */
export class Memory {
  /** Desempenho de cada indicador (votos em rodadas sem zero). */
  track: Tally[] = INDICATORS.map(() => ({ n: 0, hits: 0 }));
  /** Desempenho da previsão final por faixa de força. */
  buckets: Tally[] = BUCKETS.map(() => ({ n: 0, hits: 0 }));
  /** Desempenho dos votos [a favor do movimento, contra o movimento]. */
  side: Tally[] = [{ n: 0, hits: 0 }, { n: 0, hits: 0 }];
  /** streak[k] = depois de k cores iguais seguidas: quantas vezes continuou / virou. */
  streak: ContBreak[] = Array.from({ length: STREAK_MAX_KEY + 1 }, () => ({ cont: 0, brk: 0 }));
  /** legs[L] = perna de L linhas na ponta: quantas vezes esticou mais uma / virou. */
  legs: ContBreak[] = Array.from({ length: LEG_MAX_KEY + 1 }, () => ({ cont: 0, brk: 0 }));
  /** Padrão das últimas rodadas (ex.: "BRB") → contagem do que veio depois [preto, vermelho, zero]. */
  ngram = new Map<string, [number, number, number]>();
  /** Por figura (M, W...): quantas vezes a rodada seguinte cumpriu a leitura clássica / não cumpriu. */
  figs = new Map<string, ContBreak>();
  /** Por fase de pirâmide/V ("tamanho:estado"): a rodada seguinte seguiu a simetria / não seguiu. */
  shapes = new Map<string, ContBreak>();
  /** Total de rodadas aprendidas. */
  spins = 0;

  clone(): Memory {
    const m = new Memory();
    m.track = this.track.map((x) => ({ ...x }));
    m.buckets = this.buckets.map((x) => ({ ...x }));
    m.side = this.side.map((x) => ({ ...x }));
    m.streak = this.streak.map((x) => ({ ...x }));
    m.legs = this.legs.map((x) => ({ ...x }));
    m.ngram = new Map([...this.ngram].map(([k, v]) => [k, [...v] as [number, number, number]]));
    m.figs = new Map([...this.figs].map(([k, v]) => [k, { ...v }]));
    m.shapes = new Map([...this.shapes].map(([k, v]) => [k, { ...v }]));
    m.spins = this.spins;
    return m;
  }

  perfFactor(idx: number): number {
    return perfOf(this.track[idx]);
  }

  /** Aprende com a rodada seq[t], dada a previsão feita antes dela. */
  learn(seq: Outcome[], t: number, pred: Prediction): void {
    const out = seq[t];
    const od = dirOf(out);
    this.spins++;

    if (od !== 0) {
      pred.readings.forEach((r, idx) => {
        if (r.dir === 0) return;
        const win = r.dir === od;
        this.track[idx].n++;
        if (win) this.track[idx].hits++;
        if (r.side) {
          const s = this.side[r.side === 'favor' ? 0 : 1];
          s.n++;
          if (win) s.hits++;
        }
      });
      if (pred.dir !== 0) {
        const b = this.buckets[bucketOf(Math.abs(pred.score))];
        b.n++;
        if (pred.dir === od) b.hits++;
      }
      if (pred.pattern) count(this.figs, pred.pattern.kind, od === pred.pattern.dir);
      for (const sh of pred.shapes) count(this.shapes, shapeKey(sh), od === sh.expected);
      const { color, k } = lastStreak(seq, t);
      if (color) {
        const s = this.streak[Math.min(k, STREAK_MAX_KEY)];
        if (out === color) s.cont++;
        else s.brk++;
      }
      if (pred.leg?.atTip && pred.leg.len > 0) {
        const l = this.legs[Math.min(pred.leg.len, LEG_MAX_KEY)];
        if (od === pred.leg.dir) l.cont++;
        else l.brk++;
      }
    }

    const slot = out === 'B' ? 0 : out === 'R' ? 1 : 2;
    for (let k = 1; k <= NGRAM_MAX && k <= t; k++) {
      const ctx = seq.slice(t - k, t).join('');
      let c = this.ngram.get(ctx);
      if (!c) {
        c = [0, 0, 0];
        this.ngram.set(ctx, c);
      }
      c[slot]++;
    }
  }
}
