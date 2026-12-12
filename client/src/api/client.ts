import type { Choice, Front, Indicateurs, Methode, ParametresMatrices, Run, RunRequest, ScenarioDetail, ScenarioInfo, Solution, Synthese } from '@aps/shared';

export class ErreurApi extends Error {
  constructor(message: string, public details: string[] = []) {
    super(message);
  }
}

async function requete<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init);
  const texte = await r.text();
  const corps = texte ? JSON.parse(texte) : null;
  if (!r.ok) throw new ErreurApi(corps?.erreur ?? `Erreur ${r.status}`, corps?.details ?? []);
  return corps as T;
}

const json = (methode: string, body: unknown): RequestInit => ({
  method: methode,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export type FrontsScenario = Record<string, Partial<Record<Methode, Front>>>;
export interface SyntheseComparee extends Synthese {
  cout_affectation: number | null;
}
export interface ReponseModif extends ScenarioDetail {
  recalculer: string[];
}

export const api = {
  scenarios: () => requete<ScenarioInfo[]>('/api/scenarios'),
  scenario: (id: string) => requete<ScenarioDetail>(`/api/scenarios/${encodeURIComponent(id)}`),
  importer: (form: FormData, remplacer: boolean) =>
    requete<ScenarioDetail>(`/api/scenarios${remplacer ? '?remplacer=1' : ''}`, { method: 'POST', body: form }),
  supprimer: (id: string) => requete<{ supprime: boolean }>(`/api/scenarios/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  parametres: (id: string, p: ParametresMatrices & { graine_matrices: number }) =>
    requete<ReponseModif>(`/api/scenarios/${encodeURIComponent(id)}/params`, json('PATCH', p)),
  affecter: (id: string, pdv: string, entrepot: string) =>
    requete<ReponseModif>(`/api/scenarios/${encodeURIComponent(id)}/assignment`, json('PATCH', { pdv, entrepot })),
  dupliquer: (id: string, nouveau_id: string) =>
    requete<ScenarioDetail>(`/api/scenarios/${encodeURIComponent(id)}/duplicate`, json('POST', { nouveau_id })),
  fronts: (id: string) => requete<{ fronts: FrontsScenario; indicateurs: Indicateurs[] }>(`/api/scenarios/${encodeURIComponent(id)}/fronts`),
  choix: (id: string) => requete<Record<string, Choice>>(`/api/scenarios/${encodeURIComponent(id)}/choices`),
  synthese: (id: string) => requete<Synthese>(`/api/scenarios/${encodeURIComponent(id)}/summary`),
  comparer: () => requete<SyntheseComparee[]>('/api/scenarios/compare'),
  lancer: (r: RunRequest) => requete<{ runId: string }>('/api/runs', json('POST', r)),
  run: (id: string) => requete<Run>(`/api/runs/${id}`),
  annuler: (id: string) => requete<{ annule: boolean }>(`/api/runs/${id}`, { method: 'DELETE' }),
  valider: (scenario_id: string, entrepot: string, solution: Solution) =>
    requete<Choice>('/api/choices', json('POST', { scenario_id, entrepot, solution })),
  urlExport: (id: string, format: 'csv' | 'xlsx') => `/api/scenarios/${encodeURIComponent(id)}/export?format=${format}`,
};
