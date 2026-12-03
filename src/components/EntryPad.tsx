import { useState } from 'react';
import type { NewSpin, Spin } from '../engine/types.ts';
import { colorOfNumber, LETTER } from '../engine/roulette.ts';

interface Props {
  spins: Spin[];
  onAdd: (spins: NewSpin[]) => void;
  onUndo: () => void;
  onImport: () => void;
}

export function EntryPad({ spins, onAdd, onUndo, onImport }: Props) {
  const [numbers, setNumbers] = useState(false);
  const recent = spins.slice(-40);
  const offset = spins.length - recent.length;

  return (
    <section className="card entry">
      <div className="entry-row">
        <button className="spin-btn b" onClick={() => onAdd([{ o: 'B' }])} title="Atalho: P ou seta ↑">
          <span className="spin-icon">▲</span>
          <span>
            Preto
            <small>sobe 1 linha</small>
          </span>
          <kbd>P</kbd>
        </button>
        <button className="spin-btn r" onClick={() => onAdd([{ o: 'R' }])} title="Atalho: V ou seta ↓">
          <span className="spin-icon">▼</span>
          <span>
            Vermelho
            <small>desce 1 linha</small>
          </span>
          <kbd>V</kbd>
        </button>
        <button className="spin-btn z" onClick={() => onAdd([{ o: 'Z' }])} title="Atalho: Z">
          <span className="spin-icon">0</span>
          <span>
            Zero
            <small>fica no nível</small>
          </span>
          <kbd>Z</kbd>
        </button>
        <div className="entry-side">
          <button className="ghost" onClick={onUndo} disabled={!spins.length} title="Atalho: Backspace ou Ctrl+Z">
            ↶ Desfazer <kbd>⌫</kbd>
          </button>
          <button className={`ghost ${numbers ? 'on' : ''}`} onClick={() => setNumbers((v) => !v)}>
            # Por número
          </button>
          <button className="ghost" onClick={onImport}>
            ⇪ Importar histórico
          </button>
        </div>
      </div>

      {numbers && (
        <div className="numgrid" role="group" aria-label="Escolher número">
          <button className="num z zero" onClick={() => onAdd([{ o: 'Z', n: 0 }])}>
            0
          </button>
          {[3, 2, 1].map((row) =>
            Array.from({ length: 12 }, (_, c) => 3 * c + row).map((num) => (
              <button
                key={num}
                className={`num ${colorOfNumber(num) === 'R' ? 'r' : 'b'}`}
                style={{ gridRow: 4 - row, gridColumn: Math.floor((num - 1) / 3) + 2 }}
                onClick={() => onAdd([{ o: colorOfNumber(num), n: num }])}
              >
                {num}
              </button>
            )),
          )}
        </div>
      )}

      <div className="recent">
        <span className="recent-label">{spins.length ? `Últimas ${recent.length} de ${spins.length}` : 'Nenhuma rodada ainda — use os botões ou as teclas P / V / Z'}</span>
        <div className="recent-dots">
          {recent.map((s, k) => (
            <span key={offset + k} className={`dot ${s.o.toLowerCase()} ${k === recent.length - 1 ? 'last' : ''}`} title={`Rodada ${offset + k + 1}`}>
              {s.n ?? LETTER[s.o]}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
