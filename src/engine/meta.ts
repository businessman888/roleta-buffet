import type { IndicatorId } from './types.ts';

export interface IndicatorMeta {
  id: IndicatorId;
  name: string;
  short: string;
  baseWeight: number;
  description: string;
}

/** Ordem fixa dos indicadores (os votos em EvalRecord seguem esta ordem). */
export const INDICATORS: IndicatorMeta[] = [
  {
    id: 'tendencia',
    name: 'Tendência (médias móveis)',
    short: 'MM',
    baseWeight: 1,
    description:
      'Compara a média móvel curta (8 rodadas) com a longa (21). Curta acima da longa = tendência de alta (favorece preto); abaixo = tendência de baixa (favorece vermelho). Segue a tendência.',
  },
  {
    id: 'ifr',
    name: 'IFR / RSI (14)',
    short: 'IFR',
    baseWeight: 0.8,
    description:
      'Índice de Força Relativa: % de pretos nas últimas 14 rodadas (sem zeros). Acima de 70 = "sobrecomprado" (favorece vermelho); abaixo de 30 = "sobrevendido" (favorece preto). Aposta na reversão.',
  },
  {
    id: 'bollinger',
    name: 'Bandas de Bollinger (20, 2)',
    short: 'BB',
    baseWeight: 0.8,
    description:
      'Média de 20 rodadas ± 2 desvios. Preço encostado na banda de cima tende a voltar para a média (vermelho); na de baixo, preto. Bandas muito estreitas indicam compressão.',
  },
  {
    id: 'sequencia',
    name: 'Sequência (pretos/vermelhos seguidos)',
    short: 'SEQ',
    baseWeight: 1,
    description:
      'Olha quantas cores iguais vieram seguidas e consulta o histórico: depois de k iguais, quantas vezes continuou e quantas vezes virou. Só opina quando já viu pelo menos 10 casos daquele tamanho; antes disso fica sem voto (não chuta continuar nem quebrar).',
  },
  {
    id: 'padrao',
    name: 'Padrão das últimas rodadas',
    short: 'PAD',
    baseWeight: 1,
    description:
      'Procura no histórico as mesmas últimas 6, 5, 4, 3 ou 2 rodadas (ex.: P·V·P·P) e conta o que veio depois. Usa o padrão mais longo com pelo menos 15 ocorrências.',
  },
  {
    id: 'figuras',
    name: 'Figuras (M, W, triplos, OCO)',
    short: 'FIG',
    baseWeight: 1,
    description:
      'Detecta topo e fundo duplo (M, W), triplos, três pirâmides em escada e ombro-cabeça-ombro. Começa com a leitura clássica de cada figura e vai aprendendo se, no seu histórico, ela costuma cumprir ou falhar.',
  },
  {
    id: 'niveis',
    name: 'Suporte, resistência e rompimentos',
    short: 'S/R',
    baseWeight: 1,
    description:
      'Níveis tocados 2+ vezes por topos/fundos viram suporte ou resistência. Teste do nível = tende a rejeitar (reversão). Rompimento do nível ou da máxima/mínima da sessão = tende a continuar.',
  },
  {
    id: 'lta',
    name: 'Linhas, canais e triângulos',
    short: 'LIN',
    baseWeight: 0.8,
    description:
      'Liga os dois últimos topos e os dois últimos fundos (LTA, LTB, canal, caixa ou triângulo). Tocar uma linha = tende a voltar; romper a linha = tende a continuar na direção do rompimento.',
  },
  {
    id: 'divergencia',
    name: 'Divergência (preço × força)',
    short: 'DIV',
    baseWeight: 1,
    description:
      'Ferramenta de quebra. Quando o gráfico faz um topo igual ou mais alto que o anterior, mas com menos força (IFR menor), a alta está perdendo fôlego → favorece vermelho. Fundo igual ou mais baixo com menos força vendedora → favorece preto.',
  },
  {
    id: 'exaustao',
    name: 'Exaustão da perna',
    short: 'EXA',
    baseWeight: 1,
    description:
      'Ferramenta de quebra. Mede quantas linhas a perna atual já andou desde o último topo/fundo e consulta o histórico: quando uma perna desse tamanho está na ponta, quantas vezes ela esticou mais uma linha e quantas vezes virou. Opina a partir de 10 casos.',
  },
  {
    id: 'simetria',
    name: 'Simetria (pirâmides e V)',
    short: 'SIM',
    baseWeight: 1,
    description:
      'Quando uma pirâmide ou um V está se formando, a leitura clássica é o lado direito espelhar o esquerdo até as duas pontas ficarem iguais; fechou a figura, tende a virar. Aprende com o histórico se essa leitura costuma acontecer.',
  },
];

export const INDICATOR_INDEX: Record<IndicatorId, number> = Object.fromEntries(
  INDICATORS.map((m, i) => [m.id, i]),
) as Record<IndicatorId, number>;

/** |score| a partir do qual a leitura é considerada "sinal forte". */
export const SIGNAL_THRESHOLD = 0.2;

/** Faixas de força para medir a taxa de acerto de cada intensidade de sinal. */
export const BUCKETS = [
  { min: 0, max: 0.1, label: 'Muito fraca (< 10%)' },
  { min: 0.1, max: 0.2, label: 'Fraca (10–20%)' },
  { min: 0.2, max: 0.35, label: 'Média (20–35%)' },
  { min: 0.35, max: Infinity, label: 'Forte (≥ 35%)' },
];

export function bucketOf(absScore: number): number {
  for (let b = 0; b < BUCKETS.length; b++) if (absScore < BUCKETS[b].max) return b;
  return BUCKETS.length - 1;
}

/** Parâmetros do aprendizado. */
export const STREAK_MAX_KEY = 8;
export const NGRAM_MAX = 6;
export const NGRAM_MIN = 2;
export const NGRAM_MIN_SUPPORT = 15;
export const STREAK_MIN_SUPPORT = 10;
export const LEG_MAX_KEY = 10;
export const LEG_MIN_SUPPORT = 10;
/** Figuras e simetria: começam com a leitura clássica, com o peso de PRIOR_N casos imaginários. */
export const PRIOR_N = 20;
export const FIG_PRIOR = 0.6;
export const SHAPE_PRIOR = 0.55;
/** Diferença mínima de IFR (pontos) para chamar de divergência (~2 rodadas em 14). */
export const DIV_MIN_GAP = 10;

/** Nomes das estratégias de leitura. */
export const STRATEGY_LABEL: Record<'auto' | 'seguir' | 'quebra', string> = {
  auto: 'Automático',
  seguir: 'Seguir tendência',
  quebra: 'Prever quebra',
};

/** Confiança a partir da força, nas mesmas faixas do placar. */
export const CONFIDENCE = [
  { label: 'muito baixa', dots: 1 },
  { label: 'baixa', dots: 2 },
  { label: 'média', dots: 3 },
  { label: 'alta', dots: 4 },
];
/** "Prior" do desempenho: começa como se tivesse 20 acertos e 20 erros. */
export const PERF_PRIOR = 40;
