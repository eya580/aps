import type { Methode } from '@aps/shared';
import type { Progress, RawFront, SolverInput } from './common.js';
import { epsConstraint } from './epsConstraint.js';
import { nsga2 } from './nsga2.js';
import { pls } from './pls.js';
import { weightedSum } from './weightedSum.js';

export const SOLVEURS: Record<Methode, (inp: SolverInput, progress?: Progress) => Promise<RawFront>> = {
  weighted_sum: weightedSum,
  nsga2,
  eps_constraint: epsConstraint,
  pls,
};
