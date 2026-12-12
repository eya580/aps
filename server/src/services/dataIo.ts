/**
 * Lecture et validation du fichier d'échange (section 5 du cahier des charges) :
 * JSON complet, ou deux CSV (points de vente + entrepôts).
 */
import Papa from 'papaparse';
import { z } from 'zod';
import type { DepotResume, Instance } from '@aps/shared';

export const PARAMS_DEFAUT = {
  facteur_detour: 1.25,
  vitesse_kmh: 60,
  congestion_min: 1,
  congestion_max: 1.5,
  matrice_asymetrique: false,
  temps_service_min: 10,
};

const lat = z.coerce.number().min(-90).max(90);
const lon = z.coerce.number().min(-180).max(180);

export const schemaParametres = z.object({
  facteur_detour: z.coerce.number().min(1).max(3),
  vitesse_kmh: z.coerce.number().positive().max(200),
  congestion_min: z.coerce.number().min(0.5).max(5),
  congestion_max: z.coerce.number().min(0.5).max(5),
  matrice_asymetrique: z.coerce.boolean(),
  temps_service_min: z.coerce.number().min(0).max(240),
}).refine((p) => p.congestion_max >= p.congestion_min, { message: 'congestion_max doit être ≥ congestion_min' });

export const schemaInstance = z.object({
  scenario_id: z.string().min(1).max(80).regex(/^[A-Za-z0-9_.-]+$/, 'scenario_id : lettres, chiffres, _ . - uniquement'),
  source: z.string().optional(),
  graine: z.coerce.number().int().default(2026),
  graine_matrices: z.coerce.number().int().default(2027),
  methode_affectation: z.string().optional(),
  cout_affectation: z.number().optional(),
  parametres_matrices: schemaParametres.default(PARAMS_DEFAUT),
  entrepots: z.array(z.object({
    id: z.string().min(1),
    nom: z.string().default(''),
    lat,
    lon,
    capacite: z.coerce.number().nonnegative(),
  })).min(1),
  points_de_vente: z.array(z.object({
    id: z.string().min(1),
    ville: z.string().optional(),
    lat,
    lon,
    demande: z.coerce.number().nonnegative(),
    entrepot: z.string().min(1),
  })).min(1),
});

export class ErreurValidation extends Error {
  constructor(public details: string[]) {
    super('Données invalides');
  }
}

/** Contrôles métier en plus du schéma : unicité, entrepôt existant, capacité. */
export function verifierInstance(inst: Instance): string[] {
  const err: string[] = [];
  const idsE = new Set<string>();
  for (const e of inst.entrepots) {
    if (idsE.has(e.id)) err.push(`Entrepôt en double : ${e.id}`);
    idsE.add(e.id);
  }
  const idsP = new Set<string>();
  for (const p of inst.points_de_vente) {
    if (idsP.has(p.id)) err.push(`Point de vente en double : ${p.id}`);
    idsP.add(p.id);
    if (!idsE.has(p.entrepot)) err.push(`Le point ${p.id} est affecté à un entrepôt inconnu (${p.entrepot})`);
  }
  for (const r of resumeParEntrepot(inst)) {
    if (r.charge > r.capacite + 1e-9) err.push(`Capacité dépassée pour ${r.entrepot} : ${r.charge} > ${r.capacite}`);
  }
  return err;
}

export function validerInstance(brut: unknown): Instance {
  const r = schemaInstance.safeParse(brut);
  if (!r.success) {
    throw new ErreurValidation(r.error.issues.map((i) => `${i.path.join('.') || 'racine'} : ${i.message}`));
  }
  const inst = r.data as Instance;
  const err = verifierInstance(inst);
  if (err.length) throw new ErreurValidation(err);
  return inst;
}

export function lireJson(texte: string): Instance {
  let brut: unknown;
  try {
    brut = JSON.parse(texte);
  } catch (e) {
    throw new ErreurValidation([`JSON illisible : ${(e as Error).message}`]);
  }
  return validerInstance(brut);
}

function lireCsv(texte: string): Record<string, string>[] {
  const r = Papa.parse<Record<string, string>>(texte.trim(), { header: true, skipEmptyLines: true });
  if (r.errors.length) throw new ErreurValidation(r.errors.slice(0, 5).map((e) => `CSV ligne ${e.row} : ${e.message}`));
  return r.data;
}

/** Deux CSV : points (scenario_id, id, lat, lon, demande, entrepot) et entrepôts (id, nom, lat, lon, capacite). */
export function lireCsvPaire(textePoints: string, texteEntrepots: string, scenarioIdParDefaut: string): Instance {
  const pts = lireCsv(textePoints);
  const eps = lireCsv(texteEntrepots);
  const scenario_id = pts[0]?.scenario_id || eps[0]?.scenario_id || scenarioIdParDefaut;
  return validerInstance({
    scenario_id,
    source: 'import CSV',
    graine: 2026,
    graine_matrices: 2027,
    parametres_matrices: PARAMS_DEFAUT,
    entrepots: eps.map((e) => ({ id: e.id, nom: e.nom ?? e.id, lat: e.lat, lon: e.lon, capacite: e.capacite })),
    points_de_vente: pts.map((p) => ({ id: p.id, ville: p.ville, lat: p.lat, lon: p.lon, demande: p.demande, entrepot: p.entrepot })),
  });
}

export function resumeParEntrepot(inst: Instance): DepotResume[] {
  return inst.entrepots.map((e) => {
    const pts = inst.points_de_vente.filter((p) => p.entrepot === e.id);
    const charge = pts.reduce((s, p) => s + p.demande, 0);
    return {
      entrepot: e.id,
      nom: e.nom,
      nb_pdv: pts.length,
      charge,
      capacite: e.capacite,
      taux_utilisation: e.capacite > 0 ? charge / e.capacite : 0,
    };
  });
}
