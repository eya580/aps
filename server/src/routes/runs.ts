import { Router } from 'express';
import { z } from 'zod';
import type { RunRequest } from '@aps/shared';
import { ErreurValidation } from '../services/dataIo.js';
import { annulerRun, lancerRun, obtenirRun } from '../services/runManager.js';
import { chargerScenario, lireRun } from '../services/storage.js';

export const routeurRuns = Router();

const schemaRun = z.object({
  scenario_id: z.string(),
  entrepots: z.array(z.string()).min(1, 'Choisir au moins un entrepôt'),
  methodes: z.array(z.enum(['weighted_sum', 'nsga2', 'eps_constraint', 'pls'])).min(1, 'Choisir au moins une méthode'),
  limite_temps_s: z.coerce.number().min(1).max(3600),
  parametres: z.object({
    weighted_sum: z.object({ pas_lambda: z.coerce.number().min(0.005).max(0.5) }),
    nsga2: z.object({
      population: z.coerce.number().int().min(4).max(2000),
      generations: z.coerce.number().int().min(1).max(100000),
      p_croisement: z.coerce.number().min(0).max(1),
      p_mutation: z.coerce.number().min(0).max(1),
      graine: z.coerce.number().int(),
      part_initiale_m1: z.coerce.number().min(0).max(1),
    }),
    eps_constraint: z.object({ pas_min: z.coerce.number().min(0.001).max(60), n_max: z.coerce.number().int().min(2).max(25) }),
    pls: z.object({ taille_archive_max: z.coerce.number().int().min(10).max(5000) }),
  }),
});

routeurRuns.post('/', (req, res) => {
  const r = schemaRun.safeParse(req.body);
  if (!r.success) throw new ErreurValidation(r.error.issues.map((i) => `${i.path.join('.')} : ${i.message}`));
  const requete = r.data as RunRequest;
  const sc = chargerScenario(requete.scenario_id);
  if (!sc) throw new ErreurValidation([`Scénario introuvable : ${requete.scenario_id}`]);
  const inconnus = requete.entrepots.filter((e) => !sc.instance.entrepots.some((x) => x.id === e));
  if (inconnus.length) throw new ErreurValidation([`Entrepôts inconnus : ${inconnus.join(', ')}`]);
  const run = lancerRun(requete);
  res.status(202).json({ runId: run.id });
});

routeurRuns.get('/:id', (req, res) => {
  const run = obtenirRun(req.params.id) ?? lireRun(req.params.id);
  if (!run) {
    res.status(404).json({ erreur: 'Calcul introuvable' });
    return;
  }
  res.json(run);
});

routeurRuns.delete('/:id', (req, res) => {
  res.json({ annule: annulerRun(req.params.id) });
});
