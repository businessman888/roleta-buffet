import type { Dir, EvalRecord, Family, Outcome, Prediction, Reading, Regime, Session } from './types.ts';
import { INDICATORS, SIGNAL_THRESHOLD } from './meta.ts';
import { INDICATOR_FNS, type Ctx } from './indicators.ts';
import { Memory } from './memory.ts';
import { efficiency, seriesOf, zigzag, type SessionSeries } from './series.ts';

const pct = (x: number) => `${Math.round(x * 100)}%`;

export function regimeAt(seq: Outcome[], prices: number[], t: number): Regime {
  const e = efficiency(seq, prices, t);
  if (!e) return { kind: 'indefinido', er: 0, dir: 0, text: 'Indefinido (precisa de 20 rodadas).' };
  const dir: Dir = e.net > 0 ? 1 : e.net < 0 ? -1 : 0;
  if (e.er >= 0.35) {
    return { kind: 'tendencia', er: e.er, dir, text: `Tendência de ${dir > 0 ? 'alta' : 'baixa'} (eficiência ${pct(e.er)}): sinais a favor do movimento pesam mais.` };
  }
  if (e.er <= 0.12) {
    return { kind: 'lateral', er: e.er, dir, text: `Lateral / consolidação (eficiência ${pct(e.er)}): sinais de reversão pesam mais.` };
  }
  return { kind: 'misto', er: e.er, dir, text: `Misto (eficiência ${pct(e.er)}): pesos normais.` };
}

function regimeFactor(family: Family, regime: Regime): number {
  if (family === 'neutral') return 1;
  if (regime.kind === 'tendencia') return family === 'trend' ? 1.4 : 0.6;
  if (regime.kind === 'lateral') return family === 'trend' ? 0.6 : 1.4;
  return 1;
}

/**
 * Faz a previsão da rodada t (a próxima), usando apenas seq[0..t-1] e a memória.
 * score = Σ(peso × direção × força) / Σ(peso dos indicadores disponíveis)
 */
export function predict(seq: Outcome[], series: SessionSeries, t: number, memory: Memory): Prediction {
  const { prices, prefMax, prefMin } = series;
  const zz = zigzag(prices, t);
  const ctx: Ctx = { seq, prices, prefMax, prefMin, t, zz, memory };
  const regime = regimeAt(seq, prices, t);
  let num = 0;
  let den = 0;
  const readings: Reading[] = INDICATORS.map((meta, idx) => {
    const raw = INDICATOR_FNS[meta.id](ctx);
    const rf = regimeFactor(raw.family, regime);
    const pf = memory.perfFactor(idx);
    const weight = meta.baseWeight * rf * pf;
    if (raw.available) {
      num += weight * raw.dir * raw.strength;
      den += weight;
    }
    return { id: meta.id, name: meta.name, ...raw, weight, regimeFactor: rf, perfFactor: pf };
  });
  const score = den > 0 ? num / den : 0;
  const dir: Dir = Math.abs(score) < 1e-9 ? 0 : score > 0 ? 1 : -1;
  return { dir, score, signal: Math.abs(score) >= SIGNAL_THRESHOLD, readings, regime };
}

/** Passa uma sessão inteira pelo motor: prevê cada rodada e depois aprende com ela. */
export function walkSession(s: Session, memory: Memory): { recs: EvalRecord[]; next: Prediction } {
  const seq = s.spins.map((x) => x.o);
  const series = seriesOf(seq);
  const recs: EvalRecord[] = [];
  for (let t = 0; t < seq.length; t++) {
    const pred = predict(seq, series, t, memory);
    recs.push({ i: t, dir: pred.dir, score: pred.score, signal: pred.signal, out: seq[t], votes: pred.readings.map((r) => r.dir) });
    memory.learn(seq, t, pred);
  }
  return { recs, next: predict(seq, series, seq.length, memory) };
}

export interface BaseRun {
  memory: Memory;
  evals: Map<string, EvalRecord[]>;
}

/** Processa as "outras" sessões (em ordem de criação). Pode ser guardado em cache. */
export function runBase(sessions: Session[], currentId: string | null, useGlobal: boolean): BaseRun {
  const memory = new Memory();
  const evals = new Map<string, EvalRecord[]>();
  if (useGlobal) {
    const others = sessions.filter((s) => s.id !== currentId).sort((a, b) => a.createdAt - b.createdAt);
    for (const s of others) evals.set(s.id, walkSession(s, memory).recs);
  }
  return { memory, evals };
}

export interface EngineOutput {
  /** Previsão para a próxima rodada da sessão atual. */
  next: Prediction | null;
  /** Avaliação rodada a rodada (previsão feita antes de cada rodada), por sessão. */
  evals: Map<string, EvalRecord[]>;
  /** Memória final (depois de todas as rodadas). */
  memory: Memory;
}

/** Continua a partir da base com a sessão atual (processada por último). */
export function runCurrent(base: BaseRun, current: Session | null): EngineOutput {
  const memory = base.memory.clone();
  const evals = new Map(base.evals);
  if (!current) return { next: null, evals, memory };
  const { recs, next } = walkSession(current, memory);
  evals.set(current.id, recs);
  return { next, evals, memory };
}

/**
 * "Walk-forward": cada rodada é prevista só com o que veio antes e só depois a memória aprende com ela.
 * Assim o placar mede acertos reais, fora da amostra. A sessão atual é processada por último.
 */
export function runEngine(sessions: Session[], currentId: string | null, useGlobal = true): EngineOutput {
  const current = sessions.find((s) => s.id === currentId) ?? null;
  return runCurrent(runBase(sessions, currentId, useGlobal), current);
}
