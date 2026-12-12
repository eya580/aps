import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import type { Choice, ScenarioDetail } from '@aps/shared';
import { indicateursEntrepot } from '../evaluation/compare.js';
import { ErreurValidation, lireCsvPaire, lireJson, resumeParEntrepot, schemaParametres, validerInstance } from '../services/dataIo.js';
import { planCsv, planXlsx, synthese } from '../services/plan.js';
import {
  chargerScenario, enregistrerScenario, invaliderEntrepots, lireChoix, lireFronts, listerScenarios,
  scenariosAvecChoix, supprimerScenarioLocal,
} from '../services/storage.js';

export const routeurScenarios = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

function detail(id: string): ScenarioDetail | null {
  const s = chargerScenario(id);
  return s ? { instance: s.instance, resume: resumeParEntrepot(s.instance), source: s.source } : null;
}

routeurScenarios.get('/', (_req, res) => {
  res.json(listerScenarios());
});

routeurScenarios.post('/', upload.fields([{ name: 'fichier', maxCount: 1 }, { name: 'points', maxCount: 1 }, { name: 'entrepots', maxCount: 1 }]), (req, res) => {
  const fichiers = req.files as Record<string, Express.Multer.File[]> | undefined;
  let instance;
  if (fichiers?.fichier?.[0]) {
    const f = fichiers.fichier[0];
    if (f.originalname.toLowerCase().endsWith('.csv')) throw new ErreurValidation(['Un CSV seul ne suffit pas : fournir le CSV des points ET celui des entrepôts']);
    instance = lireJson(f.buffer.toString('utf8'));
  } else if (fichiers?.points?.[0] && fichiers?.entrepots?.[0]) {
    const nom = fichiers.points[0].originalname.replace(/\.[^.]+$/, '').replace(/[^A-Za-z0-9_.-]/g, '_');
    instance = lireCsvPaire(fichiers.points[0].buffer.toString('utf8'), fichiers.entrepots[0].buffer.toString('utf8'), nom);
  } else {
    throw new ErreurValidation(['Aucun fichier reçu (champ « fichier » pour un JSON, ou « points » + « entrepots » pour deux CSV)']);
  }
  const existant = chargerScenario(instance.scenario_id);
  if (existant && req.query.remplacer !== '1') {
    res.status(409).json({ erreur: `Le scénario ${instance.scenario_id} existe déjà`, details: ['Ajouter ?remplacer=1 pour le remplacer'] });
    return;
  }
  enregistrerScenario(instance, 'importe');
  if (existant) invaliderEntrepots(instance.scenario_id, instance.entrepots.map((e) => e.id));
  res.status(201).json(detail(instance.scenario_id));
});

routeurScenarios.get('/compare', (_req, res) => {
  const ids = scenariosAvecChoix();
  res.json(ids.map((id) => chargerScenario(id)).filter((s) => s !== null).map((s) => ({
    ...synthese(s!.instance),
    cout_affectation: s!.instance.cout_affectation ?? null,
  })));
});

routeurScenarios.get('/:id', (req, res) => {
  const d = detail(req.params.id);
  if (!d) {
    res.status(404).json({ erreur: 'Scénario introuvable' });
    return;
  }
  res.json(d);
});

routeurScenarios.delete('/:id', (req, res) => {
  res.json({ supprime: supprimerScenarioLocal(req.params.id) });
});

routeurScenarios.patch('/:id/params', (req, res) => {
  const s = chargerScenario(req.params.id);
  if (!s) {
    res.status(404).json({ erreur: 'Scénario introuvable' });
    return;
  }
  const r = schemaParametres.safeParse(req.body);
  if (!r.success) throw new ErreurValidation(r.error.issues.map((i) => `${i.path.join('.')} : ${i.message}`));
  const graine = z.coerce.number().int().optional().parse(req.body.graine_matrices);
  const instance = { ...s.instance, parametres_matrices: r.data, graine_matrices: graine ?? s.instance.graine_matrices };
  enregistrerScenario(instance, s.source === 'importe' ? 'importe' : 'modifie');
  // toutes les matrices changent : tous les fronts et choix sont à refaire
  invaliderEntrepots(instance.scenario_id, instance.entrepots.map((e) => e.id));
  res.json({ ...detail(instance.scenario_id), recalculer: instance.entrepots.map((e) => e.id) });
});

routeurScenarios.patch('/:id/assignment', (req, res) => {
  const s = chargerScenario(req.params.id);
  if (!s) {
    res.status(404).json({ erreur: 'Scénario introuvable' });
    return;
  }
  const { pdv, entrepot } = z.object({ pdv: z.string(), entrepot: z.string() }).parse(req.body);
  const p = s.instance.points_de_vente.find((x) => x.id === pdv);
  if (!p) throw new ErreurValidation([`Point de vente inconnu : ${pdv}`]);
  if (!s.instance.entrepots.some((e) => e.id === entrepot)) throw new ErreurValidation([`Entrepôt inconnu : ${entrepot}`]);
  const ancien = p.entrepot;
  if (ancien === entrepot) {
    res.json({ ...detail(req.params.id), recalculer: [] });
    return;
  }
  const instance = {
    ...s.instance,
    points_de_vente: s.instance.points_de_vente.map((x) => (x.id === pdv ? { ...x, entrepot } : x)),
  };
  validerInstance(instance); // refuse si la capacité est dépassée
  enregistrerScenario(instance, s.source === 'importe' ? 'importe' : 'modifie');
  // seuls les deux entrepôts concernés sont à recalculer (section 5)
  invaliderEntrepots(instance.scenario_id, [ancien, entrepot]);
  res.json({ ...detail(instance.scenario_id), recalculer: [ancien, entrepot] });
});

routeurScenarios.post('/:id/duplicate', (req, res) => {
  const s = chargerScenario(req.params.id);
  if (!s) {
    res.status(404).json({ erreur: 'Scénario introuvable' });
    return;
  }
  const { nouveau_id } = z.object({ nouveau_id: z.string().regex(/^[A-Za-z0-9_.-]{1,80}$/, 'Identifiant : lettres, chiffres, _ . -') }).parse(req.body);
  if (chargerScenario(nouveau_id)) {
    res.status(409).json({ erreur: `Le scénario ${nouveau_id} existe déjà` });
    return;
  }
  enregistrerScenario({ ...s.instance, scenario_id: nouveau_id }, 'modifie');
  res.status(201).json(detail(nouveau_id));
});

routeurScenarios.get('/:id/fronts', (req, res) => {
  const fronts = lireFronts(req.params.id);
  const indicateurs = Object.values(fronts).flatMap((parMethode) => indicateursEntrepot(Object.values(parMethode).filter((f) => f !== undefined)));
  res.json({ fronts, indicateurs });
});

routeurScenarios.get('/:id/choices', (req, res) => {
  res.json(lireChoix(req.params.id) as Record<string, Choice>);
});

routeurScenarios.get('/:id/summary', (req, res) => {
  const s = chargerScenario(req.params.id);
  if (!s) {
    res.status(404).json({ erreur: 'Scénario introuvable' });
    return;
  }
  res.json(synthese(s.instance));
});

routeurScenarios.get('/:id/export', async (req, res, next) => {
  try {
    const s = chargerScenario(req.params.id);
    if (!s) {
      res.status(404).json({ erreur: 'Scénario introuvable' });
      return;
    }
    const nom = `plan_${s.instance.scenario_id}`;
    if (req.query.format === 'xlsx') {
      const buf = await planXlsx(s.instance);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${nom}.xlsx"`);
      res.send(buf);
    } else {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${nom}.csv"`);
      res.send(planCsv(s.instance));
    }
  } catch (e) {
    next(e);
  }
});
