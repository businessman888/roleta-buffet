import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { NewSpin } from '../engine/types.ts';
import { parseSequence } from '../engine/parse.ts';
import { LETTER } from '../engine/roulette.ts';

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <header>
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Fechar">
            ×
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}

export function SessionModal({
  title,
  initialName,
  initialNote = '',
  submitLabel,
  onClose,
  onSubmit,
}: {
  title: string;
  initialName: string;
  initialNote?: string;
  submitLabel: string;
  onClose: () => void;
  onSubmit: (name: string, note: string) => void;
}) {
  const [name, setName] = useState(initialName);
  const [note, setNote] = useState(initialNote);
  return (
    <Modal title={title} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(name.trim() || initialName, note.trim());
        }}
      >
        <label className="field">
          <span>Nome</span>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        </label>
        <label className="field">
          <span>Observação (mesa, cassino, horário…)</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="opcional" />
        </label>
        <footer>
          <button type="button" className="ghost" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="primary">
            {submitLabel}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

export function ImportModal({ onClose, onImport }: { onClose: () => void; onImport: (spins: NewSpin[]) => void }) {
  const [text, setText] = useState('');
  const [newestFirst, setNewestFirst] = useState(false);
  const parsed = useMemo(() => parseSequence(text, newestFirst), [text, newestFirst]);
  const count = (o: string) => parsed.spins.filter((s) => s.o === o).length;
  return (
    <Modal title="Importar histórico" onClose={onClose}>
      <p className="muted small">
        Cole a sequência de rodadas. Vale letras (<b>P</b>/<b>V</b>/<b>Z</b> ou B/R/G), números da roleta (0–36) ou emojis ⚫🔴🟢, separados ou não. Ex.:{' '}
        <code>PPVVPVZ</code> ou <code>32 15 0 26 3</code>.
      </p>
      <textarea autoFocus rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder="P P V V P P V V V P P P P …" />
      <label className="check">
        <input type="checkbox" checked={newestFirst} onChange={(e) => setNewestFirst(e.target.checked)} />
        A lista está do <b>mais recente</b> para o mais antigo (como muitos cassinos mostram)
      </label>
      <div className="import-preview">
        <div>
          <b>{parsed.spins.length}</b> rodadas · {count('B')} pretos · {count('R')} vermelhos · {count('Z')} zeros
          {parsed.invalid.length > 0 && <span className="warn"> · ignorados: {parsed.invalid.slice(0, 8).join(' ')}</span>}
        </div>
        <div className="recent-dots">
          {parsed.spins.slice(0, 120).map((s, i) => (
            <span key={i} className={`dot ${s.o.toLowerCase()}`}>
              {s.n ?? LETTER[s.o]}
            </span>
          ))}
          {parsed.spins.length > 120 && <span className="muted">…</span>}
        </div>
        <p className="muted small">Serão adicionadas ao final da sessão atual, da mais antiga para a mais recente.</p>
      </div>
      <footer>
        <button className="ghost" onClick={onClose}>
          Cancelar
        </button>
        <button className="primary" disabled={!parsed.spins.length} onClick={() => onImport(parsed.spins)}>
          Adicionar {parsed.spins.length || ''} rodadas
        </button>
      </footer>
    </Modal>
  );
}
