import type { NewSpin } from './types.ts';
import { colorOfNumber } from './roulette.ts';

const CHAR_MAP: Record<string, NewSpin['o']> = {
  P: 'B', B: 'B', '⚫': 'B', '⬛': 'B', '🖤': 'B',
  V: 'R', R: 'R', '🔴': 'R', '🟥': 'R', '❤': 'R', '❤️': 'R',
  Z: 'Z', G: 'Z', '🟢': 'Z', '🟩': 'Z', '💚': 'Z',
};

export interface ParseResult {
  spins: NewSpin[];
  invalid: string[];
}

/**
 * Lê uma sequência colada: letras (P/V/Z ou B/R/G), números da roleta (0–36) ou emojis.
 * Ex.: "PPVVPZ", "P V V P", "32 15 0 26", "⚫🔴🔴🟢".
 * `newestFirst`: a lista veio do mais recente para o mais antigo (comum nos históricos dos cassinos).
 */
export function parseSequence(text: string, newestFirst = false): ParseResult {
  const spins: NewSpin[] = [];
  const invalid: string[] = [];
  const tokens = text.split(/[\s,;|/>\-–]+/).filter(Boolean);
  for (const tok of tokens) {
    if (/^\d+$/.test(tok)) {
      const n = Number(tok);
      if (n >= 0 && n <= 36) spins.push({ o: colorOfNumber(n), n });
      else invalid.push(tok);
      continue;
    }
    for (const ch of Array.from(tok.toUpperCase())) {
      if (ch === '️') continue; // seletor de variação de emoji
      const o = CHAR_MAP[ch];
      if (o) spins.push({ o });
      else invalid.push(ch);
    }
  }
  if (newestFirst) spins.reverse();
  return { spins, invalid };
}
