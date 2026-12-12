import { useQuery } from '@tanstack/react-query';
import { useStore } from '../store/store';
import { api } from './client';

export const useScenarios = () => useQuery({ queryKey: ['scenarios'], queryFn: api.scenarios });

export const useScenario = () => {
  const id = useStore((s) => s.scenarioId);
  return useQuery({ queryKey: ['scenario', id], queryFn: () => api.scenario(id!), enabled: !!id });
};

export const useFronts = () => {
  const id = useStore((s) => s.scenarioId);
  return useQuery({ queryKey: ['fronts', id], queryFn: () => api.fronts(id!), enabled: !!id });
};

export const useChoix = () => {
  const id = useStore((s) => s.scenarioId);
  return useQuery({ queryKey: ['choix', id], queryFn: () => api.choix(id!), enabled: !!id });
};

export const useSynthese = () => {
  const id = useStore((s) => s.scenarioId);
  return useQuery({ queryKey: ['synthese', id], queryFn: () => api.synthese(id!), enabled: !!id });
};

/** Suivi d'un calcul : interrogé toutes les 500 ms tant qu'il est en cours. */
export const useRun = () => {
  const id = useStore((s) => s.runId);
  return useQuery({
    queryKey: ['run', id],
    queryFn: () => api.run(id!),
    enabled: !!id,
    refetchInterval: (q) => (q.state.data?.statut === 'en_cours' || !q.state.data ? 500 : false),
  });
};
