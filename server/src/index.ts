import { creerApp } from './app.js';
import { DOSSIER_DATA } from './services/storage.js';

const PORT = Number(process.env.PORT ?? 3001);
creerApp().listen(PORT, '0.0.0.0', () => {
  console.log(`API APS module 2 : http://localhost:${PORT}/api  (données : ${DOSSIER_DATA})`);
});
