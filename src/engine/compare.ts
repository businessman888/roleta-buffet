import type { Session, Strategy } from './types.ts';
import { runEngine } from './engine.ts';
import { mergeEvals, summarize, type Summary } from './stats.ts';

export const STRATEGIES: Strategy[] = ['auto', 'seguir', 'quebra'];

/** Roda o histórico inteiro com cada estratégia e devolve o placar de cada uma. */
export function compareStrategies(sessions: Session[], currentId: string | null, useGlobal: boolean): Record<Strategy, Summary> {
  const out = {} as Record<Strategy, Summary>;
  for (const st of STRATEGIES) out[st] = summarize(mergeEvals(runEngine(sessions, currentId, useGlobal, st).evals));
  return out;
}
