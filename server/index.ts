import http from 'node:http';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import * as store from './store.ts';

const PROD = process.argv.includes('--prod');
const PORT = Number(process.env.PORT ?? 3737);
const ROOT = path.resolve(import.meta.dirname, '..');

await store.load();

const app = express();
const server = http.createServer(app);
app.use(express.json({ limit: '5mb' }));

const api = express.Router();
api.get('/sessions', (_req, res) => {
  res.json(store.listSessions());
});
api.post('/sessions', async (req, res) => {
  res.status(201).json(await store.createSession(req.body?.name, req.body?.note));
});
api.patch('/sessions/:id', async (req, res) => {
  res.json(await store.updateSession(req.params.id, req.body ?? {}));
});
api.delete('/sessions/:id', async (req, res) => {
  await store.deleteSession(req.params.id);
  res.status(204).end();
});
api.post('/sessions/:id/spins', async (req, res) => {
  res.json(await store.addSpins(req.params.id, req.body?.spins));
});
api.delete('/sessions/:id/spins/last', async (req, res) => {
  res.json(await store.undoSpin(req.params.id));
});
api.get('/export', (_req, res) => {
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Disposition', `attachment; filename="roleta-backup-${stamp}.json"`);
  res.json(store.exportAll());
});
api.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof store.NotFound) return res.status(404).json({ error: err.message });
  if (err instanceof store.BadRequest) return res.status(400).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: 'Erro interno' });
});
app.use('/api', api);

if (PROD) {
  const dist = path.join(ROOT, 'dist');
  app.use(express.static(dist));
  app.get('/{*splat}', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
} else {
  const { createServer } = await import('vite');
  const vite = await createServer({
    root: ROOT,
    server: { middlewareMode: true, hmr: { server } },
    appType: 'spa',
  });
  app.use(vite.middlewares);
}

server.listen(PORT, '127.0.0.1', () => {
  console.log(`\n  Roleta Buffet rodando em http://localhost:${PORT}  (${PROD ? 'produção' : 'desenvolvimento'})`);
  console.log(`  Dados salvos em ${store.DATA_DIR}\n`);
});
