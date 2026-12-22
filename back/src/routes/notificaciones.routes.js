import { Router } from 'express';
import { validar } from '../middlewares/validar.js';
import { requerirRol } from '../middlewares/requerirRol.js';
import { requerirPermiso } from '../middlewares/requerirPermiso.js';
import { crearLineaBody, revincularLineaBody, lineaIdParam, eventosQuery, configurarEventoBody } from '../validators/notificaciones.validator.js';
import * as ctrl from '../controllers/notificaciones.controller.js';

const router = Router();

// Caja: cualquier empleado con acceso a Caja (la sucursal sale de su turno abierto)
router.get('/caja/lineas', requerirPermiso('pantalla.caja'), ctrl.listarLineasCaja);
router.post('/caja/lineas', requerirPermiso('pantalla.caja'), validar({ body: crearLineaBody }), ctrl.crearLineaCaja);
router.post(
  '/caja/lineas/:id/revincular',
  requerirPermiso('pantalla.caja'),
  validar({ params: lineaIdParam, body: revincularLineaBody }),
  ctrl.revincularLineaCaja
);

// Administración
router.use(requerirRol(['administrador', 'gerente']), requerirPermiso('pantalla.admin'));

router.get('/sucursales', ctrl.listarSucursales);
router.get('/lineas', ctrl.listarLineas);
router.post('/lineas', validar({ body: crearLineaBody }), ctrl.crearLinea);
router.post('/lineas/:id/desconectar', validar({ params: lineaIdParam }), ctrl.desconectarLinea);
router.post('/lineas/:id/revincular', validar({ params: lineaIdParam, body: revincularLineaBody }), ctrl.revincularLinea);
router.delete('/lineas/:id', validar({ params: lineaIdParam }), ctrl.eliminarLinea);

router.get('/eventos', validar({ query: eventosQuery }), ctrl.listarEventos);
router.put('/eventos', validar({ body: configurarEventoBody }), ctrl.guardarEvento);

export default { ruta: '/notificaciones', router, publico: false };