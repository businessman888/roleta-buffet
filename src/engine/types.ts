import type { ActiveShape } from './shapes.ts';
import type { Pattern } from './series.ts';

/** Resultado de uma rodada: B = preto (sobe), R = vermelho (desce), Z = zero (fica parado). */
export type Outcome = 'B' | 'R' | 'Z';

/** Direção: +1 = preto/alta, -1 = vermelho/baixa, 0 = neutro. */
export type Dir = 1 | -1 | 0;

export interface Spin {
  o: Outcome;
  /** Número sorteado (0–36), opcional. */
  n?: number;
  /** Momento do registro (ms). */
  t: number;
}

export interface Session {
  id: string;
  name: string;
  note?: string;
  createdAt: number;
  spins: Spin[];
}

export type NewSpin = Pick<Spin, 'o' | 'n'>;

export type IndicatorId =
  | 'tendencia'
  | 'ifr'
  | 'bollinger'
  | 'sequencia'
  | 'padrao'
  | 'figuras'
  | 'niveis'
  | 'lta'
  | 'divergencia'
  | 'exaustao'
  | 'simetria';

/**
 * Estratégia de leitura:
 * - auto: o regime do gráfico e o histórico decidem quanto vale seguir ou quebrar a tendência
 * - seguir: votos a favor do movimento atual valem mais
 * - quebra: votos contra o movimento atual (reversão) valem mais
 */
export type Strategy = 'auto' | 'seguir' | 'quebra';

/** O voto vai a favor do movimento atual do gráfico ou contra ele (aposta na quebra). */
export type Side = 'favor' | 'contra';

export interface Reading {
  id: IndicatorId;
  name: string;
  /** O indicador tem dados suficientes para opinar. */
  available: boolean;
  dir: Dir;
  /** 0..1 */
  strength: number;
  /** Relação do voto com o movimento atual (null se neutro ou sem movimento definido). */
  side: Side | null;
  text: string;
  /** Peso final aplicado (base × estratégia × desempenho). */
  weight: number;
  /** Fatores que compõem o peso, para exibir. */
  strategyFactor: number;
  perfFactor: number;
  /** Quanto este voto puxou o resultado: peso × direção × força (positivo = preto). */
  contrib: number;
}

/** Perna atual do gráfico (do último topo/fundo confirmado até agora). */
export interface LegInfo {
  dir: Dir;
  /** Quantas linhas a perna andou desde o último topo/fundo. */
  len: number;
  /** O preço está na ponta da perna (no ponto mais extremo dela). */
  atTip: boolean;
}

export type RegimeKind = 'tendencia' | 'lateral' | 'misto' | 'indefinido';

export interface Regime {
  kind: RegimeKind;
  /** Razão de eficiência (0..1): quão "reto" foi o caminho nas últimas 20 rodadas. */
  er: number;
  /** Direção líquida das últimas 20 rodadas. */
  dir: Dir;
  text: string;
}

export interface Prediction {
  /** Direção da leitura (sinal do score). 0 = sem leitura. */
  dir: Dir;
  /** -1..1 (positivo favorece preto). */
  score: number;
  /** |score| atingiu o limiar de sinal forte. */
  signal: boolean;
  readings: Reading[];
  regime: Regime;
  strategy: Strategy;
  /** Direção do movimento atual: a cor da sequência em andamento. */
  move: Dir;
  leg: LegInfo | null;
  /** Soma das puxadas para cada lado. */
  pull: { black: number; red: number };
  /** Pirâmides e V em formação (ou que acabaram de fechar). */
  shapes: ActiveShape[];
  /** Figura de topos/fundos ativa (M, W, OCO, triplos...). */
  pattern: Pattern | null;
}

export interface EvalRecord {
  /** Índice da rodada na sessão (a previsão foi feita antes dela). */
  i: number;
  dir: Dir;
  score: number;
  signal: boolean;
  out: Outcome;
  /** Votos de cada indicador, na ordem de INDICATORS. */
  votes: Dir[];
}
