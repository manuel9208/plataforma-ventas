import { Router } from 'express';
import { validar } from '../middlewares/validar.js';
import { requerirRol } from '../middlewares/requerirRol.js';
import { requerirPermiso } from '../middlewares/requerirPermiso.js';
import { requerirModulo } from '../middlewares/requerirModulo.js';
import { verQuery, guardarBody, replicarBody } from '../validators/recetas.validator.js';
import * as ctrl from '../controllers/recetas.controller.js';

const router = Router();

// Candado comercial primero: sin el módulo en el plan, nada de esta ruta funciona
router.use(
  requerirModulo('inventario'),
  requerirRol(['administrador', 'gerente']),
  requerirPermiso('pantalla.admin'),
  requerirPermiso('inventario.recetas')
);

router.get('/opciones', ctrl.opciones);
router.get('/', validar({ query: verQuery }), ctrl.ver);
router.put('/', validar({ body: guardarBody }), ctrl.guardar);
router.post('/replicar', validar({ body: replicarBody }), ctrl.replicar);

export default { ruta: '/recetas', router, publico: false };