import { Router } from 'express';
import { validar } from '../middlewares/validar.js';
import { requerirRol } from '../middlewares/requerirRol.js';
import { requerirPermiso } from '../middlewares/requerirPermiso.js';
import { ventasQuery, estadisticasQuery, consumoQuery, analisisQuery, movimientoQuery, detalleParams, exportarParams, exportarQuery, cobrosAnterioresQuery, entregasResumenQuery, entregasListaQuery } from '../validators/reportes.validator.js';
import * as ctrl from '../controllers/reportes.controller.js';
import * as ctrlEntregas from '../controllers/reportesEntregas.controller.js';

const router = Router();

router.use(requerirRol(['administrador', 'gerente']), requerirPermiso('pantalla.admin'), requerirPermiso('reportes.ver'));

router.get('/opciones', ctrl.opciones);
router.get('/ventas', validar({ query: ventasQuery }), ctrl.verVentas);
router.get('/ventas/estadisticas', validar({ query: estadisticasQuery }), ctrl.verEstadisticas);
router.get('/ventas/consumo', validar({ query: consumoQuery }), ctrl.verConsumo);
router.get('/ventas/analisis', validar({ query: analisisQuery }), ctrl.verAnalisis);
router.get('/ventas/movimiento', validar({ query: movimientoQuery }), ctrl.verMovimiento);
router.get('/ventas/exportar/:formato', validar({ params: exportarParams, query: exportarQuery }), ctrl.exportarVentasArchivo);
router.get('/ventas/cobros-anteriores', validar({ query: cobrosAnterioresQuery }), ctrl.verCobrosAnteriores);
router.get('/ventas/:id', validar({ params: detalleParams }), ctrl.verDetalle);

// Entregas de notas: solo el administrador (además de los candados de arriba)
const soloAdmin = requerirRol(['administrador']);
router.get('/entregas', soloAdmin, validar({ query: entregasResumenQuery }), ctrlEntregas.verResumen);
router.get('/entregas/lista', soloAdmin, validar({ query: entregasListaQuery }), ctrlEntregas.verLista);

// Cada reporte nuevo = una ruta aquí, su service y su repository
export default { ruta: '/reportes', router, publico: false };