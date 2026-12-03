import type { Dir, Outcome } from './types.ts';

/** Números vermelhos da roleta europeia (1 zero). */
export const RED_NUMBERS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

export const P_COLOR = 18 / 37;
export const P_ZERO = 1 / 37;

export function colorOfNumber(n: number): Outcome {
  if (n === 0) return 'Z';
  return RED_NUMBERS.has(n) ? 'R' : 'B';
}

export const dirOf = (o: Outcome): Dir => (o === 'B' ? 1 : o === 'R' ? -1 : 0);

export const LABEL: Record<Outcome, string> = { B: 'Preto', R: 'Vermelho', Z: 'Zero' };
export const LETTER: Record<Outcome, string> = { B: 'P', R: 'V', Z: 'Z' };

export const dirLabel = (d: Dir) => (d > 0 ? 'PRETO' : d < 0 ? 'VERMELHO' : 'NEUTRO');

export function colorWord(o: Outcome, count: number): string {
  if (o === 'Z') return count === 1 ? 'zero' : 'zeros';
  if (o === 'B') return count === 1 ? 'preto' : 'pretos';
  return count === 1 ? 'vermelho' : 'vermelhos';
}
