import type { NewSpin, Prediction } from '../engine/types.ts';
import { CONFIDENCE, bucketOf } from '../engine/meta.ts';
import { dirLabel } from '../engine/roulette.ts';

interface Props {
  next: Prediction | null;
  hasSpins: boolean;
  onAdd: (spins: NewSpin[]) => void;
  onUndo: () => void;
}

/**
 * Barra fixa para telas estreitas (ex.: sistema em meia tela ao lado da mesa):
 * previsão e botões de registro sempre à vista, sem rolar a página.
 */
export function QuickBar({ next, hasSpins, onAdd, onUndo }: Props) {
  const dir = next?.dir ?? 0;
  const conf = next ? CONFIDENCE[bucketOf(Math.abs(next.score))] : null;
  const press = (o: NewSpin['o']) => (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    onAdd([{ o }]);
  };
  return (
    <div className="quickbar">
      <div className={`qb-next ${dir > 0 ? 'b' : dir < 0 ? 'r' : 'n'}`}>
        <small>Próxima</small>
        <b>{dir === 0 ? '—' : `${dir > 0 ? '▲' : '▼'} ${dirLabel(dir)}`}</b>
        {dir !== 0 && conf && <small>confiança {conf.label}</small>}
      </div>
      <button className="qb-btn b" onClick={press('B')}>
        Preto
      </button>
      <button className="qb-btn r" onClick={press('R')}>
        Vermelho
      </button>
      <button className="qb-btn z" onClick={press('Z')}>
        0
      </button>
      <button className="ghost" onClick={(e) => { e.currentTarget.blur(); onUndo(); }} disabled={!hasSpins} title="Desfazer">
        ↶
      </button>
    </div>
  );
}
