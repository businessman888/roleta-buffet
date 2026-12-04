import type { Dir, Outcome } from './types.ts';
import { pricesOf, zigzag, ZZ_WINDOW, type Pivot } from './series.ts';

/**
 * Pirâmides (∧) e V (∨) desenhados pelo gráfico.
 *
 * Três pontos: ponta esquerda → ápice → ponta direita. A figura "fecha" quando o lado direito
 * volta ao nível da ponta esquerda (as duas pontas ficam iguais).
 *
 * Dois tamanhos:
 * - reta: lados sem nenhum recuo (ex.: 3 vermelhos e depois 3 pretos);
 * - grande: lados medidos pelo zigzag, tolerando recuos de 1 linha.
 */
export type ShapeKind = 'piramide' | 'v';
export type ShapeScale = 'reta' | 'grande';
export type ShapeState = 'formando' | 'fechou';

export const SHAPE_KINDS: ShapeKind[] = ['piramide', 'v'];
export const SHAPE_SCALES: ShapeScale[] = ['reta', 'grande'];
/** Altura mínima (linhas) do lado esquerdo para valer como figura. */
export const SHAPE_MIN_HEIGHT = 3;

const REVERSAL: Record<ShapeScale, number> = { reta: 1, grande: 2 };

export function shapeName(kind: ShapeKind, scale: ShapeScale): string {
  if (kind === 'piramide') return scale === 'reta' ? 'Pirâmide reta' : 'Pirâmide grande';
  return scale === 'reta' ? 'V reto' : 'V grande';
}

/**
 * Chance, numa roleta justa, de o lado direito chegar ao alvo antes de a figura se desfazer.
 * - reta: precisa de `toTarget` cores iguais seguidas;
 * - grande: precisa chegar ao alvo antes de passar do ápice ("ruína do jogador").
 */
export function fairChance(scale: ShapeScale, toTarget: number, backToApex: number): number {
  if (toTarget <= 0) return 1;
  if (scale === 'reta') return 0.5 ** toTarget;
  const toFail = backToApex + 1;
  return toFail / (toFail + toTarget);
}

export interface ActiveShape {
  kind: ShapeKind;
  scale: ShapeScale;
  state: ShapeState;
  /** Ponta esquerda. */
  base: Pivot;
  apex: Pivot;
  /** Nível que fecha a figura (o da ponta esquerda). */
  target: number;
  /** Linhas que faltam para fechar. */
  remaining: number;
  /** Leitura pela simetria: formando = continua o lado direito; fechou = vira. */
  expected: Dir;
  /** Chance de fechar numa roleta justa, a partir daqui. */
  chance: number;
}

/** Figuras em formação (ou que acabaram de fechar) no instante t. Usa só prices[0..t]. */
export function activeShapes(prices: number[], t: number): ActiveShape[] {
  const out: ActiveShape[] = [];
  for (const scale of SHAPE_SCALES) {
    const zz = zigzag(prices, t, Math.max(0, t - ZZ_WINDOW), REVERSAL[scale]);
    if (zz.dir === 0 || zz.pivots.length < 2) continue;
    const [base, apex] = zz.pivots.slice(-2);
    if (Math.abs(apex.p - base.p) < SHAPE_MIN_HEIGHT) continue;
    const dir = zz.dir;
    const P = prices[t];
    const toTarget = (base.p - P) * dir;
    let state: ShapeState;
    if (toTarget > 0) state = 'formando';
    else if (toTarget === 0 && firstReach(prices, apex.i, t, base.p, dir) === t) state = 'fechou';
    else continue;
    out.push({
      kind: dir < 0 ? 'piramide' : 'v',
      scale,
      state,
      base,
      apex,
      target: base.p,
      remaining: Math.max(0, toTarget),
      expected: (state === 'formando' ? dir : -dir) as Dir,
      chance: fairChance(scale, toTarget, Math.abs(apex.p - P)),
    });
  }
  // Quando a reta e a grande são o mesmo desenho, fica só a grande (para não contar o voto duas vezes).
  return out.filter((s) => s.scale === 'grande' || !out.some((g) => g.scale === 'grande' && g.apex.i === s.apex.i && g.target === s.target));
}

/** Primeiro índice depois de `from` em que o preço alcança `level` andando na direção `dir`. */
function firstReach(prices: number[], from: number, to: number, level: number, dir: Dir): number {
  for (let j = from + 1; j <= to; j++) if ((prices[j] - level) * dir >= 0) return j;
  return -1;
}

export interface DrawnShape {
  kind: ShapeKind;
  scale: ShapeScale;
  left: { i: number; p: number };
  apex: { i: number; p: number };
  right: { i: number; p: number };
  /** As duas pontas ficaram no mesmo nível. */
  equal: boolean;
}

export interface ShapeOutcome {
  kind: ShapeKind;
  scale: ShapeScale;
  closed: boolean;
  /** Chance de fechar numa roleta justa, medida quando o ápice foi confirmado. */
  chance: number;
}

/**
 * Varre a sessão inteira: quais figuras apareceram (para desenhar) e, de cada formação
 * que começou, se ela fechou ou se desfez (para comparar com o acaso).
 */
export function shapeHistory(prices: number[]): { drawn: DrawnShape[]; outcomes: ShapeOutcome[] } {
  const T = prices.length - 1;
  const drawn = new Map<string, DrawnShape>();
  const outcomes: ShapeOutcome[] = [];

  for (const scale of SHAPE_SCALES) {
    const r = REVERSAL[scale];
    const zz = zigzag(prices, T, 0, r);
    for (let k = 1; k < zz.pivots.length; k++) {
      const left = zz.pivots[k - 1];
      const apex = zz.pivots[k];
      if (Math.abs(apex.p - left.p) < SHAPE_MIN_HEIGHT) continue;
      const dir: Dir = apex.type === 'H' ? -1 : 1;
      const kind: ShapeKind = dir < 0 ? 'piramide' : 'v';
      let confirmed: { toTarget: number; chance: number } | null = null;
      let closedAt = -1;
      let failed = false;

      for (let j = apex.i + 1; j <= T; j++) {
        const p = prices[j];
        if (scale === 'reta' ? (p - prices[j - 1]) * dir < 0 : (p - apex.p) * dir < 0) {
          failed = true;
          break;
        }
        if ((p - left.p) * dir >= 0) {
          closedAt = j;
          break;
        }
        if (!confirmed && (p - apex.p) * dir >= r) {
          const toTarget = (left.p - p) * dir;
          confirmed = { toTarget, chance: fairChance(scale, toTarget, Math.abs(apex.p - p)) };
        }
      }

      if (confirmed && (closedAt >= 0 || failed)) outcomes.push({ kind, scale, closed: closedAt >= 0, chance: confirmed.chance });

      const key = `${kind}:${apex.i}`;
      if (closedAt >= 0) {
        drawn.set(key, { kind, scale, left, apex, right: { i: closedAt, p: prices[closedAt] }, equal: true });
      } else if (scale === 'grande') {
        // Quase igual: o lado direito parou a 1 linha da ponta esquerda.
        const right = zz.pivots[k + 1] ?? zz.ext;
        if (Math.abs(right.p - apex.p) >= 2 && Math.abs(right.p - left.p) <= 1) {
          drawn.set(key, { kind, scale, left, apex, right, equal: right.p === left.p });
        }
      }
    }
  }
  return { drawn: [...drawn.values()].sort((a, b) => a.apex.i - b.apex.i), outcomes };
}

export interface ShapeStat {
  kind: ShapeKind;
  scale: ShapeScale;
  /** Formações já resolvidas (fecharam ou se desfizeram). */
  n: number;
  closed: number;
  /** Quantas fechariam, em média, numa roleta justa. */
  expected: number;
}

export function shapeStats(seqs: Outcome[][]): ShapeStat[] {
  const stats: ShapeStat[] = SHAPE_KINDS.flatMap((kind) => SHAPE_SCALES.map((scale) => ({ kind, scale, n: 0, closed: 0, expected: 0 })));
  for (const seq of seqs) {
    for (const o of shapeHistory(pricesOf(seq)).outcomes) {
      const s = stats.find((x) => x.kind === o.kind && x.scale === o.scale)!;
      s.n++;
      if (o.closed) s.closed++;
      s.expected += o.chance;
    }
  }
  return stats;
}
