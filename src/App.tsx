import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { NewSpin, Session } from './engine/types.ts';
import { api } from './api.ts';
import { runBase, runCurrent } from './engine/engine.ts';
import { compareStrategies } from './engine/compare.ts';
import { computeOverlays } from './engine/overlays.ts';
import { pricesOf } from './engine/series.ts';
import { mergeEvals, seqStats, summarize } from './engine/stats.ts';
import { DEFAULT_SETTINGS, usePersistentState, type Settings } from './settings.ts';
import { Chart, COLORS } from './components/Chart.tsx';
import { EntryPad } from './components/EntryPad.tsx';
import { PredictionPanel } from './components/PredictionPanel.tsx';
import { Scoreboard } from './components/Scoreboard.tsx';
import { StatsPanel } from './components/StatsPanel.tsx';
import { HowItWorks } from './components/HowItWorks.tsx';
import { QuickBar } from './components/QuickBar.tsx';
import { shapeStats } from './engine/shapes.ts';
import { ImportModal, SessionModal } from './components/Modals.tsx';

type Tab = 'placar' | 'stats' | 'como';
type ModalKind = null | 'new' | 'rename' | 'import';

const defaultName = () => {
  const d = new Date();
  return `Sessão ${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
};

const OVERLAY_TOGGLES: { key: keyof Settings['show']; label: string; color: string }[] = [
  { key: 'mm', label: 'Médias', color: COLORS.mmFast },
  { key: 'bb', label: 'Bollinger', color: COLORS.bb },
  { key: 'niveis', label: 'Suporte/Resist.', color: COLORS.level },
  { key: 'shapes', label: 'Pirâmides e V', color: COLORS.piramide },
  { key: 'lt', label: 'Linhas/Canais', color: COLORS.lta },
  { key: 'fig', label: 'Figuras', color: COLORS.fig },
  { key: 'zz', label: 'ZigZag', color: COLORS.zz },
  { key: 'acertos', label: 'Acertos', color: COLORS.hit },
];

export default function App() {
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [currentId, setCurrentId] = usePersistentState<string | null>('rb.current', null);
  const [rawSettings, setSettings] = usePersistentState<Settings>('rb.settings', DEFAULT_SETTINGS);
  const settings: Settings = { ...DEFAULT_SETTINGS, ...rawSettings, show: { ...DEFAULT_SETTINGS.show, ...rawSettings.show } };
  const [tab, setTab] = usePersistentState<Tab>('rb.tab', 'placar');
  const [modal, setModal] = useState<ModalKind>(null);
  const [toast, setToast] = useState<string | null>(null);

  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const pending = useRef(0);

  const reload = useCallback(async () => {
    try {
      setSessions(await api.list());
      setLoadError(null);
    } catch (e) {
      setLoadError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(id);
  }, [toast]);

  const current = useMemo(() => {
    if (!sessions?.length) return null;
    return sessions.find((s) => s.id === currentId) ?? sessions[sessions.length - 1];
  }, [sessions, currentId]);

  // ---- Motor (as outras sessões ficam em cache; só a atual é recalculada a cada rodada) ----
  const othersKey = sessions
    ? `${settings.useGlobal}|${settings.strategy}|${current?.id}|${sessions
        .filter((s) => s.id !== current?.id)
        .map((s) => `${s.id}:${s.spins.length}`)
        .join(',')}`
    : '';
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const base = useMemo(() => (sessions ? runBase(sessions, current?.id ?? null, settings.useGlobal, settings.strategy) : null), [othersKey]);
  const engine = useMemo(() => (base ? runCurrent(base, current, settings.strategy) : null), [base, current, settings.strategy]);

  const seq = useMemo(() => current?.spins.map((s) => s.o) ?? [], [current]);
  const prices = useMemo(() => pricesOf(seq), [seq]);
  const overlays = useMemo(() => computeOverlays(prices), [prices]);
  const evals = (current && engine?.evals.get(current.id)) || [];
  const sessionSummary = useMemo(() => summarize(evals), [evals]);
  const globalSummary = useMemo(() => summarize(engine ? mergeEvals(engine.evals) : []), [engine]);
  const allSeqs = useMemo(() => {
    if (!sessions) return [];
    const others = sessions.filter((s) => s.id !== current?.id).map((s) => s.spins.map((x) => x.o));
    return current ? [...others, seq] : others;
  }, [sessions, current, seq]);
  const sinceZero = useMemo(() => seqStats([seq]).sinceZero, [seq]);
  // figuras já fechadas em todo o histórico (ou só nesta sessão, se o aprendizado global estiver desligado)
  const drawingStats = useMemo(() => shapeStats(settings.useGlobal ? allSeqs : [seq]), [settings.useGlobal, allSeqs, seq]);

  // ---- Alterações (em fila, com atualização otimista) ----
  const mutate = useCallback(
    (id: string, optimistic: (s: Session) => Session, request: () => Promise<Session>) => {
      setSessions((ss) => ss?.map((s) => (s.id === id ? optimistic(s) : s)) ?? ss);
      pending.current++;
      queue.current = queue.current.then(async () => {
        try {
          const updated = await request();
          pending.current--;
          if (pending.current === 0) setSessions((ss) => ss?.map((s) => (s.id === id ? updated : s)) ?? ss);
        } catch (e) {
          pending.current--;
          setToast(`Não foi possível salvar: ${(e as Error).message}`);
          reload();
        }
      });
    },
    [reload],
  );

  const addSpins = useCallback(
    (spins: NewSpin[]) => {
      if (!current) return;
      const now = Date.now();
      mutate(
        current.id,
        (s) => ({ ...s, spins: [...s.spins, ...spins.map((x) => ({ ...x, t: now }))] }),
        () => api.addSpins(current.id, spins),
      );
    },
    [current, mutate],
  );

  const undo = useCallback(() => {
    if (!current?.spins.length) return;
    mutate(current.id, (s) => ({ ...s, spins: s.spins.slice(0, -1) }), () => api.undo(current.id));
  }, [current, mutate]);

  // ---- Teclado ----
  const keyRef = useRef({ addSpins, undo, modal });
  keyRef.current = { addSpins, undo, modal };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (keyRef.current.modal || el.closest('input, textarea, select, [contenteditable]')) return;
      if (e.altKey || e.metaKey) return;
      const k = e.key.toLowerCase();
      if (e.ctrlKey) {
        if (k === 'z') {
          e.preventDefault();
          keyRef.current.undo();
        }
        return;
      }
      if (k === 'p' || k === 'arrowup') keyRef.current.addSpins([{ o: 'B' }]);
      else if (k === 'v' || k === 'arrowdown') keyRef.current.addSpins([{ o: 'R' }]);
      else if (k === 'z') keyRef.current.addSpins([{ o: 'Z' }]);
      else if (k === 'backspace') keyRef.current.undo();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ---- Sessões ----
  const createSession = async (name: string, note: string) => {
    try {
      const s = await api.create(name, note);
      setSessions((ss) => [...(ss ?? []), s]);
      setCurrentId(s.id);
      setModal(null);
    } catch (e) {
      setToast((e as Error).message);
    }
  };

  const renameSession = async (name: string, note: string) => {
    if (!current) return;
    try {
      const s = await api.update(current.id, { name, note });
      setSessions((ss) => ss?.map((x) => (x.id === s.id ? s : x)) ?? ss);
      setModal(null);
    } catch (e) {
      setToast((e as Error).message);
    }
  };

  const deleteSession = async () => {
    if (!current) return;
    if (!window.confirm(`Excluir a sessão "${current.name}" e suas ${current.spins.length} rodadas? Isso não pode ser desfeito.`)) return;
    try {
      await api.remove(current.id);
      setSessions((ss) => ss?.filter((s) => s.id !== current.id) ?? ss);
      setCurrentId(null);
    } catch (e) {
      setToast((e as Error).message);
    }
  };

  const setShow = (key: keyof Settings['show']) => setSettings({ ...settings, show: { ...settings.show, [key]: !settings.show[key] } });

  // ---- Render ----
  if (loadError) {
    return (
      <div className="center-msg">
        <h2>Não consegui falar com o servidor local</h2>
        <p>{loadError}</p>
        <button className="primary" onClick={reload}>
          Tentar de novo
        </button>
      </div>
    );
  }
  if (!sessions) return <div className="center-msg muted">Carregando…</div>;

  const P = prices[prices.length - 1] ?? 0;
  const sessionsUsed = settings.useGlobal ? sessions.length : 1;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo" aria-hidden>
            <svg viewBox="0 0 32 32" width="28" height="28">
              <circle cx="16" cy="16" r="15" fill="#141414" />
              <path d="M16 1a15 15 0 0 1 15 15H16z" fill="#d4202c" />
              <path d="M16 31A15 15 0 0 1 1 16h15z" fill="#d4202c" />
              <circle cx="16" cy="16" r="4.5" fill="#12a150" stroke="#fff" strokeWidth="1.5" />
            </svg>
          </span>
          <div>
            <b>Roleta Buffet</b>
            <small>análise gráfica de preto × vermelho</small>
          </div>
        </div>

        {current && (
          <div className="session-bar">
            <select value={current.id} onChange={(e) => { setCurrentId(e.target.value); e.target.blur(); }} aria-label="Sessão">
              {[...sessions]
                .sort((a, b) => b.createdAt - a.createdAt)
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} · {s.spins.length} rodadas
                  </option>
                ))}
            </select>
            <button className="ghost small" onClick={() => setModal('rename')} title="Renomear">
              ✎
            </button>
            <button className="ghost small danger" onClick={deleteSession} title="Excluir sessão">
              🗑
            </button>
          </div>
        )}

        <div className="top-actions">
          <label className="switch" title="Usa as sessões anteriores para aprender sequências, padrões e o desempenho dos indicadores">
            <input type="checkbox" checked={settings.useGlobal} onChange={(e) => setSettings({ ...settings, useGlobal: e.target.checked })} />
            <span className="slider" />
            Aprender com todas as sessões
          </label>
          <a className="ghost small" href="/api/export" download>
            ⤓ Backup
          </a>
          <button className="primary" onClick={() => setModal('new')}>
            + Nova sessão
          </button>
        </div>
      </header>

      {!current ? (
        <div className="welcome card">
          <h2>Comece uma sessão</h2>
          <p>
            Cada sessão é um gráfico que começa do zero. A cada rodada da roleta você marca <b>preto</b> (sobe) ou <b>vermelho</b> (desce), o gráfico se desenha e
            os indicadores dizem para onde ele tende na próxima. Tudo o que você registrar fica salvo no seu computador.
          </p>
          <button className="primary big" onClick={() => setModal('new')}>
            + Criar primeira sessão
          </button>
        </div>
      ) : (
        <>
          <main className="main-grid">
            <div className="left">
              <section className="card chart-card">
                <div className="chart-toolbar">
                  <div className="chart-title">
                    <h2>{current.name}</h2>
                    <div className="chips">
                      <span className="chip">{current.spins.length} rodadas</span>
                      <span className="chip">
                        nível <b>{P}</b>
                      </span>
                      <span className="chip">máx {Math.max(...prices)}</span>
                      <span className="chip">mín {Math.min(...prices)}</span>
                      {current.note && <span className="chip note">{current.note}</span>}
                    </div>
                  </div>
                  <div className="chart-controls">
                    <div className="seg">
                      <button className={settings.mode === 'linha' ? 'on' : ''} onClick={() => setSettings({ ...settings, mode: 'linha' })}>
                        Linha
                      </button>
                      <button className={settings.mode === 'velas' ? 'on' : ''} onClick={() => setSettings({ ...settings, mode: 'velas' })}>
                        Velas
                      </button>
                    </div>
                    {settings.mode === 'velas' && (
                      <select value={settings.candle} onChange={(e) => { setSettings({ ...settings, candle: Number(e.target.value) }); e.target.blur(); }} aria-label="Rodadas por vela">
                        {[3, 5, 10, 20].map((g) => (
                          <option key={g} value={g}>
                            {g} rodadas/vela
                          </option>
                        ))}
                      </select>
                    )}
                    <select value={settings.windowSize} onChange={(e) => { setSettings({ ...settings, windowSize: Number(e.target.value) }); e.target.blur(); }} aria-label="Janela">
                      {[40, 80, 150, 300, 0].map((w) => (
                        <option key={w} value={w}>
                          {w ? `Últimas ${w}` : 'Tudo'}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="overlay-toggles">
                  {OVERLAY_TOGGLES.map((o) => (
                    <button key={o.key} className={`toggle ${settings.show[o.key] ? 'on' : ''}`} onClick={() => setShow(o.key)}>
                      <i style={{ background: o.color }} />
                      {o.label}
                    </button>
                  ))}
                  {settings.show.mm && settings.mode === 'linha' && (
                    <span className="legend-inline">
                      <i style={{ background: COLORS.mmFast }} /> MM8 <i style={{ background: COLORS.mmSlow }} /> MM21
                    </span>
                  )}
                </div>
                <Chart spins={current.spins} prices={prices} overlays={overlays} next={engine?.next ?? null} evals={evals} settings={settings} />
              </section>

              <EntryPad spins={current.spins} onAdd={addSpins} onUndo={undo} onImport={() => setModal('import')} />

          <section className="card tabs-card">
            <nav className="tabs">
              <button className={tab === 'placar' ? 'on' : ''} onClick={() => setTab('placar')}>
                Placar de acertos
              </button>
              <button className={tab === 'stats' ? 'on' : ''} onClick={() => setTab('stats')}>
                Estatísticas
              </button>
              <button className={tab === 'como' ? 'on' : ''} onClick={() => setTab('como')}>
                Como funciona
              </button>
            </nav>
            {tab === 'placar' && (
              <Scoreboard session={sessionSummary} global={globalSummary} memory={engine?.memory ?? null} useGlobal={settings.useGlobal} sessionsUsed={sessionsUsed} onCompare={() => compareStrategies(sessions ?? [], current.id, settings.useGlobal)} strategy={settings.strategy} />
            )}
            {tab === 'stats' && <StatsPanel current={seq} all={allSeqs} />}
            {tab === 'como' && <HowItWorks />}
          </section>
            </div>

            <PredictionPanel next={engine?.next ?? null} seq={seq} memory={engine?.memory ?? null} sinceZero={sinceZero} strategy={settings.strategy} onStrategy={(strategy) => setSettings({ ...settings, strategy })} channel={overlays.channel} shapeStats={drawingStats} />
          </main>
          <QuickBar next={engine?.next ?? null} hasSpins={current.spins.length > 0} onAdd={addSpins} onUndo={undo} />
        </>
      )}

      {modal === 'new' && <SessionModal title="Nova sessão" initialName={defaultName()} submitLabel="Criar sessão" onClose={() => setModal(null)} onSubmit={createSession} />}
      {modal === 'rename' && current && (
        <SessionModal
          title="Editar sessão"
          initialName={current.name}
          initialNote={current.note ?? ''}
          submitLabel="Salvar"
          onClose={() => setModal(null)}
          onSubmit={renameSession}
        />
      )}
      {modal === 'import' && current && (
        <ImportModal
          onClose={() => setModal(null)}
          onImport={(spins) => {
            addSpins(spins);
            setModal(null);
            setToast(`${spins.length} rodadas importadas.`);
          }}
        />
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
