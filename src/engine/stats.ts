import type { EvalRecord, Outcome } from './types.ts';
import { BUCKETS, INDICATORS, SIGNAL_THRESHOLD, bucketOf } from './meta.ts';
import { dirOf, P_COLOR, P_ZERO } from './roulette.ts';
import type { Tally } from './memory.ts';

// ---------------------------------------------------------------------------
// Funções estatísticas
// ---------------------------------------------------------------------------

/** Função de distribuição acumulada da normal padrão. */
export function normCdf(z: number): number {
  // Abramowitz & Stegun 7.1.26
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

/** Intervalo de confiança de Wilson (95%) para uma proporção. */
export function wilson(hits: number, n: number, z = 1.96): [number, number] {
  if (n === 0) return [0, 1];
  const p = hits / n;
  const d = 1 + (z * z) / n;
  const c = p + (z * z) / (2 * n);
  const m = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [(c - m) / d, (c + m) / d];
}

/** p-valor bilateral de "acertos ≠ 50%" (binomial exata até 400, normal acima). */
export function binomPValue(hits: number, n: number): number {
  if (n === 0) return 1;
  const dev = Math.abs(hits - n / 2);
  if (n > 400) {
    const z = (dev - 0.5) / Math.sqrt(n / 4);
    return Math.min(1, 2 * (1 - normCdf(Math.max(0, z))));
  }
  // pmf em escala log, por recorrência
  let logp = n * Math.log(0.5);
  let total = 0;
  for (let k = 0; k <= n; k++) {
    if (k > 0) logp += Math.log((n - k + 1) / k);
    if (Math.abs(k - n / 2) >= dev - 1e-9) total += Math.exp(logp);
  }
  return Math.min(1, total);
}

// ---------------------------------------------------------------------------
// Placar de acertos
// ---------------------------------------------------------------------------

export interface Summary {
  /** Rodadas em que havia previsão (inclui as que deram zero). */
  predicted: number;
  /** Previsões avaliadas (sem zero) e acertos. */
  n: number;
  hits: number;
  /** Zeros que caíram quando havia previsão (perde a aposta). */
  zeros: number;
  /** Só sinais fortes. */
  sigN: number;
  sigHits: number;
  sigZeros: number;
  /** Banca simulada (1 ficha por aposta, paga 1:1, zero perde): valor após cada rodada. */
  bankAll: number[];
  bankSig: number[];
  /** Acerto móvel das últimas 30 previsões. */
  rolling: (number | null)[];
  buckets: Tally[];
  perIndicator: Tally[];
}

export function summarize(recs: EvalRecord[]): Summary {
  const s: Summary = {
    predicted: 0, n: 0, hits: 0, zeros: 0, sigN: 0, sigHits: 0, sigZeros: 0,
    bankAll: [0], bankSig: [0], rolling: [],
    buckets: BUCKETS.map(() => ({ n: 0, hits: 0 })),
    perIndicator: INDICATORS.map(() => ({ n: 0, hits: 0 })),
  };
  const window: number[] = [];
  let bankA = 0, bankS = 0;
  for (const r of recs) {
    const od = dirOf(r.out);
    if (r.dir !== 0) {
      s.predicted++;
      const win = r.dir === od;
      bankA += win ? 1 : -1;
      if (od === 0) s.zeros++;
      else {
        s.n++;
        if (win) s.hits++;
        const b = s.buckets[bucketOf(Math.abs(r.score))];
        b.n++;
        if (win) b.hits++;
      }
      if (r.signal) {
        bankS += win ? 1 : -1;
        if (od === 0) s.sigZeros++;
        else {
          s.sigN++;
          if (win) s.sigHits++;
        }
      }
      if (od !== 0) {
        window.push(win ? 1 : 0);
        if (window.length > 30) window.shift();
      }
    }
    if (od !== 0) {
      r.votes.forEach((v, idx) => {
        if (v === 0) return;
        s.perIndicator[idx].n++;
        if (v === od) s.perIndicator[idx].hits++;
      });
    }
    s.bankAll.push(bankA);
    s.bankSig.push(bankS);
    s.rolling.push(window.length >= 10 ? window.reduce((a, b) => a + b, 0) / window.length : null);
  }
  return s;
}

export function mergeEvals(all: Map<string, EvalRecord[]>): EvalRecord[] {
  return [...all.values()].flat();
}

export type Verdict = { level: 'none' | 'weak' | 'above' | 'below'; text: string };

/** Conclusão honesta sobre o placar. */
export function verdict(hits: number, n: number): Verdict {
  if (n < 30) return { level: 'none', text: `Ainda poucas previsões (${n}). Com menos de 30 não dá para tirar conclusão; o ideal é passar de 300.` };
  const p = binomPValue(hits, n);
  const acc = hits / n;
  const [lo, hi] = wilson(hits, n);
  const ic = `faixa provável do acerto real: ${Math.round(lo * 100)}% a ${Math.round(hi * 100)}%`;
  if (p < 0.01 && acc > 0.5) return { level: 'above', text: `Acerto de ${Math.round(acc * 100)}% em ${n} previsões, acima do acaso com força estatística (p = ${p.toFixed(3)}; ${ic}). Continue registrando para confirmar.` };
  if (p < 0.01 && acc < 0.5) return { level: 'below', text: `Acerto de ${Math.round(acc * 100)}% em ${n} previsões, abaixo do acaso (p = ${p.toFixed(3)}; ${ic}). As leituras estão erradas com frequência; o inverso delas teria acertado mais.` };
  if (p < 0.05) return { level: 'weak', text: `Acerto de ${Math.round(acc * 100)}% em ${n} previsões. Indício fraco (p = ${p.toFixed(3)}; ${ic}). Pode ser sorte; precisa de mais rodadas.` };
  return { level: 'none', text: `Acerto de ${Math.round(acc * 100)}% em ${n} previsões, compatível com o acaso (p = ${p.toFixed(2)}; ${ic}). Até agora não há evidência de vantagem sobre 50%.` };
}

// ---------------------------------------------------------------------------
// Estatísticas da sequência
// ---------------------------------------------------------------------------

export interface SeqStats {
  total: number;
  black: number;
  red: number;
  zero: number;
  longestB: number;
  longestR: number;
  current: { color: Outcome | null; k: number };
  /** runs[k] = quantas sequências de exatamente k iguais (k = 1..10, 10 = 10+). */
  runs: number[];
  totalRuns: number;
  /** Teste de sequências (Wald–Wolfowitz): z e p-valor. */
  runsTest: { z: number; p: number; expected: number; observed: number } | null;
  /** Qui-quadrado de equilíbrio preto/vermelho/zero vs. roleta europeia. */
  chi: { x2: number; p: number } | null;
  sinceZero: number | null;
  zeroGaps: number[];
}

export function seqStats(seqs: Outcome[][]): SeqStats {
  const st: SeqStats = {
    total: 0, black: 0, red: 0, zero: 0, longestB: 0, longestR: 0,
    current: { color: null, k: 0 }, runs: new Array(11).fill(0), totalRuns: 0,
    runsTest: null, chi: null, sinceZero: null, zeroGaps: [],
  };
  let n1 = 0, n2 = 0, R = 0;
  for (const seq of seqs) {
    let runColor: Outcome | null = null;
    let runLen = 0;
    let lastZero = -1;
    // runs test usa a sequência sem zeros
    let prevNZ: Outcome | null = null;
    const closeRun = () => {
      if (runColor && runLen > 0) {
        st.runs[Math.min(runLen, 10)]++;
        st.totalRuns++;
        if (runColor === 'B') st.longestB = Math.max(st.longestB, runLen);
        else st.longestR = Math.max(st.longestR, runLen);
      }
    };
    seq.forEach((o, i) => {
      st.total++;
      if (o === 'B') st.black++;
      else if (o === 'R') st.red++;
      else {
        st.zero++;
        if (lastZero >= 0) st.zeroGaps.push(i - lastZero);
        lastZero = i;
      }
      if (o === 'Z') {
        closeRun();
        runColor = null;
        runLen = 0;
        return;
      }
      if (o === 'B') n1++;
      else n2++;
      if (o !== prevNZ) R++;
      prevNZ = o;
      if (o === runColor) runLen++;
      else {
        closeRun();
        runColor = o;
        runLen = 1;
      }
    });
    closeRun();
  }
  const last = seqs[seqs.length - 1] ?? [];
  if (last.length) {
    const lastO = last[last.length - 1];
    if (lastO !== 'Z') {
      let k = 0;
      for (let i = last.length - 1; i >= 0 && last[i] === lastO; i--) k++;
      st.current = { color: lastO, k };
    }
    const lz = last.lastIndexOf('Z');
    st.sinceZero = lz >= 0 ? last.length - 1 - lz : null;
  }
  const N = n1 + n2;
  if (n1 >= 5 && n2 >= 5) {
    const mu = (2 * n1 * n2) / N + 1;
    const v = (2 * n1 * n2 * (2 * n1 * n2 - N)) / (N * N * (N - 1));
    const z = (R - mu) / Math.sqrt(v);
    st.runsTest = { z, p: 2 * (1 - normCdf(Math.abs(z))), expected: mu, observed: R };
  }
  if (st.total >= 20) {
    const e = [st.total * P_COLOR, st.total * P_COLOR, st.total * P_ZERO];
    const o = [st.black, st.red, st.zero];
    const x2 = o.reduce((s, oi, i) => s + (oi - e[i]) ** 2 / e[i], 0);
    st.chi = { x2, p: Math.exp(-x2 / 2) }; // 2 graus de liberdade
  }
  return st;
}

export { SIGNAL_THRESHOLD };
