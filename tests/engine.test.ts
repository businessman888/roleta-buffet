import { describe, expect, it } from 'vitest';
import type { Outcome } from '../src/engine/types.ts';
import { predict, runBase, runCurrent, runEngine } from '../src/engine/engine.ts';
import { Memory } from '../src/engine/memory.ts';
import { channelAt, detectPattern, pricesOf, seriesOf, zigzag } from '../src/engine/series.ts';
import { activeShapes, shapeHistory, shapeStats } from '../src/engine/shapes.ts';
import { parseSequence } from '../src/engine/parse.ts';
import { binomPValue, mergeEvals, seqStats, summarize, wilson } from '../src/engine/stats.ts';
import { fairSpins, mulberry32, stickySpins, toSessions } from '../scripts/rng.ts';

const S = (s: string) => s.split('') as Outcome[];

describe('série de preços', () => {
  it('preto sobe, vermelho desce, zero fica', () => {
    expect(pricesOf(S('BBRZB'))).toEqual([0, 1, 2, 1, 1, 2]);
  });

  it('zigzag marca topos e fundos depois de voltar 2 níveis', () => {
    // 0 1 2 3 2 1 2 3 4 3 2
    const p = pricesOf(S('BBBRRBBBRR'));
    const zz = zigzag(p, p.length - 1);
    expect(zz.pivots.map((x) => [x.type, x.p])).toEqual([['L', 0], ['H', 3], ['L', 1], ['H', 4]]);
    expect(zz.dir).toBe(-1);
  });
});

describe('figuras', () => {
  it('detecta topo duplo (M) com a perna direita descendo', () => {
    // sobe a 4, cai a 2, sobe a 4, cai a 2
    const seq = S('BBBBRRBBRR');
    const p = pricesOf(seq);
    const zz = zigzag(p, p.length - 1);
    const pat = detectPattern(p, p.length - 1, zz);
    expect(pat?.kind).toBe('M');
    expect(pat?.dir).toBe(-1);
  });

  it('detecta fundo duplo (W)', () => {
    const seq = S('RRRRBBRRBB');
    const p = pricesOf(seq);
    const pat = detectPattern(p, p.length - 1, zigzag(p, p.length - 1));
    expect(pat?.kind).toBe('W');
    expect(pat?.dir).toBe(1);
  });
});

describe('pirâmides e V', () => {
  const at = (s: string) => {
    const p = pricesOf(S(s));
    return activeShapes(p, p.length - 1);
  };

  it('pirâmide se formando: alvo é o nível da ponta esquerda e a leitura é descer', () => {
    const shapes = at('BBBBRR');
    // reta e grande coincidem: conta uma vez só
    expect(shapes).toHaveLength(1);
    expect(shapes[0]).toMatchObject({ scale: 'grande', kind: 'piramide', state: 'formando', target: 0, remaining: 2, expected: -1 });
    expect(shapes[0].chance).toBeCloseTo(3 / 5, 10);
  });

  it('pirâmide que acabou de fechar aponta a virada; depois de passar do alvo, some', () => {
    expect(at('BBBBRRRR').every((x) => x.state === 'fechou' && x.expected === 1)).toBe(true);
    expect(at('BBBBRRRR').length).toBeGreaterThan(0);
    expect(at('BBBBRRRRR')).toEqual([]);
  });

  it('V com as duas pontas iguais é desenhado', () => {
    // sobe 1, desce 3, sobe 3: pontas do V no mesmo nível
    const { drawn } = shapeHistory(pricesOf(S('BRRRBBB')));
    expect(drawn).toContainEqual(expect.objectContaining({ kind: 'v', equal: true, left: expect.objectContaining({ p: 1 }), right: expect.objectContaining({ p: 1 }) }));
  });

  it('roleta justa: figuras fecham na proporção que a geometria prevê', () => {
    const rand = mulberry32(31);
    for (const s of shapeStats(Array.from({ length: 40 }, () => fairSpins(rand, 500)))) {
      expect(s.n).toBeGreaterThan(200);
      expect(Math.abs(s.closed - s.expected) / s.n).toBeLessThan(0.04);
    }
  });
});

describe('figuras novas e linhas', () => {
  const full = (s: string) => {
    const p = pricesOf(S(s));
    const t = p.length - 1;
    const zz = zigzag(p, t);
    return { pat: detectPattern(p, t, zz), ch: channelAt(zz, t) };
  };

  it('topo triplo', () => {
    expect(full('BBBBRRBBRRBBRR').pat?.kind).toBe('TT');
  });

  it('três pirâmides em escada', () => {
    expect(full('BBBRRBBBBRRBBBBRR').pat?.kind).toBe('P3');
  });

  it('dá nome ao canal de alta e à caixa', () => {
    expect(full('BBBBRRBBBBRRBBBBRR').ch.label).toBe('Canal de alta');
    expect(full('BBBBRRBBRRBBRR').ch.label).toBe('Caixa (retângulo)');
  });
});

describe('importação', () => {
  it('aceita letras, números e emojis', () => {
    expect(parseSequence('PPV z').spins.map((s) => s.o)).toEqual(['B', 'B', 'R', 'Z']);
    expect(parseSequence('32, 15 0 26').spins).toEqual([
      { o: 'R', n: 32 }, { o: 'B', n: 15 }, { o: 'Z', n: 0 }, { o: 'B', n: 26 },
    ]);
    expect(parseSequence('⚫🔴🟢').spins.map((s) => s.o)).toEqual(['B', 'R', 'Z']);
  });

  it('inverte lista do mais recente para o mais antigo e aponta inválidos', () => {
    const r = parseSequence('P V X 40', true);
    expect(r.spins.map((s) => s.o)).toEqual(['R', 'B']);
    expect(r.invalid).toEqual(['X', '40']);
  });
});

describe('motor', () => {
  it('não olha o futuro: a previsão em t só depende de seq[0..t-1]', () => {
    const seq = fairSpins(mulberry32(7), 300);
    const full = seriesOf(seq);
    const mem = new Memory();
    for (let t = 0; t < 120; t++) mem.learn(seq, t, predict(seq, full, t, mem));
    for (const t of [120, 150, 200]) {
      const a = predict(seq, full, t, mem.clone());
      const cut = seq.slice(0, t);
      const b = predict(cut, seriesOf(cut), t, mem.clone());
      expect(a.score).toBeCloseTo(b.score, 12);
      expect(a.readings.map((r) => r.text)).toEqual(b.readings.map((r) => r.text));
    }
  });

  it('cache das outras sessões dá o mesmo resultado que rodar tudo', () => {
    const rand = mulberry32(3);
    const sessions = toSessions([fairSpins(rand, 200), fairSpins(rand, 150), fairSpins(rand, 90)]);
    const full = runEngine(sessions, 'sim-1', true);
    const cached = runCurrent(runBase(sessions, 'sim-1', true), sessions[1]);
    expect(cached.next?.score).toBe(full.next?.score);
    expect(mergeEvals(cached.evals).length).toBe(440);
  });

  it('roleta justa: acerto fica perto de 50% (não existe vantagem)', () => {
    const rand = mulberry32(2024);
    const sessions = toSessions(Array.from({ length: 20 }, () => fairSpins(rand, 500)));
    const s = summarize(mergeEvals(runEngine(sessions, 'sim-19', true).evals));
    expect(s.n).toBeGreaterThan(9000);
    expect(s.hits / s.n).toBeGreaterThan(0.48);
    expect(s.hits / s.n).toBeLessThan(0.52);
  });

  it('roleta com vício real (repete a cor 60%): o motor aprende e acerta acima de 55%', () => {
    const rand = mulberry32(99);
    const sessions = toSessions(Array.from({ length: 10 }, () => stickySpins(rand, 400, 0.6)));
    const s = summarize(mergeEvals(runEngine(sessions, 'sim-9', true).evals));
    expect(s.hits / s.n).toBeGreaterThan(0.55);
  });
});

describe('estratégias', () => {
  const acc = (seqs: Outcome[][], strategy: 'auto' | 'seguir' | 'quebra') => {
    const sessions = toSessions(seqs);
    const s = summarize(mergeEvals(runEngine(sessions, sessions[sessions.length - 1].id, true, strategy).evals));
    return s.hits / s.n;
  };

  it('roleta que repete a cor: "seguir tendência" vence "prever quebra"', () => {
    const rand = mulberry32(5);
    const seqs = Array.from({ length: 8 }, () => stickySpins(rand, 400, 0.6));
    expect(acc(seqs, 'seguir')).toBeGreaterThan(acc(seqs, 'quebra') + 0.03);
  });

  it('roleta que alterna demais: "prever quebra" vence "seguir tendência"', () => {
    const rand = mulberry32(6);
    const seqs = Array.from({ length: 8 }, () => stickySpins(rand, 400, 0.4));
    expect(acc(seqs, 'quebra')).toBeGreaterThan(acc(seqs, 'seguir') + 0.03);
  });

  it('o automático aprende o lado certo nos dois casos', () => {
    const rand = mulberry32(7);
    const sticky = Array.from({ length: 8 }, () => stickySpins(rand, 400, 0.6));
    const alt = Array.from({ length: 8 }, () => stickySpins(rand, 400, 0.4));
    expect(acc(sticky, 'auto')).toBeGreaterThan(0.55);
    expect(acc(alt, 'auto')).toBeGreaterThan(0.55);
  });

  it('a previsão separa as puxadas de cada lado e marca votos a favor / contra o movimento', () => {
    const seq = S('RRRRBBBBBBBB'.repeat(3));
    const p = predict(seq, seriesOf(seq), seq.length, new Memory());
    const sum = p.readings.reduce((a, r) => a + r.contrib, 0);
    expect(p.pull.black - p.pull.red).toBeCloseTo(sum, 9);
    expect(p.move).toBe(1);
    for (const r of p.readings) if (r.dir !== 0) expect(r.side).toBe(r.dir === 1 ? 'favor' : 'contra');
  });
});

describe('estatística', () => {
  it('intervalo de Wilson e p-valor binomial', () => {
    const [lo, hi] = wilson(50, 100);
    expect(lo).toBeCloseTo(0.404, 2);
    expect(hi).toBeCloseTo(0.596, 2);
    expect(binomPValue(50, 100)).toBeCloseTo(1, 5);
    expect(binomPValue(60, 100)).toBeCloseTo(0.0569, 3);
    expect(binomPValue(5600, 10000)).toBeLessThan(1e-6);
  });

  it('teste de sequências: alternância perfeita dá z alto; blocos longos dão z negativo', () => {
    const alt = S('BR'.repeat(30));
    expect(seqStats([alt]).runsTest!.z).toBeGreaterThan(5);
    const blocks = S('BBBBBBBBBBRRRRRRRRRR'.repeat(3));
    expect(seqStats([blocks]).runsTest!.z).toBeLessThan(-4);
  });

  it('conta sequências e maior sequência', () => {
    const st = seqStats([S('BBBRZRRBB')]);
    expect(st.longestB).toBe(3);
    expect(st.longestR).toBe(2);
    expect(st.zero).toBe(1);
    expect(st.current).toEqual({ color: 'B', k: 2 });
    expect(st.sinceZero).toBe(4);
  });
});
