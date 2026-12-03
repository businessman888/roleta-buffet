import type { Outcome, Session } from '../src/engine/types.ts';

/** Gerador pseudoaleatório determinístico (mulberry32). */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Roleta europeia justa: 18/37 preto, 18/37 vermelho, 1/37 zero. */
export function fairSpins(rand: () => number, n: number): Outcome[] {
  return Array.from({ length: n }, () => {
    const x = Math.floor(rand() * 37);
    return x === 0 ? 'Z' : x <= 18 ? 'B' : 'R';
  });
}

/** Roleta "viciada" de teste: repete a cor anterior com probabilidade pSame. */
export function stickySpins(rand: () => number, n: number, pSame: number): Outcome[] {
  const out: Outcome[] = [];
  let prev: Outcome = 'B';
  for (let i = 0; i < n; i++) {
    if (rand() < 1 / 37) { out.push('Z'); continue; }
    const o: Outcome = rand() < pSame ? prev : prev === 'B' ? 'R' : 'B';
    out.push(o);
    prev = o;
  }
  return out;
}

export function toSessions(seqs: Outcome[][]): Session[] {
  return seqs.map((seq, i) => ({
    id: `sim-${i}`,
    name: `Simulação ${i + 1}`,
    createdAt: i,
    spins: seq.map((o, j) => ({ o, t: j })),
  }));
}
