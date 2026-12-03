import { promises as fs } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { NewSpin, Session } from '../src/engine/types.ts';
import { colorOfNumber } from '../src/engine/roulette.ts';

interface DB {
  version: 1;
  sessions: Session[];
}

export const DATA_DIR = path.resolve(import.meta.dirname, '..', 'data');
const FILE = path.join(DATA_DIR, 'db.json');

let db: DB = { version: 1, sessions: [] };
let chain: Promise<void> = Promise.resolve();

export async function load(): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    const raw = await fs.readFile(FILE, 'utf8');
    const parsed = JSON.parse(raw) as DB;
    if (!Array.isArray(parsed.sessions)) throw new Error('formato inválido');
    db = parsed;
  } catch (err) {
    const e = err as NodeJS.ErrnoException;
    if (e.code === 'ENOENT') return;
    // Arquivo corrompido: guarda uma cópia em vez de apagar e começa vazio.
    const backup = path.join(DATA_DIR, `db.corrompido-${Date.now()}.json`);
    await fs.copyFile(FILE, backup).catch(() => {});
    console.warn(`[roleta] data/db.json ilegível (${e.message}). Cópia salva em ${backup}.`);
  }
}

async function writeAtomic(data: string): Promise<void> {
  const tmp = `${FILE}.tmp`;
  await fs.writeFile(tmp, data, 'utf8');
  for (let attempt = 0; ; attempt++) {
    try {
      await fs.rename(tmp, FILE);
      return;
    } catch (err) {
      // No Windows o antivírus às vezes segura o arquivo por um instante.
      if (attempt >= 5) throw err;
      await new Promise((r) => setTimeout(r, 50 * (attempt + 1)));
    }
  }
}

/** Grava em fila (uma escrita por vez), sempre o estado mais recente. */
function persist(): Promise<void> {
  const data = JSON.stringify(db);
  chain = chain.then(() => writeAtomic(data)).catch((err) => console.error('[roleta] erro ao salvar:', err));
  return chain;
}

export class NotFound extends Error {}
export class BadRequest extends Error {}

const find = (id: string) => {
  const s = db.sessions.find((x) => x.id === id);
  if (!s) throw new NotFound('Sessão não encontrada');
  return s;
};

export const listSessions = () => db.sessions;

export async function createSession(name: unknown, note: unknown): Promise<Session> {
  const clean = typeof name === 'string' && name.trim() ? name.trim().slice(0, 80) : `Sessão ${db.sessions.length + 1}`;
  const s: Session = {
    id: randomUUID(),
    name: clean,
    note: typeof note === 'string' && note.trim() ? note.trim().slice(0, 200) : undefined,
    createdAt: Date.now(),
    spins: [],
  };
  db.sessions.push(s);
  await persist();
  return s;
}

export async function updateSession(id: string, patch: { name?: unknown; note?: unknown }): Promise<Session> {
  const s = find(id);
  if (typeof patch.name === 'string' && patch.name.trim()) s.name = patch.name.trim().slice(0, 80);
  if (typeof patch.note === 'string') s.note = patch.note.trim().slice(0, 200) || undefined;
  await persist();
  return s;
}

export async function deleteSession(id: string): Promise<void> {
  find(id);
  db.sessions = db.sessions.filter((s) => s.id !== id);
  await persist();
}

function validateSpin(x: unknown): NewSpin {
  const v = x as Partial<NewSpin>;
  if (v && typeof v.n === 'number') {
    if (!Number.isInteger(v.n) || v.n < 0 || v.n > 36) throw new BadRequest(`Número inválido: ${v.n}`);
    return { o: colorOfNumber(v.n), n: v.n };
  }
  if (v && (v.o === 'B' || v.o === 'R' || v.o === 'Z')) return { o: v.o };
  throw new BadRequest('Rodada inválida (use o: "B" | "R" | "Z" ou n: 0–36).');
}

export async function addSpins(id: string, spins: unknown): Promise<Session> {
  const s = find(id);
  if (!Array.isArray(spins) || spins.length === 0) throw new BadRequest('Envie ao menos uma rodada.');
  if (spins.length > 10000) throw new BadRequest('Máximo de 10.000 rodadas por vez.');
  const now = Date.now();
  const valid = spins.map(validateSpin);
  for (const v of valid) s.spins.push(v.n === undefined ? { o: v.o, t: now } : { o: v.o, n: v.n, t: now });
  await persist();
  return s;
}

export async function undoSpin(id: string): Promise<Session> {
  const s = find(id);
  s.spins.pop();
  await persist();
  return s;
}

export const exportAll = () => db;
