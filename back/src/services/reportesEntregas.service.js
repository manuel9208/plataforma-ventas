import { pool } from '../config/db.js';
import { ErrorHttp } from '../utils/errores.js';
import { resolverSucursales } from './reportesVentas.service.js';
import * as repo from '../repositories/reportesEntregas.repository.js';
import { resumenEntregas, filaEntrega } from '../serializers/reportesEntregas.serializer.js';

// Mismas reglas de sucursales que el reporte de ventas
function alcance(actor, q) {
  const sucursales = resolverSucursales(actor, q.sucursales);
  if (!sucursales.length) throw new ErrorHttp(403, 'No tienes sucursales asignadas');
  return sucursales;
}

// Tarjetas: cuántas entregas por tipo y cuántas autorizó cada encargado
export async function resumen(actor, q) {
  const datos = await repo.resumen(pool, actor.empresaId, alcance(actor, q), q);
  return resumenEntregas(datos);
}

// Lista desplegable con páginas (nunca lleva PIN)
export async function lista(actor, q) {
  const { filas, total } = await repo.listar(pool, actor.empresaId, alcance(actor, q), q);
  return { datos: filas.map(filaEntrega), total, pagina: q.pagina, limite: q.limite };
}