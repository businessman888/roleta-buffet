/**
 * Roda o motor em rodadas simuladas e mostra o placar.
 *   npm run simular                 → roleta justa
 *   npm run simular -- viciada 0.6  → roleta que repete a cor com 60% de chance
 */
import { runEngine } from '../src/engine/engine.ts';
import { BUCKETS, INDICATORS, SIGNAL_THRESHOLD, STRATEGY_LABEL } from '../src/engine/meta.ts';
import { compareStrategies, STRATEGIES } from '../src/engine/compare.ts';
import { mergeEvals, summarize, verdict } from '../src/engine/stats.ts';
import { shapeName, shapeStats } from '../src/engine/shapes.ts';
import { fairSpins, mulberry32, stickySpins, toSessions } from './rng.ts';

const mode = process.argv[2] ?? 'justa';
const pSame = Number(process.argv[3] ?? 0.6);
const SESSIONS = 40;
const SPINS = 500;

const rand = mulberry32(12345);
const seqs = Array.from({ length: SESSIONS }, () => (mode === 'viciada' ? stickySpins(rand, SPINS, pSame) : fairSpins(rand, SPINS)));
const sessions = toSessions(seqs);

const t0 = performance.now();
const out = runEngine(sessions, sessions[sessions.length - 1].id, true);
const ms = performance.now() - t0;
const s = summarize(mergeEvals(out.evals));

const pc = (h: number, n: number) => (n ? `${((100 * h) / n).toFixed(1)}%` : '—');
console.log(`\nRoleta ${mode}${mode === 'viciada' ? ` (repete a cor ${pSame * 100}%)` : ''}: ${SESSIONS} sessões × ${SPINS} rodadas = ${SESSIONS * SPINS} rodadas  (${ms.toFixed(0)} ms)\n`);
console.log(`Todas as leituras : ${pc(s.hits, s.n)} de ${s.n}  (zeros durante previsão: ${s.zeros})`);
console.log(`Sinais fortes (≥${SIGNAL_THRESHOLD * 100}%): ${pc(s.sigHits, s.sigN)} de ${s.sigN}  (${pc(s.sigN + s.sigZeros, s.predicted)} das rodadas)`);
console.log(`Banca simulada    : todas ${s.bankAll.at(-1)} fichas · só sinais fortes ${s.bankSig.at(-1)} fichas`);
console.log(`Conclusão         : ${verdict(s.hits, s.n).text}\n`);
console.log('Por indicador:');
INDICATORS.forEach((m, i) => {
  const t = s.perIndicator[i];
  console.log(`  ${m.name.padEnd(40)} ${pc(t.hits, t.n).padStart(6)}  (${t.n} votos)  peso final ${out.memory.perfFactor(i).toFixed(2)}×`);
});
console.log('\nPor força do sinal:');
BUCKETS.forEach((b, i) => {
  const t = s.buckets[i];
  console.log(`  ${b.label.padEnd(22)} ${pc(t.hits, t.n).padStart(6)}  (${t.n})`);
});

console.log('\nPor estratégia:');
const cmp = compareStrategies(sessions, sessions[sessions.length - 1].id, true);
for (const st of STRATEGIES) {
  const x = cmp[st];
  console.log(`  ${STRATEGY_LABEL[st].padEnd(18)} ${pc(x.hits, x.n).padStart(6)}  de ${x.n} · banca ${x.bankAll.at(-1)} fichas`);
}

console.log('\nPirâmides e V que se completaram (observado × esperado pela geometria):');
for (const x of shapeStats(seqs)) {
  console.log(`  ${shapeName(x.kind, x.scale).padEnd(18)} ${pc(x.closed, x.n).padStart(6)}  ×  ${pc(x.expected, x.n).padStart(6)}  (${x.n} formações)`);
}
