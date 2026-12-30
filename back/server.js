import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { env } from './src/config/env.js';
import { origenPermitido } from './src/utils/origenesPermitidos.js';
import { crearRouterPrincipal } from './src/routes/index.js';
import { asignarRequestId, noEncontrado, manejarErrores } from './src/middlewares/manejarErrores.js';
import { reconectarLineas, cerrarConexiones } from './src/services/whatsappBaileys.service.js';
import { procesarColaEnvios } from './src/services/notificaciones.service.js';

// Diagnóstico: registra errores que antes tumbaban el proceso sin dejar rastro
process.on('unhandledRejection', (motivo) => {
  console.error('[unhandledRejection]', motivo instanceof Error ? motivo.stack : motivo);
});
process.on('uncaughtException', (err) => {
  console.error('[uncaughtException]', err.stack || err);
});

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(asignarRequestId);
app.use(helmet());
app.use(
  cors({
    // Lista del .env más los dominios que el administrador global guarda en cada empresa (con caché de 1 minuto)
    origin: (origin, callback) =>
      origenPermitido(origin)
        .then((ok) => callback(null, ok))
        .catch(() => callback(null, false)),
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Empresa-Slug'],
  })
);
app.use(express.json({ limit: '1mb' }));

app.use(await crearRouterPrincipal());
app.use(noEncontrado);
app.use(manejarErrores);

app.listen(env.PORT, () => {
  console.log(`Servidor listo en el puerto ${env.PORT}`);

  // WhatsApp: vuelve a levantar las líneas que estaban conectadas
  reconectarLineas().catch((e) => console.error('Reconexión WhatsApp:', e.message));

  // Worker de envío: cada 15 s, sin solaparse si una vuelta tarda más
  let enCurso = false;
  let apagando = false;
  process.on('SIGTERM', () => {
    apagando = true;
    console.log('SIGTERM: soltando líneas de WhatsApp');
    cerrarConexiones();
    setTimeout(() => process.exit(0), 2000).unref();
  });
  setInterval(async () => {
    if (enCurso || apagando) return;
    enCurso = true;
    try {
      await procesarColaEnvios();
    } catch (e) {
      console.error('Cola WhatsApp:', e.message);
    } finally {
      enCurso = false;
    }
  }, 15_000).unref();
});