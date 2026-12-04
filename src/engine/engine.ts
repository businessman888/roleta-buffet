import type { Dir, EvalRecord, Outcome, Prediction, Reading, Regime, Session, Side, Strategy } from './types.ts';
import { INDICATORS, SIGNAL_THRESHOLD } from './meta.ts';
import { INDICATOR_FNS, type Ctx } from './indicators.ts';
import { Memory, perfOf } from './memory.ts';
import { detectPattern, efficiency, legAt, seriesOf, zigzag, type SessionSeries } from './series.ts';
import { activeShapes } from './shapes.ts';
import { dirOf } from './roulette.ts';

const pct = (x: number) => `${Math.round(x * 100)}%`;

export function regimeAt(seq: Outcome[], prices: number[], t: number): Regime {
  const e = efficiency(seq, prices, t);
  if (!e) return { kind: 'indefinido', er: 0, dir: 0, text: 'Indefinido (precisa de 20 rodadas).' };
  const dir: Dir = e.net > 0 ? 1 : e.net < 0 ? -1 : 0;
  if (e.er >= 0.35) {
    return { kind: 'tendencia', er: e.er, dir, text: `Tendência de ${dir > 0 ? 'alta' : 'baixa'} (eficiência ${pct(e.er)}).` };
  }
  if (e.er <= 0.12) {
    return { kind: 'lateral', er: e.er, dir, text: `Lateral / consolidação (eficiência ${pct(e.er)}).` };
  }
  return { kind: 'misto', er: e.er, dir, text: `Misto (eficiência ${pct(e.er)}).` };
}

/**
 * Peso extra de um voto conforme a estratégia e o lado (a favor / contra o movimento).
 * - seguir: a favor 1,6× · contra 0,4×
 * - quebra: a favor 0,4× · contra 1,6×
 * - auto: o regime (tendência → a favor 1,4×; lateral → contra 1,4×) × o desempenho histórico de cada lado
 */
export function strategyFactor(side: Side | null, strategy: Strategy, regime: Regime, memory: Memory): number {
  if (!side) return 1;
  const favor = side === 'favor';
  if (strategy === 'seguir') return favor ? 1.6 : 0.4;
  if (strategy === 'quebra') return favor ? 0.4 : 1.6;
  let f = 1;
  if (regime.kind === 'tendencia') f = favor ? 1.4 : 0.6;
  else if (regime.kind === 'lateral') f = favor ? 0.6 : 1.4;
  return f * perfOf(memory.side[favor ? 0 : 1]);
}

/** Direção do movimento atual: a cor da sequência em andamento (a última cor que saiu, ignorando zeros). */
function moveAt(seq: Outcome[], t: number): Dir {
  for (let i = t - 1; i >= 0; i--) if (seq[i] !== 'Z') return dirOf(seq[i]);
  return 0;
}

/**
 * Faz a previsão da rodada t (a próxima), usando apenas seq[0..t-1] e a memória.
 * score = Σ(peso × direção × força) / Σ(peso dos indicadores disponíveis)
 */
export function predict(seq: Outcome[], series: SessionSeries, t: number, memory: Memory, strategy: Strategy = 'auto'): Prediction {
  const { prices, prefMax, prefMin } = series;
  const zz = zigzag(prices, t);
  const leg = legAt(prices, t, zz);
  const move = moveAt(seq, t);
  const pattern = t >= 10 ? detectPattern(prices, t, zz) : null;
  const shapes = activeShapes(prices, t);
  const ctx: Ctx = { seq, prices, prefMax, prefMin, t, zz, leg, pattern, shapes, memory };
  const regime = regimeAt(seq, prices, t);
  let num = 0;
  let den = 0;
  const pull = { black: 0, red: 0 };
  const readings: Reading[] = INDICATORS.map((meta, idx) => {
    const raw = INDICATOR_FNS[meta.id](ctx);
    const side: Side | null = raw.dir === 0 || move === 0 ? null : raw.dir === move ? 'favor' : 'contra';
    const sf = strategyFactor(side, strategy, regime, memory);
    const pf = memory.perfFactor(idx);
    const weight = meta.baseWeight * sf * pf;
    let contrib = 0;
    if (raw.available) {
      contrib = weight * raw.dir * raw.strength;
      num += contrib;
      den += weight;
      if (contrib > 0) pull.black += contrib;
      else pull.red -= contrib;
    }
    return { id: meta.id, name: meta.name, ...raw, side, weight, strategyFactor: sf, perfFactor: pf, contrib };
  });
  const score = den > 0 ? num / den : 0;
  const dir: Dir = Math.abs(score) < 1e-9 ? 0 : score > 0 ? 1 : -1;
  return { dir, score, signal: Math.abs(score) >= SIGNAL_THRESHOLD, readings, regime, strategy, move, leg, pull, shapes, pattern };
}

/** Passa uma sessão inteira pelo motor: prevê cada rodada e depois aprende com ela. */
export function walkSession(s: Session, memory: Memory, strategy: Strategy = 'auto'): { recs: EvalRecord[]; next: Prediction } {
  const seq = s.spins.map((x) => x.o);
  const series = seriesOf(seq);
  const recs: EvalRecord[] = [];
  for (let t = 0; t < seq.length; t++) {
    const pred = predict(seq, series, t, memory, strategy);
    recs.push({ i: t, dir: pred.dir, score: pred.score, signal: pred.signal, out: seq[t], votes: pred.readings.map((r) => r.dir) });
    memory.learn(seq, t, pred);
  }
  return { recs, next: predict(seq, series, seq.length, memory, strategy) };
}

export interface BaseRun {
  memory: Memory;
  evals: Map<string, EvalRecord[]>;
}

/** Processa as "outras" sessões (em ordem de criação). Pode ser guardado em cache. */
export function runBase(sessions: Session[], currentId: string | null, useGlobal: boolean, strategy: Strategy = 'auto'): BaseRun {
  const memory = new Memory();
  const evals = new Map<string, EvalRecord[]>();
  if (useGlobal) {
    const others = sessions.filter((s) => s.id !== currentId).sort((a, b) => a.createdAt - b.createdAt);
    for (const s of others) evals.set(s.id, walkSession(s, memory, strategy).recs);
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
export function runCurrent(base: BaseRun, current: Session | null, strategy: Strategy = 'auto'): EngineOutput {
  const memory = base.memory.clone();
  const evals = new Map(base.evals);
  if (!current) return { next: null, evals, memory };
  const { recs, next } = walkSession(current, memory, strategy);
  evals.set(current.id, recs);
  return { next, evals, memory };
}

/**
 * "Walk-forward": cada rodada é prevista só com o que veio antes e só depois a memória aprende com ela.
 * Assim o placar mede acertos reais, fora da amostra. A sessão atual é processada por último.
 */
export function runEngine(sessions: Session[], currentId: string | null, useGlobal = true, strategy: Strategy = 'auto'): EngineOutput {
  const current = sessions.find((s) => s.id === currentId) ?? null;
  return runCurrent(runBase(sessions, currentId, useGlobal, strategy), current, strategy);
}
