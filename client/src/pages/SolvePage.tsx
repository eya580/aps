import { useEffect } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button, Checkbox, Chip, FormControlLabel, LinearProgress,
  Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import Grid from '@mui/material/Grid2';
import type { Methode, ParametresMethodes } from '@aps/shared';
import { api } from '../api/client';
import { useRun, useScenario } from '../api/hooks';
import { AucunScenario, Erreur, Section } from '../components/common';
import { fmt, LIBELLES_PARAMS, METHODES, methode, STATUTS } from '../constants';
import { useStore } from '../store/store';
import { useState } from 'react';

export function SolvePage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { scenarioId, methodes, setMethodes, parametres, setParametres, limiteTemps, setLimiteTemps, runId, setRun } = useStore();
  const scenario = useScenario();
  const run = useRun();
  const [entrepots, setEntrepots] = useState<string[]>([]);

  useEffect(() => {
    if (scenario.data) setEntrepots(scenario.data.resume.filter((r) => r.nb_pdv > 0).map((r) => r.entrepot));
  }, [scenario.data]);

  // à la fin du calcul : rafraîchir fronts, choix et synthèse
  const statut = run.data?.statut;
  useEffect(() => {
    if (statut && statut !== 'en_cours') {
      for (const k of ['fronts', 'choix', 'synthese']) void qc.invalidateQueries({ queryKey: [k, scenarioId] });
    }
  }, [statut, scenarioId, qc]);

  const lancer = useMutation({
    mutationFn: () => api.lancer({ scenario_id: scenarioId!, entrepots, methodes, parametres, limite_temps_s: limiteTemps }),
    onSuccess: (r) => setRun(r.runId),
  });
  const annuler = useMutation({ mutationFn: () => api.annuler(runId!), onSuccess: () => void run.refetch() });

  if (!scenarioId) return <AucunScenario />;
  const resume = scenario.data?.resume ?? [];
  const nMax = parametres.eps_constraint.n_max;
  const enCours = run.data?.statut === 'en_cours';

  const setParam = <M extends Methode>(m: M, cle: string, v: number) =>
    setParametres({ ...parametres, [m]: { ...parametres[m], [cle]: v } } as ParametresMethodes);

  return (
    <Grid container spacing={2}>
      <Grid size={{ xs: 12, md: 5 }}>
        <Section titre="Entrepôts à résoudre" action={
          <Button size="small" onClick={() => setEntrepots(entrepots.length === resume.length ? [] : resume.map((r) => r.entrepot))}>
            {entrepots.length === resume.length ? 'Aucun' : 'Tous'}
          </Button>}>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))' }}>
            {resume.map((r) => (
              <FormControlLabel key={r.entrepot} disabled={r.nb_pdv === 0}
                control={<Checkbox size="small" checked={entrepots.includes(r.entrepot)}
                  onChange={(e) => setEntrepots(e.target.checked ? [...entrepots, r.entrepot] : entrepots.filter((x) => x !== r.entrepot))} />}
                label={<span>{r.entrepot} {r.nom} <Typography component="span" variant="caption" color={r.nb_pdv > nMax ? 'warning.main' : 'text.secondary'}>({r.nb_pdv} pts)</Typography></span>} />
            ))}
          </Box>
          <Typography variant="caption" color="text.secondary">
            En orange : entrepôts de plus de {nMax} points, trop grands pour la méthode exacte (M3) ; la recherche locale de Pareto (M3 bis) prend le relais.
          </Typography>
        </Section>

        <Section titre="Limite de temps">
          <TextField type="number" size="small" label="Secondes par méthode et par entrepôt" value={limiteTemps}
            onChange={(e) => setLimiteTemps(Math.max(1, Number(e.target.value)))} inputProps={{ min: 1, max: 3600 }} sx={{ width: 280 }} />
        </Section>

        <Button fullWidth size="large" variant="contained" disabled={enCours || lancer.isPending || entrepots.length === 0 || methodes.length === 0} onClick={() => lancer.mutate()}>
          Lancer la résolution ({entrepots.length} entrepôt{entrepots.length > 1 ? 's' : ''} × {methodes.length} méthode{methodes.length > 1 ? 's' : ''})
        </Button>
        <Erreur erreur={lancer.error} />
      </Grid>

      <Grid size={{ xs: 12, md: 7 }}>
        <Section titre="Méthodes de résolution">
          {METHODES.map((m) => (
            <Accordion key={m.id} disableGutters variant="outlined">
              <AccordionSummary expandIcon={<Typography variant="caption">paramètres ▾</Typography>}>
                <FormControlLabel onClick={(e) => e.stopPropagation()}
                  control={<Checkbox checked={methodes.includes(m.id)} sx={{ color: m.couleur, '&.Mui-checked': { color: m.couleur } }}
                    onChange={(e) => setMethodes(e.target.checked ? [...methodes, m.id] : methodes.filter((x) => x !== m.id))} />}
                  label={<span><b>{m.nom}</b> <Typography component="span" variant="caption" color="text.secondary">— {m.nature}</Typography></span>} />
              </AccordionSummary>
              <AccordionDetails>
                <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 1.5 }}>
                  {Object.entries(parametres[m.id]).map(([cle, v]) => (
                    <TextField key={cle} size="small" type="number" label={LIBELLES_PARAMS[cle] ?? cle} value={v}
                      inputProps={{ step: cle.startsWith('p_') || cle.startsWith('pas') || cle.startsWith('part') ? 0.01 : 1 }}
                      onChange={(e) => setParam(m.id, cle, Number(e.target.value))} />
                  ))}
                </Box>
              </AccordionDetails>
            </Accordion>
          ))}
        </Section>

        <Section titre="Suivi du calcul" action={enCours && <Button color="warning" onClick={() => annuler.mutate()}>Arrêter</Button>}>
          {!run.data && <Typography color="text.secondary">Aucun calcul lancé.</Typography>}
          {run.data && (
            <>
              <Stack direction="row" spacing={2} alignItems="center" sx={{ mb: 1 }}>
                <Chip label={run.data.statut.replace('_', ' ')} color={run.data.statut === 'termine' ? 'success' : run.data.statut === 'en_cours' ? 'info' : 'warning'} />
                <Box sx={{ flex: 1 }}><LinearProgress variant="determinate" value={run.data.progression * 100} /></Box>
                <Typography variant="body2">{fmt(run.data.progression * 100, 0)} %</Typography>
              </Stack>
              {run.data.erreurs.map((e) => <Alert key={e} severity="error" sx={{ mb: 1 }}>{e}</Alert>)}
              <Table size="small">
                <TableHead>
                  <TableRow><TableCell>Entrepôt</TableCell><TableCell>Méthode</TableCell><TableCell>Statut</TableCell><TableCell align="right">Solutions</TableCell><TableCell align="right">Temps de réponse (s)</TableCell></TableRow>
                </TableHead>
                <TableBody>
                  {[...run.data.fronts].sort((a, b) => a.entrepot.localeCompare(b.entrepot)).map((f) => (
                    <TableRow key={`${f.entrepot}-${f.methode}`} title={f.message}>
                      <TableCell>{f.entrepot}</TableCell>
                      <TableCell sx={{ color: methode(f.methode).couleur }}>{methode(f.methode).court}</TableCell>
                      <TableCell>{STATUTS[f.statut] ?? f.statut}{f.message ? ' ⓘ' : ''}</TableCell>
                      <TableCell align="right">{f.solutions.length}</TableCell>
                      <TableCell align="right">{fmt(f.temps_s, 2)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {run.data.statut === 'termine' && (
                <Button sx={{ mt: 2 }} variant="contained" color="success" onClick={() => navigate('/front')}>Voir les fronts et choisir les tournées →</Button>
              )}
            </>
          )}
        </Section>
      </Grid>
    </Grid>
  );
}
