import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { ZodError } from 'zod';
import { routeurChoix } from './routes/choices.js';
import { routeurRuns } from './routes/runs.js';
import { routeurScenarios } from './routes/scenarios.js';
import { ErreurValidation } from './services/dataIo.js';
import { RACINE_SERVEUR } from './services/storage.js';

export function creerApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/scenarios', routeurScenarios);
  app.use('/api/runs', routeurRuns);
  app.use('/api/choices', routeurChoix);

  // En production (npm run build puis npm start), le serveur sert aussi l'interface
  const dist = resolve(RACINE_SERVEUR, '..', 'client', 'dist');
  if (existsSync(dist)) {
    app.use(express.static(dist));
    app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(resolve(dist, 'index.html')));
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ErreurValidation) {
      res.status(422).json({ erreur: err.message, details: err.details });
    } else if (err instanceof ZodError) {
      res.status(422).json({ erreur: 'Données invalides', details: err.issues.map((i) => `${i.path.join('.')} : ${i.message}`) });
    } else {
      console.error(err);
      res.status(500).json({ erreur: err instanceof Error ? err.message : 'Erreur interne' });
    }
  });
  return app;
}

