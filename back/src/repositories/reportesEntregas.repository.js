import { exigirEmpresa } from '../utils/tenant.js';
import { TIPOS_ENTREGA } from '../utils/tiposEntrega.js';

// Tipo de entrega calculado en SQL (mismos nombres que TIPOS_ENTREGA)
const TIPO_SQL = `CASE
    WHEN en.metodo = 'autorizacion' THEN 'encargado'
    WHEN en.metodo = 'sin_pin' THEN 'sin_pin'
    WHEN en.pin_usado = 'cliente' THEN 'pin_cliente'
    WHEN en.pin_usado = 'nota' THEN 'pin_ticket'
    ELSE 'pin_sin_detalle'
  END`;

const ZONA_SQL = `COALESCE(s.zona_horaria, e.zona_horaria)`;

// $1 empresa, $2 sucursales permitidas, $3 desde, $4 hasta (días en la zona de la sucursal).
// El primer filtro de fechas es amplio para aprovechar el índice; el segundo es el exacto.
const BASE = `
  FROM venta_entregas en
  JOIN ventas v ON v.id = en.venta_id AND v.empresa_id = en.empresa_id
  JOIN sucursales s ON s.id = en.sucursal_id AND s.empresa_id = en.empresa_id
  JOIN empresas e ON e.id = en.empresa_id
  JOIN usuarios u ON u.id = en.usuario_id AND u.empresa_id = en.empresa_id
  LEFT JOIN usuarios a ON a.id = en.autorizado_por AND a.empresa_id = en.empresa_id
  LEFT JOIN clientes c ON c.id = v.cliente_id AND c.empresa_id = v.empresa_id
  WHERE en.empresa_id = $1 AND en.sucursal_id = ANY($2::bigint[])
    AND en.creado_en >= ($3::date - 1)::timestamptz AND en.creado_en < ($4::date + 2)::timestamptz
    AND (en.creado_en AT TIME ZONE ${ZONA_SQL})::date BETWEEN $3::date AND $4::date`;

// empleadoId = quién entregó; autorizadoPor = el encargado que autorizó
function armarFiltro(params, { empleadoId, tipo, autorizadoPor } = {}) {
  let sql = '';
  if (empleadoId) {
    params.push(empleadoId);
    sql += ` AND en.usuario_id = $${params.length}`;
  }
  if (tipo && tipo !== 'todas') {
    if (!TIPOS_ENTREGA.includes(tipo)) throw new Error('Tipo de entrega desconocido');
    params.push(tipo);
    sql += ` AND ${TIPO_SQL} = $${params.length}`;
  }
  if (autorizadoPor) {
    params.push(autorizadoPor);
    sql += ` AND en.autorizado_por = $${params.length}`;
  }
  return sql;
}

// Tarjetas del resumen: cuántas por tipo y cuántas autorizó cada encargado
export async function resumen(db, empresaId, sucursales, q) {
  exigirEmpresa(empresaId);
  const params = [empresaId, sucursales, q.desde, q.hasta];
  const filtro = armarFiltro(params, { empleadoId: q.empleadoId });
  const porTipo = await db.query(
    `SELECT ${TIPO_SQL} AS tipo, count(*) AS entregas, count(DISTINCT en.venta_id) AS notas,
            COALESCE(sum(en.articulos), 0) AS articulos
     ${BASE}${filtro}
     GROUP BY 1`,
    params
  );
  const porEncargado = await db.query(
    `SELECT a.id, a.nombre, count(*) AS entregas, COALESCE(sum(en.articulos), 0) AS articulos
     ${BASE}${filtro} AND en.metodo = 'autorizacion' AND a.id IS NOT NULL
     GROUP BY a.id, a.nombre
     ORDER BY entregas DESC, a.nombre LIMIT 50`,
    params
  );
  return { porTipo: porTipo.rows, porEncargado: porEncargado.rows };
}

// Lista desplegable, con páginas. Nunca lleva PIN.
export async function listar(db, empresaId, sucursales, q) {
  exigirEmpresa(empresaId);
  const params = [empresaId, sucursales, q.desde, q.hasta];
  const filtro = armarFiltro(params, q);
  const total = await db.query(`SELECT count(*) AS n ${BASE}${filtro}`, params);
  params.push(q.limite, (q.pagina - 1) * q.limite);
  const filas = await db.query(
    `SELECT en.id, en.venta_id, v.folio, en.creado_en, ${ZONA_SQL} AS zona, s.nombre AS sucursal,
            c.nombre AS cliente_nombre, en.articulos, ${TIPO_SQL} AS tipo,
            u.nombre AS entrego, a.nombre AS autorizo, en.recoge_nombre, en.motivo
     ${BASE}${filtro}
     ORDER BY en.creado_en DESC, en.id
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  return { filas: filas.rows, total: Number(total.rows[0].n) };
}