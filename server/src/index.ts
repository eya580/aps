import { creerApp } from './app.js';
import { DOSSIER_DATA } from './services/storage.js';

const PORT = Number(process.env.PORT ?? 3001);
creerApp().listen(PORT, '127.0.0.1', () => {
  console.log(`API APS module 2 : http://localhost:${PORT}/api  (données : ${DOSSIER_DATA})`);
});
