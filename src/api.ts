import type { NewSpin, Session } from './engine/types.ts';

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...init?.headers } });
  if (!r.ok) {
    const body = await r.json().catch(() => ({}));
    throw new Error(body.error ?? `Erro ${r.status}`);
  }
  return (r.status === 204 ? undefined : await r.json()) as T;
}

export const api = {
  list: () => req<Session[]>('/api/sessions'),
  create: (name: string, note: string) => req<Session>('/api/sessions', { method: 'POST', body: JSON.stringify({ name, note }) }),
  update: (id: string, patch: { name?: string; note?: string }) =>
    req<Session>(`/api/sessions/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  remove: (id: string) => req<void>(`/api/sessions/${id}`, { method: 'DELETE' }),
  addSpins: (id: string, spins: NewSpin[]) =>
    req<Session>(`/api/sessions/${id}/spins`, { method: 'POST', body: JSON.stringify({ spins }) }),
  undo: (id: string) => req<Session>(`/api/sessions/${id}/spins/last`, { method: 'DELETE' }),
};
