import type { Dir, LegInfo, Outcome } from './types.ts';
import { dirOf } from './roulette.ts';

/**
 * Transforma as rodadas em um "preço": começa em 0, preto soma 1, vermelho subtrai 1, zero mantém.
 * prices[i] = nível depois de i rodadas (prices[0] = 0).
 */
export function pricesOf(seq: Outcome[]): number[] {
  const p = new Array<number>(seq.length + 1);
  p[0] = 0;
  for (let i = 0; i < seq.length; i++) p[i + 1] = p[i] + dirOf(seq[i]);
  return p;
}

export interface SessionSeries {
  prices: number[];
  /** prefMax[i] = maior nível em prices[0..i]. */
  prefMax: number[];
  prefMin: number[];
}

export function seriesOf(seq: Outcome[]): SessionSeries {
  const prices = pricesOf(seq);
  const prefMax = new Array<number>(prices.length);
  const prefMin = new Array<number>(prices.length);
  prices.forEach((p, i) => {
    prefMax[i] = i ? Math.max(prefMax[i - 1], p) : p;
    prefMin[i] = i ? Math.min(prefMin[i - 1], p) : p;
  });
  return { prices, prefMax, prefMin };
}

/** Média dos `len` valores terminando em `end` (inclusive). */
export function sma(values: number[], end: number, len: number): number {
  let s = 0;
  for (let i = end - len + 1; i <= end; i++) s += values[i];
  return s / len;
}

/** Desvio padrão (populacional) dos `len` valores terminando em `end`. */
export function std(values: number[], end: number, len: number): number {
  const m = sma(values, end, len);
  let s = 0;
  for (let i = end - len + 1; i <= end; i++) s += (values[i] - m) ** 2;
  return Math.sqrt(s / len);
}

export interface Pivot {
  i: number;
  p: number;
  type: 'H' | 'L';
}

export interface ZigZag {
  /** Topos (H) e fundos (L) confirmados, em ordem. */
  pivots: Pivot[];
  /** Direção da perna atual (1 subindo, -1 descendo, 0 indefinida). */
  dir: Dir;
  /** Extremo da perna atual (ainda não confirmado). */
  ext: { i: number; p: number };
}

export const ZZ_THRESHOLD = 2;
export const ZZ_WINDOW = 120;

/**
 * ZigZag: só marca um topo/fundo depois que o preço volta pelo menos `r` níveis.
 * Filtra o "ruído" de cada rodada e deixa as pernas do gráfico (como no desenho à mão).
 * Usa apenas prices[from..to].
 */
export function zigzag(prices: number[], to: number, from = Math.max(0, to - ZZ_WINDOW), r = ZZ_THRESHOLD): ZigZag {
  const pivots: Pivot[] = [];
  let dir: Dir = 0;
  let extI = from;
  let extP = prices[from];
  let maxI = from, maxP = prices[from], minI = from, minP = prices[from];

  for (let i = from + 1; i <= to; i++) {
    const p = prices[i];
    if (dir === 0) {
      if (p > maxP) { maxP = p; maxI = i; }
      if (p < minP) { minP = p; minI = i; }
      if (p - minP >= r) {
        pivots.push({ i: minI, p: minP, type: 'L' });
        dir = 1; extI = i; extP = p;
      } else if (maxP - p >= r) {
        pivots.push({ i: maxI, p: maxP, type: 'H' });
        dir = -1; extI = i; extP = p;
      }
    } else if (dir === 1) {
      if (p > extP) { extP = p; extI = i; }
      else if (extP - p >= r) {
        pivots.push({ i: extI, p: extP, type: 'H' });
        dir = -1; extI = i; extP = p;
      }
    } else {
      if (p < extP) { extP = p; extI = i; }
      else if (p - extP >= r) {
        pivots.push({ i: extI, p: extP, type: 'L' });
        dir = 1; extI = i; extP = p;
      }
    }
  }
  return { pivots, dir, ext: { i: extI, p: extP } };
}

/** Perna atual: do último topo/fundo confirmado até o extremo atual. */
export function legAt(prices: number[], t: number, zz: ZigZag): LegInfo | null {
  if (zz.dir === 0 || zz.pivots.length === 0) return null;
  const from = zz.pivots[zz.pivots.length - 1];
  return { dir: zz.dir, len: Math.abs(zz.ext.p - from.p), atTip: prices[t] === zz.ext.p };
}

/** IFR (% de pretos) das últimas `len` rodadas sem zero antes do índice i. null se tiver menos de 10. */
export function rsiAt(seq: Outcome[], i: number, len = 14): number | null {
  let ups = 0, n = 0;
  for (let k = i - 1; k >= 0 && n < len; k--) {
    if (seq[k] === 'Z') continue;
    n++;
    if (seq[k] === 'B') ups++;
  }
  return n < 10 ? null : (100 * ups) / n;
}

/** Sequência atual de cores iguais (zero quebra a sequência). */
export function lastStreak(seq: Outcome[], t: number): { color: Outcome | null; k: number } {
  if (t === 0) return { color: null, k: 0 };
  const last = seq[t - 1];
  if (last === 'Z') return { color: null, k: 0 };
  let k = 0;
  for (let i = t - 1; i >= 0 && seq[i] === last; i--) k++;
  return { color: last, k };
}

// ---------- Figuras gráficas ----------

export type PatternKind = 'M' | 'W' | 'OCO' | 'OCOI';

export interface Pattern {
  kind: PatternKind;
  label: string;
  dir: Dir;
  points: Pivot[];
  neck: number;
  broke: boolean;
}

/** Detecta figura ativa no fim do gráfico (no instante t). */
export function detectPattern(prices: number[], t: number, zz: ZigZag): Pattern | null {
  const pv = zz.pivots;
  const L = pv.length;
  const P = prices[t];
  const recent = (x: Pivot) => t - x.i <= 12;

  if (L >= 5) {
    const [a, b, c, d, e] = pv.slice(-5);
    // Ombro-cabeça-ombro (topo): H L H L H, cabeça mais alta, ombros parecidos.
    if (zz.dir === -1 && a.type === 'H' && e.type === 'H' && c.p > a.p && c.p > e.p && Math.abs(a.p - e.p) <= 1 && recent(e)) {
      const neck = Math.min(b.p, d.p);
      if (P >= neck - 2) {
        return { kind: 'OCO', label: 'OCO', dir: -1, points: [a, b, c, d, e], neck, broke: P < neck };
      }
    }
    // OCO invertido (fundo): L H L H L, cabeça mais baixa.
    if (zz.dir === 1 && a.type === 'L' && e.type === 'L' && c.p < a.p && c.p < e.p && Math.abs(a.p - e.p) <= 1 && recent(e)) {
      const neck = Math.max(b.p, d.p);
      if (P <= neck + 2) {
        return { kind: 'OCOI', label: 'OCO invertido', dir: 1, points: [a, b, c, d, e], neck, broke: P > neck };
      }
    }
  }
  if (L >= 3) {
    const [a, b, c] = pv.slice(-3);
    // Topo duplo (M): H L H com topos no mesmo nível (±1), perna direita descendo.
    if (zz.dir === -1 && a.type === 'H' && Math.abs(a.p - c.p) <= 1 && recent(c) && P >= b.p - 2) {
      return { kind: 'M', label: 'Topo duplo (M)', dir: -1, points: [a, b, c], neck: b.p, broke: P < b.p };
    }
    // Fundo duplo (W): L H L com fundos no mesmo nível (±1), perna direita subindo.
    if (zz.dir === 1 && a.type === 'L' && Math.abs(a.p - c.p) <= 1 && recent(c) && P <= b.p + 2) {
      return { kind: 'W', label: 'Fundo duplo (W)', dir: 1, points: [a, b, c], neck: b.p, broke: P > b.p };
    }
  }
  return null;
}

// ---------- Suportes e resistências ----------

export interface Level {
  p: number;
  touches: number;
  highs: number;
  lows: number;
}

export const LEVEL_WINDOW = 60;

/** Níveis tocados por 2+ topos/fundos nas últimas LEVEL_WINDOW rodadas. */
export function levelsAt(zz: ZigZag, t: number): Level[] {
  const map = new Map<number, Level>();
  for (const pv of zz.pivots) {
    if (pv.i < t - LEVEL_WINDOW) continue;
    const lv = map.get(pv.p) ?? { p: pv.p, touches: 0, highs: 0, lows: 0 };
    lv.touches++;
    if (pv.type === 'H') lv.highs++; else lv.lows++;
    map.set(pv.p, lv);
  }
  return [...map.values()].filter((l) => l.touches >= 2).sort((a, b) => a.p - b.p);
}

// ---------- Linhas de tendência (LTA / LTB) ----------

export interface TrendLine {
  kind: 'LTA' | 'LTB';
  a: Pivot;
  b: Pivot;
  slope: number;
}

export const lineAt = (l: TrendLine, x: number) => l.b.p + l.slope * (x - l.b.i);

/** LTA: liga os dois últimos fundos ascendentes. LTB: liga os dois últimos topos descendentes. */
export function trendLines(zz: ZigZag, t: number): { lta: TrendLine | null; ltb: TrendLine | null } {
  const lows = zz.pivots.filter((p) => p.type === 'L');
  const highs = zz.pivots.filter((p) => p.type === 'H');
  let lta: TrendLine | null = null;
  let ltb: TrendLine | null = null;
  if (lows.length >= 2) {
    const [a, b] = lows.slice(-2);
    if (b.p > a.p && t - a.i <= 80) lta = { kind: 'LTA', a, b, slope: (b.p - a.p) / (b.i - a.i) };
  }
  if (highs.length >= 2) {
    const [a, b] = highs.slice(-2);
    if (b.p < a.p && t - a.i <= 80) ltb = { kind: 'LTB', a, b, slope: (b.p - a.p) / (b.i - a.i) };
  }
  return { lta, ltb };
}

// ---------- Regime ----------

export const REGIME_LEN = 20;

/** Razão de eficiência de Kaufman: |deslocamento líquido| / caminho percorrido. */
export function efficiency(seq: Outcome[], prices: number[], t: number, len = REGIME_LEN): { er: number; net: number } | null {
  if (t < len) return null;
  const net = prices[t] - prices[t - len];
  let path = 0;
  for (let i = t - len; i < t; i++) if (seq[i] !== 'Z') path++;
  return { er: path ? Math.abs(net) / path : 0, net };
}
