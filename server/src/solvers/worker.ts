/**
 * Point d'entrée d'un thread de calcul (worker_threads).
 * Reçoit { methode, input } et renvoie des messages 'progress' puis 'result' (ou 'error').
 */
import { parentPort, workerData } from 'node:worker_threads';
import type { Methode } from '@aps/shared';
import type { SolverInput } from './common.js';
import { SOLVEURS } from './index.js';

const { methode, input } = workerData as { methode: Methode; input: SolverInput };
let dernier = 0;
const progress = (p: number) => {
  const maintenant = Date.now();
  if (maintenant - dernier > 200 || p >= 1) {
    dernier = maintenant;
    parentPort?.postMessage({ type: 'progress', value: p });
  }
};

SOLVEURS[methode](input, progress)
  .then((result) => parentPort?.postMessage({ type: 'result', result }))
  .catch((e: unknown) => parentPort?.postMessage({ type: 'error', message: e instanceof Error ? e.message : String(e) }));
