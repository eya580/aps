import { Router } from 'express';
import { z } from 'zod';
import type { Choice } from '@aps/shared';
import { evaluer } from '../solvers/common.js';
import { ErreurValidation } from '../services/dataIo.js';
import { construireMatrices } from '../services/matrices.js';
import { chargerScenario, enregistrerChoix } from '../services/storage.js';

export const routeurChoix = Router();

const schemaChoix = z.object({
  scenario_id: z.string(),
  entrepot: z.string(),
  solution: z.object({
    tour: z.array(z.string()),
    methode: z.enum(['weighted_sum', 'nsga2', 'eps_constraint', 'pls']),
    lambda: z.number().optional(),
    epsilon: z.number().optional(),
  }).passthrough(),
});

routeurChoix.post('/', (req, res) => {
  const r = schemaChoix.safeParse(req.body);
  if (!r.success) throw new ErreurValidation(r.error.issues.map((i) => `${i.path.join('.')} : ${i.message}`));
  const { scenario_id, entrepot, solution } = r.data;
  const sc = chargerScenario(scenario_id);
  if (!sc) throw new ErreurValidation([`Scénario introuvable : ${scenario_id}`]);
  const m = construireMatrices(sc.instance, entrepot);
  // la tournée doit visiter exactement une fois chaque point affecté à l'entrepôt
  const attendus = [...m.ids].sort().join('|');
  if ([...solution.tour].sort().join('|') !== attendus) {
    throw new ErreurValidation(['La tournée ne correspond pas aux points affectés à cet entrepôt (affectation modifiée depuis le calcul ?)']);
  }
  // objectifs recalculés côté serveur
  const idx = new Map(m.ids.map((id, k) => [id, k + 1]));
  const ev = evaluer(solution.tour.map((id) => idx.get(id)!), m);
  const choix: Choice = {
    scenario_id,
    entrepot,
    solution: { tour: solution.tour, methode: solution.methode, lambda: solution.lambda, epsilon: solution.epsilon, f1_km: ev.f1, f2_min: ev.f2 },
    date: new Date().toISOString(),
  };
  enregistrerChoix(choix);
  res.status(201).json(choix);
});
