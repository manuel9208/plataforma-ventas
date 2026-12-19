import { Router } from 'express';
import { validar } from '../middlewares/validar.js';
import { requerirRol } from '../middlewares/requerirRol.js';
import { requerirPermiso } from '../middlewares/requerirPermiso.js';
import { requerirModulo } from '../middlewares/requerirModulo.js';
import {
  insumosQuery, insumoParams, insumoBody, insumoPatch, existenciasQuery, limitesParams, limitesBody,
  movimientosQuery, movimientoBody, conteoBody, traspasoBody,
} from '../validators/inventario.validator.js';
import * as ctrl from '../controllers/inventario.controller.js';

const router = Router();

// Candado comercial primero: sin el módulo en el plan, nada de esta ruta funciona
router.use(
  requerirModulo('inventario'),
  requerirRol(['administrador', 'gerente']),
  requerirPermiso('pantalla.admin'),
  requerirPermiso('inventario.ver')
);

router.get('/opciones', ctrl.opciones);

// Catálogo de insumos de la empresa
router.get('/insumos', validar({ query: insumosQuery }), ctrl.insumos);
router.post('/insumos', requerirPermiso('inventario.mover'), validar({ body: insumoBody }), ctrl.crearInsumo);
router.patch('/insumos/:id', requerirPermiso('inventario.mover'), validar({ params: insumoParams, body: insumoPatch }), ctrl.actualizarInsumo);

// Existencias, mínimo y máximo por sucursal
router.get('/existencias', validar({ query: existenciasQuery }), ctrl.existencias);
router.patch('/existencias/:insumoId', requerirPermiso('inventario.mover'), validar({ params: limitesParams, body: limitesBody }), ctrl.guardarLimites);

// Kardex y movimientos
router.get('/movimientos', validar({ query: movimientosQuery }), ctrl.movimientos);
router.post('/movimientos', requerirPermiso('inventario.mover'), validar({ body: movimientoBody }), ctrl.registrar);
router.post('/conteos', requerirPermiso('inventario.mover'), validar({ body: conteoBody }), ctrl.contar);
router.post('/traspasos', requerirPermiso('inventario.traspasar'), validar({ body: traspasoBody }), ctrl.traspasar);

export default { ruta: '/inventario', router, publico: false };