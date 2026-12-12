import { create } from 'zustand';
import type { Methode, ParametresMethodes, Solution } from '@aps/shared';
import { PARAMS_DEFAUT } from '../constants';

interface Etat {
  scenarioId: string | null;
  runId: string | null;
  entrepot: string | null;             // entrepôt affiché sur l'écran « Front et choix »
  selection: Solution | null;          // point cliqué sur le front (partagé graphique + carte)
  methodes: Methode[];
  parametres: ParametresMethodes;
  limiteTemps: number;
  setScenario: (id: string | null) => void;
  setRun: (id: string | null) => void;
  setEntrepot: (id: string | null) => void;
  setSelection: (s: Solution | null) => void;
  setMethodes: (m: Methode[]) => void;
  setParametres: (p: ParametresMethodes) => void;
  setLimiteTemps: (s: number) => void;
}

export const useStore = create<Etat>((set) => ({
  scenarioId: null,
  runId: null,
  entrepot: null,
  selection: null,
  methodes: ['weighted_sum', 'nsga2', 'eps_constraint', 'pls'],
  parametres: PARAMS_DEFAUT,
  limiteTemps: 20,
  setScenario: (scenarioId) => set({ scenarioId, entrepot: null, selection: null, runId: null }),
  setRun: (runId) => set({ runId }),
  setEntrepot: (entrepot) => set({ entrepot, selection: null }),
  setSelection: (selection) => set({ selection }),
  setMethodes: (methodes) => set({ methodes }),
  setParametres: (parametres) => set({ parametres }),
  setLimiteTemps: (limiteTemps) => set({ limiteTemps }),
}));
