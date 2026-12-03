import type { Outcome, Prediction } from './types.ts';
import { dirOf } from './roulette.ts';
import { lastStreak } from './series.ts';
import { BUCKETS, INDICATORS, NGRAM_MAX, PERF_PRIOR, STREAK_MAX_KEY, bucketOf } from './meta.ts';

export interface Tally {
  n: number;
  hits: number;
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
  /** streak[k] = depois de k cores iguais seguidas: quantas vezes continuou / virou. */
  streak: { cont: number; brk: number }[] = Array.from({ length: STREAK_MAX_KEY + 1 }, () => ({ cont: 0, brk: 0 }));
  /** Padrão das últimas rodadas (ex.: "BRB") → contagem do que veio depois [preto, vermelho, zero]. */
  ngram = new Map<string, [number, number, number]>();
  /** Total de rodadas aprendidas. */
  spins = 0;

  clone(): Memory {
    const m = new Memory();
    m.track = this.track.map((x) => ({ ...x }));
    m.buckets = this.buckets.map((x) => ({ ...x }));
    m.streak = this.streak.map((x) => ({ ...x }));
    m.ngram = new Map([...this.ngram].map(([k, v]) => [k, [...v] as [number, number, number]]));
    m.spins = this.spins;
    return m;
  }

  /** Fator de peso pelo desempenho: acerto alto ganha peso (até 2×), acerto baixo perde (até 0,25×). */
  perfFactor(idx: number): number {
    const { n, hits } = this.track[idx];
    const acc = (hits + PERF_PRIOR / 2) / (n + PERF_PRIOR);
    return Math.min(2, Math.max(0.25, 1 + 8 * (acc - 0.5)));
  }

  /** Aprende com a rodada seq[t], dada a previsão feita antes dela. */
  learn(seq: Outcome[], t: number, pred: Prediction): void {
    const out = seq[t];
    const od = dirOf(out);
    this.spins++;

    if (od !== 0) {
      pred.readings.forEach((r, idx) => {
        if (r.dir === 0) return;
        this.track[idx].n++;
        if (r.dir === od) this.track[idx].hits++;
      });
      if (pred.dir !== 0) {
        const b = this.buckets[bucketOf(Math.abs(pred.score))];
        b.n++;
        if (pred.dir === od) b.hits++;
      }
      const { color, k } = lastStreak(seq, t);
      if (color) {
        const s = this.streak[Math.min(k, STREAK_MAX_KEY)];
        if (out === color) s.cont++;
        else s.brk++;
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
