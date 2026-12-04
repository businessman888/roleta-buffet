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

export type PatternKind = 'M' | 'W' | 'OCO' | 'OCOI' | 'TT' | 'TF' | 'P3' | 'V3';

export interface Pattern {
  kind: PatternKind;
  label: string;
  /** Direção da leitura clássica da figura. */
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
  const spread = (...xs: Pivot[]) => Math.max(...xs.map((x) => x.p)) - Math.min(...xs.map((x) => x.p));
  const top = (kind: PatternKind, label: string, points: Pivot[], neck: number): Pattern => ({ kind, label, dir: -1, points, neck, broke: P < neck });
  const bottom = (kind: PatternKind, label: string, points: Pivot[], neck: number): Pattern => ({ kind, label, dir: 1, points, neck, broke: P > neck });

  if (L >= 5) {
    const five = pv.slice(-5);
    const [a, b, c, d, e] = five;
    const topSide = zz.dir === -1 && e.type === 'H' && recent(e);
    const bottomSide = zz.dir === 1 && e.type === 'L' && recent(e);
    // Ombro-cabeça-ombro (topo): H L H L H, cabeça mais alta, ombros parecidos.
    if (topSide && c.p > a.p && c.p > e.p && Math.abs(a.p - e.p) <= 1) {
      const neck = Math.min(b.p, d.p);
      if (P >= neck - 2) return top('OCO', 'OCO', five, neck);
    }
    // OCO invertido (fundo): L H L H L, cabeça mais baixa.
    if (bottomSide && c.p < a.p && c.p < e.p && Math.abs(a.p - e.p) <= 1) {
      const neck = Math.max(b.p, d.p);
      if (P <= neck + 2) return bottom('OCOI', 'OCO invertido', five, neck);
    }
    // Três topos no mesmo nível.
    if (topSide && spread(a, c, e) <= 1) {
      const neck = Math.min(b.p, d.p);
      if (P >= neck - 2) return top('TT', 'Topo triplo', five, neck);
    }
    if (bottomSide && spread(a, c, e) <= 1) {
      const neck = Math.max(b.p, d.p);
      if (P <= neck + 2) return bottom('TF', 'Fundo triplo', five, neck);
    }
    // Três pirâmides em escada (cada topo mais alto): leitura clássica de exaustão.
    if (topSide && a.p < c.p && c.p < e.p && b.p < d.p) {
      if (P >= d.p) return top('P3', 'Três pirâmides subindo', five, d.p);
    }
    // Três "V" em escada descendo.
    if (bottomSide && a.p > c.p && c.p > e.p && b.p > d.p) {
      if (P <= d.p) return bottom('V3', 'Três V descendo', five, d.p);
    }
  }
  if (L >= 3) {
    const [a, b, c] = pv.slice(-3);
    // Topo duplo (M): H L H com topos no mesmo nível (±1), perna direita descendo.
    if (zz.dir === -1 && a.type === 'H' && Math.abs(a.p - c.p) <= 1 && recent(c) && P >= b.p - 2) {
      return top('M', 'Topo duplo (M)', [a, b, c], b.p);
    }
    // Fundo duplo (W): L H L com fundos no mesmo nível (±1), perna direita subindo.
    if (zz.dir === 1 && a.type === 'L' && Math.abs(a.p - c.p) <= 1 && recent(c) && P <= b.p + 2) {
      return bottom('W', 'Fundo duplo (W)', [a, b, c], b.p);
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

// ---------- Linhas, canais e triângulos ----------

export interface TrendLine {
  /** Linha de cima (pelos topos) ou de baixo (pelos fundos). */
  side: 'cima' | 'baixo';
  /** LTA, LTB ou linha dos topos / fundos. */
  name: string;
  a: Pivot;
  b: Pivot;
  slope: number;
}

export interface Channel {
  upper: TrendLine | null;
  lower: TrendLine | null;
  /** Nome do desenho formado pelas duas linhas (null se não formam um desenho claro). */
  label: string | null;
}

export const lineAt = (l: TrendLine, x: number) => l.b.p + l.slope * (x - l.b.i);

function lineThrough(side: TrendLine['side'], pivots: Pivot[], t: number): TrendLine | null {
  if (pivots.length < 2) return null;
  const [a, b] = pivots.slice(-2);
  if (t - a.i > 80) return null;
  const slope = (b.p - a.p) / (b.i - a.i);
  const name = side === 'cima' ? (slope < 0 ? 'LTB' : 'linha dos topos') : slope > 0 ? 'LTA' : 'linha dos fundos';
  return { side, name, a, b, slope };
}

/**
 * Liga os dois últimos topos e os dois últimos fundos e dá nome ao desenho:
 * canal de alta/baixa, caixa ou triângulo. Diferenças de até 1 linha contam como "plano".
 */
export function channelAt(zz: ZigZag, t: number): Channel {
  const upper = lineThrough('cima', zz.pivots.filter((p) => p.type === 'H'), t);
  const lower = lineThrough('baixo', zz.pivots.filter((p) => p.type === 'L'), t);
  let label: string | null = null;
  if (upper && lower) {
    const trend = (d: number) => (d > 1 ? 1 : d < -1 ? -1 : 0);
    const u = trend(upper.b.p - upper.a.p);
    const l = trend(lower.b.p - lower.a.p);
    if (u === 1 && l === 1) label = 'Canal de alta';
    else if (u === -1 && l === -1) label = 'Canal de baixa';
    else if (u === 0 && l === 0) label = 'Caixa (retângulo)';
    else if (u === -1 && l === 1) label = 'Triângulo simétrico';
    else if (u === 0 && l === 1) label = 'Triângulo ascendente';
    else if (u === -1 && l === 0) label = 'Triângulo descendente';
  }
  return { upper, lower, label };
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
