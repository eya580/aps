/**
 * Stockage en fichiers JSON.
 *   data/                      fichiers d'affectation fournis (lecture seule)
 *   server/storage/scenarios/  scénarios importés ou modifiés (prioritaires sur data/)
 *   server/storage/fronts/     derniers fronts calculés, par scénario
 *   server/storage/choices/    choix du décideur, par scénario
 *   server/storage/runs/       historique des calculs
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Choice, Front, Instance, Methode, Run, ScenarioInfo } from '@aps/shared';
import { lireJson } from './dataIo.js';

const ICI = dirname(fileURLToPath(import.meta.url));
export const RACINE_SERVEUR = resolve(ICI, '..', '..');
export const DOSSIER_DATA = process.env.APS_DATA_DIR ?? resolve(RACINE_SERVEUR, '..', 'data');
export const DOSSIER_STOCKAGE = process.env.APS_STORAGE_DIR ?? join(RACINE_SERVEUR, 'storage');
export const DOSSIER_RESULTATS = resolve(RACINE_SERVEUR, '..', 'results');

const sous = (nom: string) => {
  const d = join(DOSSIER_STOCKAGE, nom);
  mkdirSync(d, { recursive: true });
  return d;
};

const nomSur = (id: string) => id.replace(/[^A-Za-z0-9_.-]/g, '_');

function lireFichier<T>(chemin: string, defaut: T): T {
  if (!existsSync(chemin)) return defaut;
  return JSON.parse(readFileSync(chemin, 'utf8')) as T;
}

function ecrireFichier(chemin: string, valeur: unknown) {
  mkdirSync(dirname(chemin), { recursive: true });
  writeFileSync(chemin, JSON.stringify(valeur, null, 2), 'utf8');
}

// ---------- Scénarios ----------

interface ScenarioCharge {
  instance: Instance;
  source: 'fourni' | 'importe' | 'modifie';
}

function scenariosFournis(): Map<string, Instance> {
  const m = new Map<string, Instance>();
  if (!existsSync(DOSSIER_DATA)) return m;
  for (const f of readdirSync(DOSSIER_DATA).filter((x) => x.endsWith('.json')).sort()) {
    try {
      const inst = lireJson(readFileSync(join(DOSSIER_DATA, f), 'utf8'));
      m.set(inst.scenario_id, inst);
    } catch (e) {
      console.warn(`[data] ${f} ignoré : ${(e as Error).message}`);
    }
  }
  return m;
}

export function listerScenarios(): ScenarioInfo[] {
  const res = new Map<string, ScenarioInfo>();
  for (const [id, inst] of scenariosFournis()) {
    res.set(id, { scenario_id: id, source: 'fourni', nb_entrepots: inst.entrepots.length, nb_pdv: inst.points_de_vente.length });
  }
  for (const f of readdirSync(sous('scenarios')).filter((x) => x.endsWith('.json'))) {
    const s = lireFichier<{ instance: Instance; source: string } | null>(join(sous('scenarios'), f), null);
    if (!s) continue;
    const i = s.instance;
    res.set(i.scenario_id, { scenario_id: i.scenario_id, source: s.source, nb_entrepots: i.entrepots.length, nb_pdv: i.points_de_vente.length });
  }
  return [...res.values()].sort((a, b) => a.scenario_id.localeCompare(b.scenario_id));
}

export function chargerScenario(id: string): ScenarioCharge | null {
  const local = lireFichier<ScenarioCharge | null>(join(sous('scenarios'), `${nomSur(id)}.json`), null);
  if (local) return local;
  const inst = scenariosFournis().get(id);
  return inst ? { instance: inst, source: 'fourni' } : null;
}

export function enregistrerScenario(instance: Instance, source: ScenarioCharge['source']) {
  ecrireFichier(join(sous('scenarios'), `${nomSur(instance.scenario_id)}.json`), { instance, source });
}

export function supprimerScenarioLocal(id: string): boolean {
  const p = join(sous('scenarios'), `${nomSur(id)}.json`);
  if (!existsSync(p)) return false;
  rmSync(p);
  for (const d of ['fronts', 'choices']) {
    const q = join(sous(d), `${nomSur(id)}.json`);
    if (existsSync(q)) rmSync(q);
  }
  return true;
}

// ---------- Fronts ----------

export type FrontsScenario = Record<string, Partial<Record<Methode, Front>>>;

export function lireFronts(scenarioId: string): FrontsScenario {
  return lireFichier<FrontsScenario>(join(sous('fronts'), `${nomSur(scenarioId)}.json`), {});
}

export function enregistrerFront(f: Front) {
  const tous = lireFronts(f.scenario_id);
  tous[f.entrepot] = { ...(tous[f.entrepot] ?? {}), [f.methode]: f };
  ecrireFichier(join(sous('fronts'), `${nomSur(f.scenario_id)}.json`), tous);
}

export function invaliderEntrepots(scenarioId: string, entrepots: string[]) {
  const fr = lireFronts(scenarioId);
  const ch = lireChoix(scenarioId);
  for (const e of entrepots) {
    delete fr[e];
    delete ch[e];
  }
  ecrireFichier(join(sous('fronts'), `${nomSur(scenarioId)}.json`), fr);
  ecrireFichier(join(sous('choices'), `${nomSur(scenarioId)}.json`), ch);
}

// ---------- Choix ----------

export function lireChoix(scenarioId: string): Record<string, Choice> {
  return lireFichier<Record<string, Choice>>(join(sous('choices'), `${nomSur(scenarioId)}.json`), {});
}

export function enregistrerChoix(c: Choice) {
  const tous = lireChoix(c.scenario_id);
  tous[c.entrepot] = c;
  ecrireFichier(join(sous('choices'), `${nomSur(c.scenario_id)}.json`), tous);
}

export function scenariosAvecChoix(): string[] {
  return readdirSync(sous('choices'))
    .filter((f) => f.endsWith('.json'))
    .map((f) => f.slice(0, -5))
    .filter((id) => Object.keys(lireChoix(id)).length > 0);
}

// ---------- Runs ----------

export function enregistrerRun(r: Run) {
  ecrireFichier(join(sous('runs'), `${r.id}.json`), r);
}

export function lireRun(id: string): Run | null {
  return lireFichier<Run | null>(join(sous('runs'), `${nomSur(id)}.json`), null);
}
