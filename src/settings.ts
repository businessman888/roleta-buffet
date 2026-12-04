import type { Strategy } from './engine/types.ts';
import { useEffect, useState } from 'react';

export interface Settings {
  useGlobal: boolean;
  strategy: Strategy;
  mode: 'linha' | 'velas';
  windowSize: number; // 0 = tudo
  candle: number;
  show: {
    mm: boolean;
    bb: boolean;
    niveis: boolean;
    lt: boolean;
    fig: boolean;
    shapes: boolean;
    zz: boolean;
    acertos: boolean;
  };
}

export const DEFAULT_SETTINGS: Settings = {
  useGlobal: true,
  strategy: 'auto',
  mode: 'linha',
  windowSize: 80,
  candle: 5,
  show: { mm: true, bb: false, niveis: true, lt: true, fig: true, shapes: true, zz: false, acertos: true },
};

export function usePersistentState<T>(key: string, initial: T): [T, (v: T | ((p: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return initial;
      const parsed = JSON.parse(raw);
      return typeof initial === 'object' && initial !== null && !Array.isArray(initial) ? { ...initial, ...parsed } : parsed;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    localStorage.setItem(key, JSON.stringify(value));
  }, [key, value]);
  return [value, setValue];
}
