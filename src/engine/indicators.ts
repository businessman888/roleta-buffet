import type { Dir, IndicatorId, LegInfo, Outcome } from './types.ts';
import { colorWord, dirLabel, dirOf, LETTER } from './roulette.ts';
import {
  detectPattern,
  lastStreak,
  levelsAt,
  lineAt,
  rsiAt,
  sma,
  std,
  trendLines,
  type ZigZag,
} from './series.ts';
import type { Memory } from './memory.ts';
import {
  DIV_MIN_GAP,
  LEG_MAX_KEY,
  LEG_MIN_SUPPORT,
  NGRAM_MAX,
  NGRAM_MIN,
  NGRAM_MIN_SUPPORT,
  STREAK_MAX_KEY,
  STREAK_MIN_SUPPORT,
} from './meta.ts';

export interface Ctx {
  /** Rodadas da sessão. Só seq[0..t-1] é usado. */
  seq: Outcome[];
  /** Preços da sessão. Só prices[0..t] é usado. */
  prices: number[];
  /** Máxima/mínima acumuladas (só o índice t-1 é usado). */
  prefMax: number[];
  prefMin: number[];
  /** Quantidade de rodadas já ocorridas. */
  t: number;
  zz: ZigZag;
  leg: LegInfo | null;
  memory: Memory;
}

export interface RawReading {
  available: boolean;
  dir: Dir;
  strength: number;
  text: string;
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const fmt = (x: number) => (Math.round(x * 10) / 10).toLocaleString('pt-BR');
const pct = (x: number) => `${Math.round(x * 100)}%`;
const sgn = (x: number): Dir => (x > 0 ? 1 : x < 0 ? -1 : 0);

const na = (text: string): RawReading => ({ available: false, dir: 0, strength: 0, text });
const neutral = (text: string): RawReading => ({ available: true, dir: 0, strength: 0, text });

// ---------------------------------------------------------------------------
// 1. Tendência — cruzamento de médias móveis
// ---------------------------------------------------------------------------
export const MM_FAST = 8;
export const MM_SLOW = 21;

function tendencia({ prices, t }: Ctx): RawReading {
  if (t < 12) return na(`Precisa de 12 rodadas (tem ${t}).`);
  const slowLen = Math.min(MM_SLOW, t);
  const fastLen = slowLen >= 16 ? MM_FAST : Math.max(3, Math.round(slowLen / 2.5));
  const fast = sma(prices, t, fastLen);
  const slow = sma(prices, t, slowLen);
  const diff = fast - slow;
  const prevDiff = sma(prices, t - 1, fastLen) - sma(prices, t - 1, slowLen);
  const names = `MM${fastLen} (${fmt(fast)}) e MM${slowLen} (${fmt(slow)})`;
  if (Math.abs(diff) < 0.25) return neutral(`${names} praticamente iguais: sem tendência definida.`);
  const dir = sgn(diff);
  const crossed = sgn(prevDiff) !== dir;
  const strength = clamp01(0.3 + Math.abs(diff) / 3 + (crossed ? 0.15 : 0));
  return {
    available: true,
    dir,
    strength,
    text: `MM${fastLen} ${dir > 0 ? 'acima' : 'abaixo'} da MM${slowLen} (${fmt(fast)} × ${fmt(slow)})${crossed ? ', cruzamento agora' : ''} → tendência de ${dir > 0 ? 'alta' : 'baixa'}: ${dirLabel(dir)}.`,
  };
}

// ---------------------------------------------------------------------------
// 2. IFR / RSI — sobrecompra e sobrevenda
// ---------------------------------------------------------------------------
function ifr({ seq, t }: Ctx): RawReading {
  let ups = 0, len = 0;
  for (let i = t - 1; i >= 0 && len < 14; i--) {
    if (seq[i] === 'Z') continue;
    len++;
    if (seq[i] === 'B') ups++;
  }
  if (len < 10) return na(`Precisa de 10 rodadas sem zero (tem ${len}).`);
  const rsi = (100 * ups) / len;
  const desc = `${ups} pretos em ${len}`;
  if (rsi >= 70) {
    return { available: true, dir: -1, strength: clamp01((rsi - 60) / 40), text: `IFR ${Math.round(rsi)} (${desc}): sobrecomprado → tende a corrigir: VERMELHO.` };
  }
  if (rsi <= 30) {
    return { available: true, dir: 1, strength: clamp01((40 - rsi) / 40), text: `IFR ${Math.round(rsi)} (${desc}): sobrevendido → tende a repicar: PRETO.` };
  }
  return neutral(`IFR ${Math.round(rsi)} (${desc}): zona neutra (entre 30 e 70).`);
}

// ---------------------------------------------------------------------------
// 3. Bandas de Bollinger — afastamento da média
// ---------------------------------------------------------------------------
export const BB_LEN = 20;

function bollinger({ prices, t }: Ctx): RawReading {
  if (t < BB_LEN) return na(`Precisa de ${BB_LEN} rodadas (tem ${t}).`);
  const mid = sma(prices, t, BB_LEN);
  const sd = std(prices, t, BB_LEN);
  const P = prices[t];
  if (sd < 0.6) return neutral(`Bandas estreitas (desvio ${fmt(sd)}): compressão, aguardando rompimento.`);
  const up = mid + 2 * sd;
  const lo = mid - 2 * sd;
  if (P >= up) {
    return { available: true, dir: -1, strength: clamp01(0.45 + ((P - up) / sd) * 0.3), text: `Nível ${P} na banda superior (${fmt(up)}) → tende a voltar à média (${fmt(mid)}): VERMELHO.` };
  }
  if (P <= lo) {
    return { available: true, dir: 1, strength: clamp01(0.45 + ((lo - P) / sd) * 0.3), text: `Nível ${P} na banda inferior (${fmt(lo)}) → tende a voltar à média (${fmt(mid)}): PRETO.` };
  }
  const pb = (P - lo) / (up - lo);
  return neutral(`Dentro das bandas (posição ${pct(pb)} entre a de baixo e a de cima).`);
}

// ---------------------------------------------------------------------------
// 4. Sequência — cores iguais seguidas
// ---------------------------------------------------------------------------
function sequencia({ seq, t, memory }: Ctx): RawReading {
  const { color, k } = lastStreak(seq, t);
  if (!color) return na(t === 0 ? 'Sem rodadas ainda.' : 'A última rodada foi zero: sequência zerada.');
  const key = Math.min(k, STREAK_MAX_KEY);
  const { cont, brk } = memory.streak[key];
  const n = cont + brk;
  const cdir = dirOf(color);
  const now = k === 1 ? `Último resultado: ${colorWord(color, 1)}` : `${k} ${colorWord(color, k)} seguidos`;
  const keyTxt = `${key}${key === STREAK_MAX_KEY ? '+' : ''} iguais`;
  if (n >= STREAK_MIN_SUPPORT) {
    const p = (cont + 3) / (n + 6);
    const edge = p - 0.5;
    const hist = `após ${keyTxt}, continuou ${cont} de ${n} vezes (${pct(cont / n)})`;
    if (Math.abs(edge) < 0.02) return neutral(`${now}. No histórico, ${hist}: equilibrado.`);
    const dir = (edge > 0 ? cdir : -cdir) as Dir;
    return { available: true, dir, strength: clamp01(Math.abs(edge) * 5), text: `${now}. No histórico, ${hist} → ${edge > 0 ? 'continuar' : 'virar'}: ${dirLabel(dir)}.` };
  }
  return na(`${now}. Histórico ainda curto para ${keyTxt} (${n} casos, mínimo ${STREAK_MIN_SUPPORT}): sem voto até ter dados.`);
}

// ---------------------------------------------------------------------------
// 5. Padrão das últimas rodadas (n-gram com recuo)
// ---------------------------------------------------------------------------
export const fmtSeq = (s: string) => s.split('').map((c) => LETTER[c as Outcome]).join('·');

function padrao({ seq, t, memory }: Ctx): RawReading {
  for (let k = NGRAM_MAX; k >= NGRAM_MIN; k--) {
    if (t < k) continue;
    const ctx = seq.slice(t - k, t).join('');
    const c = memory.ngram.get(ctx);
    if (!c || c[0] + c[1] < NGRAM_MIN_SUPPORT) continue;
    const [b, r, z] = c;
    const p = (b + 1) / (b + r + 2);
    const edge = p - 0.5;
    const hist = `Depois de ${fmtSeq(ctx)} (${b + r + z}× no histórico): preto ${b}, vermelho ${r}${z ? `, zero ${z}` : ''}`;
    if (Math.abs(edge) < 0.03) return neutral(`${hist}: equilibrado.`);
    const dir = sgn(edge);
    return { available: true, dir, strength: clamp01(Math.abs(edge) * 5), text: `${hist} → ${dirLabel(dir)}.` };
  }
  return na(`Nenhum padrão recente com ${NGRAM_MIN_SUPPORT}+ ocorrências no histórico ainda.`);
}

// ---------------------------------------------------------------------------
// 6. Figuras gráficas — M, W, OCO
// ---------------------------------------------------------------------------
function figuras({ prices, t, zz }: Ctx): RawReading {
  if (t < 10) return na(`Precisa de 10 rodadas (tem ${t}).`);
  const pat = detectPattern(prices, t, zz);
  if (!pat) return neutral('Nenhuma figura (M, W, OCO) ativa agora.');
  const pts = pat.points;
  let text: string;
  switch (pat.kind) {
    case 'M':
      text = `Topo duplo (M): topos em ${pts[0].p} e ${pts[2].p}, vale em ${pat.neck}. ${pat.broke ? 'Rompeu o vale (linha do pescoço)' : 'Perna direita do M descendo'} → VERMELHO.`;
      break;
    case 'W':
      text = `Fundo duplo (W): fundos em ${pts[0].p} e ${pts[2].p}, pico em ${pat.neck}. ${pat.broke ? 'Rompeu o pico (linha do pescoço)' : 'Perna direita do W subindo'} → PRETO.`;
      break;
    case 'OCO':
      text = `Ombro-cabeça-ombro: ombros em ${pts[0].p}/${pts[4].p}, cabeça em ${pts[2].p}. ${pat.broke ? 'Rompeu a linha do pescoço' : 'Ombro direito descendo'} (${pat.neck}) → VERMELHO.`;
      break;
    default:
      text = `OCO invertido: ombros em ${pts[0].p}/${pts[4].p}, cabeça em ${pts[2].p}. ${pat.broke ? 'Rompeu a linha do pescoço' : 'Ombro direito subindo'} (${pat.neck}) → PRETO.`;
  }
  const base = pat.kind === 'M' || pat.kind === 'W' ? 0.55 : 0.6;
  return { available: true, dir: pat.dir, strength: base + (pat.broke ? 0.2 : 0), text };
}

// ---------------------------------------------------------------------------
// 7. Suporte, resistência e rompimentos
// ---------------------------------------------------------------------------
function niveis({ prices, prefMax, prefMin, t, zz }: Ctx): RawReading {
  if (t < 10) return na(`Precisa de 10 rodadas (tem ${t}).`);
  const P = prices[t];
  const P1 = prices[t - 1];
  const P2 = prices[t - 2];
  const levels = levelsAt(zz, t);

  // Máxima / mínima da sessão antes desta rodada.
  const hi = prefMax[t - 1];
  const lo = prefMin[t - 1];

  // Rompimentos (prioridade): rompeu nas últimas 2 rodadas e continua do lado de fora.
  const brokeUp = levels.filter((l) => P > l.p && Math.min(P1, P2) <= l.p).sort((a, b) => b.touches - a.touches)[0];
  const brokeDown = levels.filter((l) => P < l.p && Math.max(P1, P2) >= l.p).sort((a, b) => b.touches - a.touches)[0];
  if (brokeUp && !brokeDown) {
    return { available: true, dir: 1, strength: clamp01(0.5 + 0.1 * Math.min(brokeUp.touches - 2, 2)), text: `Rompeu a resistência ${brokeUp.p} (${brokeUp.touches} toques) → rompimentos tendem a continuar: PRETO.` };
  }
  if (brokeDown && !brokeUp) {
    return { available: true, dir: -1, strength: clamp01(0.5 + 0.1 * Math.min(brokeDown.touches - 2, 2)), text: `Perdeu o suporte ${brokeDown.p} (${brokeDown.touches} toques) → rompimentos tendem a continuar: VERMELHO.` };
  }
  if (P > hi && P1 <= hi) {
    return { available: true, dir: 1, strength: 0.45, text: `Rompeu a máxima da sessão (${hi}) → nova máxima tende a continuar: PRETO.` };
  }
  if (P < lo && P1 >= lo) {
    return { available: true, dir: -1, strength: 0.45, text: `Rompeu a mínima da sessão (${lo}) → nova mínima tende a continuar: VERMELHO.` };
  }

  // Testes: preço chegou exatamente no nível.
  const lv = levels.find((l) => l.p === P);
  if (lv && P1 < P) {
    const flip = lv.lows > lv.highs;
    return { available: true, dir: -1, strength: clamp01(0.4 + 0.1 * Math.min(lv.touches - 2, 2)), text: `${flip ? 'Antigo suporte virou resistência' : 'Testando a resistência'} ${P} (${lv.touches} toques) → tende a rejeitar: VERMELHO.` };
  }
  if (lv && P1 > P) {
    const flip = lv.highs > lv.lows;
    return { available: true, dir: 1, strength: clamp01(0.4 + 0.1 * Math.min(lv.touches - 2, 2)), text: `${flip ? 'Antiga resistência virou suporte (pullback)' : 'Testando o suporte'} ${P} (${lv.touches} toques) → tende a segurar: PRETO.` };
  }

  const above = levels.filter((l) => l.p > P).map((l) => l.p);
  const below = levels.filter((l) => l.p < P).map((l) => l.p);
  const r = above.length ? Math.min(...above) : null;
  const s = below.length ? Math.max(...below) : null;
  return neutral(`Nível ${P}, longe dos níveis. Resistência: ${r ?? '—'} · Suporte: ${s ?? '—'}.`);
}

// ---------------------------------------------------------------------------
// 8. Linhas de tendência — LTA e LTB
// ---------------------------------------------------------------------------
function lta({ prices, t, zz }: Ctx): RawReading {
  if (t < 15) return na(`Precisa de 15 rodadas (tem ${t}).`);
  const { lta: up, ltb: down } = trendLines(zz, t);
  if (!up && !down) return neutral('Sem LTA/LTB válida agora (topos e fundos sem inclinação clara).');
  const P = prices[t];
  const P1 = prices[t - 1];
  const parts: { dir: Dir; strength: number; text: string }[] = [];

  if (up) {
    const y = lineAt(up, t);
    const y2 = lineAt(up, t - 2);
    if (P < y - 0.5 && prices[t - 2] >= y2 - 0.5) parts.push({ dir: -1, strength: 0.55, text: `Rompeu a LTA (${fmt(y)}) → a alta perdeu força: VERMELHO.` });
    else if (P >= y - 0.5 && P <= y + 1 && P1 > P) parts.push({ dir: 1, strength: 0.4, text: `Tocou a LTA (${fmt(y)}) vindo de cima → tende a quicar: PRETO.` });
  }
  if (down) {
    const y = lineAt(down, t);
    const y2 = lineAt(down, t - 2);
    if (P > y + 0.5 && prices[t - 2] <= y2 + 0.5) parts.push({ dir: 1, strength: 0.55, text: `Rompeu a LTB (${fmt(y)}) → a baixa perdeu força: PRETO.` });
    else if (P <= y + 0.5 && P >= y - 1 && P1 < P) parts.push({ dir: -1, strength: 0.4, text: `Tocou a LTB (${fmt(y)}) vindo de baixo → tende a rejeitar: VERMELHO.` });
  }
  if (!parts.length) {
    const desc = [up && `LTA em ${fmt(lineAt(up, t))}`, down && `LTB em ${fmt(lineAt(down, t))}`].filter(Boolean).join(' · ');
    return neutral(`${desc}: preço longe das linhas.`);
  }
  const net = parts.reduce((s, p) => s + p.dir * p.strength, 0);
  if (Math.abs(net) < 0.05) return neutral(parts.map((p) => p.text).join(' '));
  return { available: true, dir: sgn(net), strength: clamp01(Math.abs(net)), text: parts.map((p) => p.text).join(' ') };
}

// ---------------------------------------------------------------------------
// 9. Divergência — topo mais alto com menos força (ferramenta de quebra)
// ---------------------------------------------------------------------------
function divergencia({ seq, prices, t, zz, leg }: Ctx): RawReading {
  if (t < 20) return na(`Precisa de 20 rodadas (tem ${t}).`);
  if (!leg) return na('Sem perna definida ainda (precisa de um topo ou fundo confirmado).');
  const up = leg.dir > 0;
  const word = up ? 'topo' : 'fundo';
  if (!leg.atTip) return neutral(`O preço recuou da ponta da perna de ${up ? 'alta' : 'baixa'}: nenhum ${word} novo sendo testado.`);
  const prev = [...zz.pivots].reverse().find((p) => p.type === (up ? 'H' : 'L'));
  if (!prev) return neutral(`Ainda não há ${word} anterior para comparar.`);
  const P = prices[t];
  const reached = up ? P >= prev.p : P <= prev.p;
  if (!reached) return neutral(`Perna de ${up ? 'alta' : 'baixa'} ainda ${up ? 'abaixo' : 'acima'} do ${word} anterior (${prev.p}): sem teste.`);
  const rNow = rsiAt(seq, t);
  const rPrev = rsiAt(seq, prev.i);
  if (rNow === null || rPrev === null) return na('IFR ainda sem dados suficientes para comparar.');
  // Força a favor da perna: em alta é o IFR; em baixa é 100 − IFR (força vendedora).
  const fNow = up ? rNow : 100 - rNow;
  const fPrev = up ? rPrev : 100 - rPrev;
  const gap = fPrev - fNow;
  const cmp = `${word} em ${P} (anterior ${prev.p}), força ${Math.round(fNow)} × ${Math.round(fPrev)}`;
  if (gap >= DIV_MIN_GAP) {
    const dir: Dir = up ? -1 : 1;
    return {
      available: true,
      dir,
      strength: clamp01(0.45 + gap / 100),
      text: `Divergência ${up ? 'baixista' : 'altista'}: ${cmp} → o movimento está perdendo fôlego: ${dirLabel(dir)}.`,
    };
  }
  return neutral(`Sem divergência: ${cmp}.`);
}

// ---------------------------------------------------------------------------
// 10. Exaustão da perna — pernas desse tamanho costumam esticar ou virar?
// ---------------------------------------------------------------------------
function exaustao({ memory, leg }: Ctx): RawReading {
  if (!leg) return na('Sem perna definida ainda (precisa de um topo ou fundo confirmado).');
  const word = leg.dir > 0 ? 'alta' : 'baixa';
  if (!leg.atTip || leg.len === 0) return neutral(`Perna de ${word} de ${leg.len} linhas, mas o preço recuou da ponta: sem leitura de exaustão.`);
  const key = Math.min(leg.len, LEG_MAX_KEY);
  const { cont, brk } = memory.legs[key];
  const n = cont + brk;
  const keyTxt = `${key}${key === LEG_MAX_KEY ? '+' : ''} linhas`;
  if (n < LEG_MIN_SUPPORT) return na(`Perna de ${word} com ${leg.len} linhas, na ponta. Histórico curto para pernas de ${keyTxt} (${n} casos, mínimo ${LEG_MIN_SUPPORT}).`);
  const p = (cont + 3) / (n + 6);
  const edge = p - 0.5;
  const hist = `Perna de ${word} com ${leg.len} linhas, na ponta. No histórico, pernas de ${keyTxt} esticaram mais uma em ${cont} de ${n} (${pct(cont / n)})`;
  if (Math.abs(edge) < 0.02) return neutral(`${hist}: equilibrado.`);
  const dir = (edge > 0 ? leg.dir : -leg.dir) as Dir;
  return { available: true, dir, strength: clamp01(Math.abs(edge) * 5), text: `${hist} → ${edge > 0 ? 'esticar' : 'virar'}: ${dirLabel(dir)}.` };
}

export const INDICATOR_FNS: Record<IndicatorId, (c: Ctx) => RawReading> = {
  tendencia,
  ifr,
  bollinger,
  sequencia,
  padrao,
  figuras,
  niveis,
  lta,
  divergencia,
  exaustao,
};
