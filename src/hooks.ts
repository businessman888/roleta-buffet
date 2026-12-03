import { useEffect, useRef, useState } from 'react';

/** Largura de um elemento, atualizada quando a janela muda. */
export function useWidth<T extends HTMLElement>(initial = 600) {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(initial);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(200, Math.floor(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

export const fmtPct = (x: number, digits = 0) =>
  `${(x * 100).toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;

export const fmtNum = (x: number, digits = 1) =>
  x.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: digits });
