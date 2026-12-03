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
  | 'lta';

/**
 * Família do sinal, usada para ajustar o peso conforme o regime do gráfico:
 * - trend: segue o movimento (vale mais em tendência)
 * - reversion: aposta na volta (vale mais em mercado lateral)
 * - neutral: não depende do regime
 */
export type Family = 'trend' | 'reversion' | 'neutral';

export interface Reading {
  id: IndicatorId;
  name: string;
  /** O indicador tem dados suficientes para opinar. */
  available: boolean;
  dir: Dir;
  /** 0..1 */
  strength: number;
  family: Family;
  text: string;
  /** Peso final aplicado (base × regime × desempenho). */
  weight: number;
  /** Fatores que compõem o peso, para exibir. */
  regimeFactor: number;
  perfFactor: number;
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
