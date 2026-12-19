import { exigirEmpresa } from '../utils/tenant.js';

const escaparLike = (t) => `%${t.replace(/[\\%_]/g, '\\$&')}%`;
const EXISTENCIA = 'COALESCE(ie.existencia, 0)';
const MINIMO = 'COALESCE(ie.stock_minimo, 0)';
const POR_SURTIR = `(${EXISTENCIA} <= 0 OR (${MINIMO} > 0 AND ${EXISTENCIA} <= ${MINIMO}))`;
const ZONA = 'COALESCE(s.zona_horaria, e.zona_horaria)';

const COLUMNAS_INSUMO = `i.id, i.codigo, i.nombre, i.descripcion, i.unidad, i.activo, i.costo_promedio,
  i.presentacion_nombre, i.presentacion_unidad, i.presentacion_cantidad, i.presentacion_precio`;

const FILTRO_ESTADO_INSUMO = { activos: ' AND i.activo', inactivos: ' AND NOT i.activo', todos: '' };
const FILTRO_ESTADO = { todos: '', surtir: ` AND ${POR_SURTIR}`, agotado: ` AND ${EXISTENCIA} <= 0` };
const COLUMNAS_EDITABLES = [
  'nombre', 'codigo', 'descripcion', 'presentacion_nombre', 'presentacion_unidad', 'presentacion_cantidad',
  'presentacion_precio', 'costo_ultimo', 'costo_promedio', 'activo', 'baja_en', 'baja_motivo', 'baja_por',
];

// ---------- Catálogo de insumos ----------
export async function listarInsumos(db, empresaId, { buscar, estado = 'activos', limite, pagina }) {
  exigirEmpresa(empresaId);
  if (FILTRO_ESTADO_INSUMO[estado] === undefined) throw new Error('Filtro no permitido');
  const params = [empresaId];
  let filtro = FILTRO_ESTADO_INSUMO[estado];
  if (buscar) {
    params.push(escaparLike(buscar));
    filtro += ` AND (i.nombre ILIKE $${params.length} OR i.codigo ILIKE $${params.length})`;
  }
  const total = await db.query(`SELECT count(*) AS n FROM insumos i WHERE i.empresa_id = $1${filtro}`, params);
  params.push(limite, (pagina - 1) * limite);
  const filas = await db.query(
    `SELECT ${COLUMNAS_INSUMO} FROM insumos i WHERE i.empresa_id = $1${filtro}
     ORDER BY i.nombre, i.id LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  return { filas: filas.rows, total: Number(total.rows[0].n) };
}

export async function buscarInsumo(db, empresaId, id, bloquear = false) {
  exigirEmpresa(empresaId);
  const r = await db.query(
    `SELECT ${COLUMNAS_INSUMO} FROM insumos i WHERE i.empresa_id = $1 AND i.id = $2${bloquear ? ' FOR UPDATE' : ''}`,
    [empresaId, id]
  );
  return r.rows[0] ?? null;
}

export async function insumosPorIds(db, empresaId, ids) {
  exigirEmpresa(empresaId);
  const r = await db.query(
    `SELECT ${COLUMNAS_INSUMO} FROM insumos i WHERE i.empresa_id = $1 AND i.id = ANY($2::bigint[])`,
    [empresaId, ids]
  );
  return r.rows;
}

export async function insertarInsumo(db, empresaId, d) {
  exigirEmpresa(empresaId);
  const p = d.presentacion;
  const r = await db.query(
    `INSERT INTO insumos
       (empresa_id, codigo, nombre, descripcion, unidad, costo_ultimo, costo_promedio,
        presentacion_nombre, presentacion_unidad, presentacion_cantidad, presentacion_precio, creado_por, actualizado_por)
     VALUES ($1, $2, $3, $4, $5, $6, $6, $7, $8, $9, $10, $11, $11)
     RETURNING id`,
    [
      empresaId, d.codigo ?? null, d.nombre, d.descripcion ?? null, d.base, d.costo,
      p.nombre, p.unidad, p.cantidad, p.precio ?? null, d.usuarioId ?? null,
    ]
  );
  return buscarInsumo(db, empresaId, r.rows[0].id);
}

// Solo columnas de la lista blanca: nunca se arma SQL con texto del usuario
export async function actualizarInsumo(db, empresaId, id, cambios, usuarioId) {
  exigirEmpresa(empresaId);
  const columnas = Object.keys(cambios).filter((c) => COLUMNAS_EDITABLES.includes(c));
  if (!columnas.length) return buscarInsumo(db, empresaId, id);
  const valores = columnas.map((c) => cambios[c]);
  const sets = columnas.map((c, i) => `${c} = $${i + 3}`);
  await db.query(
    `UPDATE insumos SET ${sets.join(', ')}, actualizado_por = COALESCE($${columnas.length + 3}, actualizado_por), actualizado_en = now()
     WHERE empresa_id = $1 AND id = $2`,
    [empresaId, id, ...valores, usuarioId ?? null]
  );
  return buscarInsumo(db, empresaId, id);
}

// ---------- Existencias por sucursal ----------
// $1 empresa, $2 sucursal. Todos los insumos activos: sin fila de existencia = 0
const DESDE_EXISTENCIAS = `
  FROM insumos i
  LEFT JOIN inventario_existencias ie ON ie.empresa_id = i.empresa_id AND ie.sucursal_id = $2 AND ie.insumo_id = i.id
  WHERE i.empresa_id = $1 AND i.activo`;

export async function listarExistencias(db, empresaId, sucursalId, { buscar, estado = 'todos', limite, pagina }) {
  exigirEmpresa(empresaId);
  if (FILTRO_ESTADO[estado] === undefined) throw new Error('Filtro no permitido');
  const params = [empresaId, sucursalId];
  let filtro = FILTRO_ESTADO[estado];
  if (buscar) {
    params.push(escaparLike(buscar));
    filtro += ` AND (i.nombre ILIKE $${params.length} OR i.codigo ILIKE $${params.length})`;
  }
  const total = await db.query(`SELECT count(*) AS n ${DESDE_EXISTENCIAS}${filtro}`, params);
  params.push(limite, (pagina - 1) * limite);
  const filas = await db.query(
    `SELECT ${COLUMNAS_INSUMO}, ${EXISTENCIA} AS existencia, ${MINIMO} AS stock_minimo, ie.stock_maximo, ie.actualizado_en
     ${DESDE_EXISTENCIAS}${filtro}
     ORDER BY i.nombre, i.id LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  return { filas: filas.rows, total: Number(total.rows[0].n) };
}

export async function contadores(db, empresaId, sucursalId) {
  exigirEmpresa(empresaId);
  const r = await db.query(
    `SELECT count(*) AS insumos,
            count(*) FILTER (WHERE ${EXISTENCIA} <= 0) AS agotados,
            count(*) FILTER (WHERE ${POR_SURTIR}) AS por_surtir,
            COALESCE(sum(GREATEST(${EXISTENCIA}, 0) * i.costo_promedio), 0) AS valor
     ${DESDE_EXISTENCIAS}`,
    [empresaId, sucursalId]
  );
  return r.rows[0];
}

export async function guardarLimites(db, empresaId, sucursalId, insumoId, minimo, maximo) {
  exigirEmpresa(empresaId);
  await db.query(
    `INSERT INTO inventario_existencias (empresa_id, sucursal_id, insumo_id, stock_minimo, stock_maximo)
     VALUES ($1, $2, $3, $4::numeric, $5::numeric)
     ON CONFLICT (empresa_id, sucursal_id, insumo_id) WHERE insumo_id IS NOT NULL
     DO UPDATE SET stock_minimo = EXCLUDED.stock_minimo, stock_maximo = EXCLUDED.stock_maximo, actualizado_en = now()`,
    [empresaId, sucursalId, insumoId, minimo, maximo]
  );
}

// ---------- Kardex ----------
export async function listarMovimientos(db, empresaId, sucursalId, { insumoId, tipo, desde, hasta, limite, pagina }) {
  exigirEmpresa(empresaId);
  const params = [empresaId, sucursalId];
  let filtro = '';
  if (insumoId) {
    params.push(insumoId);
    filtro += ` AND m.insumo_id = $${params.length}`;
  }
  if (tipo) {
    params.push(tipo);
    filtro += ` AND m.tipo = $${params.length}`;
  }
  if (desde) {
    params.push(desde);
    filtro += ` AND (m.creado_en AT TIME ZONE ${ZONA})::date >= $${params.length}::date`;
  }
  if (hasta) {
    params.push(hasta);
    filtro += ` AND (m.creado_en AT TIME ZONE ${ZONA})::date <= $${params.length}::date`;
  }
  const desdeSql = `
    FROM inventario_movimientos m
    JOIN insumos i ON i.id = m.insumo_id AND i.empresa_id = m.empresa_id
    JOIN sucursales s ON s.id = m.sucursal_id AND s.empresa_id = m.empresa_id
    JOIN empresas e ON e.id = m.empresa_id
    LEFT JOIN usuarios u ON u.id = m.usuario_id AND u.empresa_id = m.empresa_id
    LEFT JOIN ventas v ON v.id = m.venta_id AND v.empresa_id = m.empresa_id
    WHERE m.empresa_id = $1 AND m.sucursal_id = $2 AND m.insumo_id IS NOT NULL${filtro}`;

  const total = await db.query(`SELECT count(*) AS n ${desdeSql}`, params);
  params.push(limite, (pagina - 1) * limite);
  const filas = await db.query(
    `SELECT m.id, m.tipo, m.cantidad, m.existencia_anterior, m.existencia_nueva, m.costo_unitario, m.motivo, m.creado_en,
            i.id AS insumo_id, i.nombre AS insumo, i.unidad,
            u.nombre AS usuario, (m.admin_global_id IS NOT NULL) AS por_global, v.folio, ${ZONA} AS zona
     ${desdeSql}
     ORDER BY m.creado_en DESC, m.id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  return { filas: filas.rows, total: Number(total.rows[0].n) };
}

// ---------- Escritura ----------
export async function permiteSinExistenciaNoUsado() {
  return true;
}

// Cuántas de estas claves ya existen (reintentos)
export async function clavesRegistradas(db, empresaId, claves) {
  exigirEmpresa(empresaId);
  const r = await db.query(`SELECT count(*) AS n FROM inventario_movimientos WHERE empresa_id = $1 AND clave = ANY($2::text[])`, [empresaId, claves]);
  return Number(r.rows[0].n);
}

// Insumos que ya tienen algún movimiento en la sucursal
export async function conMovimientos(db, empresaId, sucursalId, ids) {
  exigirEmpresa(empresaId);
  const r = await db.query(
    `SELECT DISTINCT insumo_id FROM inventario_movimientos
     WHERE empresa_id = $1 AND sucursal_id = $2 AND insumo_id = ANY($3::bigint[])`,
    [empresaId, sucursalId, ids]
  );
  return r.rows.map((f) => Number(f.insumo_id));
}

// Crea la fila si no existe y la deja bloqueada hasta el final de la transacción
export async function bloquearExistencia(db, empresaId, sucursalId, insumoId) {
  exigirEmpresa(empresaId);
  const r = await db.query(
    `INSERT INTO inventario_existencias (empresa_id, sucursal_id, insumo_id) VALUES ($1, $2, $3)
     ON CONFLICT (empresa_id, sucursal_id, insumo_id) WHERE insumo_id IS NOT NULL
     DO UPDATE SET existencia = inventario_existencias.existencia
     RETURNING existencia`,
    [empresaId, sucursalId, insumoId]
  );
  return Number(r.rows[0].existencia);
}

export async function guardarExistencia(db, empresaId, sucursalId, insumoId, existencia) {
  exigirEmpresa(empresaId);
  await db.query(
    `UPDATE inventario_existencias SET existencia = $4::numeric, actualizado_en = now()
     WHERE empresa_id = $1 AND sucursal_id = $2 AND insumo_id = $3`,
    [empresaId, sucursalId, insumoId, existencia]
  );
}

// Devuelve el id, o null si esa clave ya estaba (no se registra dos veces)
export async function insertarMovimiento(db, empresaId, m) {
  exigirEmpresa(empresaId);
  const r = await db.query(
    `INSERT INTO inventario_movimientos
       (empresa_id, sucursal_id, insumo_id, tipo, cantidad, existencia_anterior, existencia_nueva, costo_unitario,
        venta_id, partida_id, ajuste_id, clave, motivo, usuario_id, admin_global_id)
     VALUES ($1, $2, $3, $4, $5::numeric, $6::numeric, $7::numeric, $8, $9, $10, $11, $12, $13, $14, $15)
     ON CONFLICT (empresa_id, clave) WHERE clave IS NOT NULL DO NOTHING
     RETURNING id`,
    [
      empresaId, m.sucursalId, m.insumoId, m.tipo, m.cantidad, m.anterior, m.nueva, m.costoUnitario ?? null,
      m.ventaId ?? null, m.partidaId ?? null, m.ajusteId ?? null, m.clave, m.motivo ?? null,
      m.usuarioId ?? null, m.adminGlobalId ?? null,
    ]
  );
  return r.rows[0]?.id ?? null;
}

export async function existenciaTotal(db, empresaId, insumoId) {
  exigirEmpresa(empresaId);
  const r = await db.query(
    `SELECT COALESCE(sum(existencia), 0) AS total FROM inventario_existencias WHERE empresa_id = $1 AND insumo_id = $2`,
    [empresaId, insumoId]
  );
  return Number(r.rows[0].total);
}

export async function actualizarCostos(db, empresaId, insumoId, { ultimo, promedio, usuarioId }) {
  exigirEmpresa(empresaId);
  await db.query(
    `UPDATE insumos SET costo_ultimo = $3, costo_promedio = $4, actualizado_por = COALESCE($5, actualizado_por), actualizado_en = now()
     WHERE empresa_id = $1 AND id = $2`,
    [empresaId, insumoId, ultimo, promedio, usuarioId ?? null]
  );
}

// ---------- Ventas, cancelaciones y servicios ----------
// Insumos que gastan los productos de la venta (receta de la sucursal) y que aún no se descuentan
export async function partidasPorDescontar(db, empresaId, ventaId, sucursalId) {
  exigirEmpresa(empresaId);
  const r = await db.query(
    `SELECT vp.id AS partida_id, vp.cantidad_base, r.insumo_id, r.cantidad, r.merma_pct, i.nombre, i.costo_promedio
     FROM venta_partidas vp
     JOIN recetas_insumos r ON r.empresa_id = vp.empresa_id AND r.origen_tipo = 'producto'
      AND r.producto_id = vp.producto_id
      AND r.sucursal_id IS NOT DISTINCT FROM (
        SELECT x.sucursal_id FROM recetas_insumos x
        WHERE x.empresa_id = vp.empresa_id AND x.origen_tipo = 'producto' AND x.producto_id = vp.producto_id
          AND (x.sucursal_id = $3::bigint OR x.sucursal_id IS NULL)
        ORDER BY x.sucursal_id NULLS LAST LIMIT 1)
     JOIN insumos i ON i.id = r.insumo_id AND i.empresa_id = r.empresa_id
     WHERE vp.empresa_id = $1 AND vp.venta_id = $2 AND vp.tipo = 'producto' AND vp.cantidad_base > 0
       AND NOT EXISTS (SELECT 1 FROM inventario_movimientos m
                       WHERE m.empresa_id = vp.empresa_id AND m.clave = 'venta:' || vp.id::text || ':' || r.insumo_id::text)`,
    [empresaId, ventaId, sucursalId]
  );
  return r.rows;
}

// Lo que salió por venta y lo que ya regresó, por partida e insumo (lee el Kardex real, no la receta de hoy)
export async function movimientosParaReingreso(db, empresaId, ventaId, partidaIds) {
  exigirEmpresa(empresaId);
  const r = await db.query(
    `SELECT m.partida_id, m.insumo_id, m.sucursal_id, i.nombre, i.costo_promedio, vp.factor, vp.cantidad_base,
            COALESCE(-sum(m.cantidad) FILTER (WHERE m.tipo = 'venta'), 0) AS descontado,
            COALESCE(sum(m.cantidad) FILTER (WHERE m.tipo IN ('devolucion_venta', 'reingreso_cancelacion')), 0) AS reingresado
     FROM inventario_movimientos m
     JOIN venta_partidas vp ON vp.id = m.partida_id AND vp.empresa_id = m.empresa_id
     JOIN insumos i ON i.id = m.insumo_id AND i.empresa_id = m.empresa_id
     WHERE m.empresa_id = $1 AND m.venta_id = $2 AND m.partida_id = ANY($3::uuid[]) AND m.insumo_id IS NOT NULL
     GROUP BY m.partida_id, m.insumo_id, m.sucursal_id, i.nombre, i.costo_promedio, vp.factor, vp.cantidad_base`,
    [empresaId, ventaId, partidaIds]
  );
  return r.rows;
}

// Lo que gastan los servicios y sus extras, con la receta de la sucursal de la venta.
// Extra: receta del tipo de artículo del servicio; si no tiene, la general del extra (tipo NULL).
export async function consumoDeServicios(db, empresaId, sucursalId, partidaIds) {
  exigirEmpresa(empresaId);
  const r = await db.query(
    `SELECT ps.partida_id, r.insumo_id, r.cantidad, r.merma_pct, i.nombre, i.costo_promedio
     FROM partida_servicio ps
     JOIN recetas_insumos r ON r.empresa_id = ps.empresa_id AND r.origen_tipo = 'servicio'
      AND r.servicio_id = ps.servicio_id AND r.tipo_articulo_id = ps.tipo_articulo_id
      AND r.sucursal_id IS NOT DISTINCT FROM (
        SELECT x.sucursal_id FROM recetas_insumos x
        WHERE x.empresa_id = ps.empresa_id AND x.origen_tipo = 'servicio'
          AND x.servicio_id = ps.servicio_id AND x.tipo_articulo_id = ps.tipo_articulo_id
          AND (x.sucursal_id = $2::bigint OR x.sucursal_id IS NULL)
        ORDER BY x.sucursal_id NULLS LAST LIMIT 1)
     JOIN insumos i ON i.id = r.insumo_id AND i.empresa_id = r.empresa_id
     WHERE ps.empresa_id = $1 AND ps.partida_id = ANY($3::uuid[])
     UNION ALL
     SELECT pe.padre_partida_id AS partida_id, r.insumo_id, r.cantidad, r.merma_pct, i.nombre, i.costo_promedio
     FROM partida_extra pe
     JOIN partida_servicio psp ON psp.empresa_id = pe.empresa_id AND psp.partida_id = pe.padre_partida_id
     JOIN recetas_insumos r ON r.empresa_id = pe.empresa_id AND r.origen_tipo = 'extra'
      AND r.extra_id = pe.extra_id
      AND r.sucursal_id IS NOT DISTINCT FROM (
        CASE WHEN EXISTS (SELECT 1 FROM recetas_insumos y
                          WHERE y.empresa_id = pe.empresa_id AND y.origen_tipo = 'extra'
                            AND y.extra_id = pe.extra_id AND y.sucursal_id = $2)
             THEN $2::bigint END)
      AND (r.tipo_articulo_id = psp.tipo_articulo_id
           OR (r.tipo_articulo_id IS NULL AND NOT EXISTS (
                 SELECT 1 FROM recetas_insumos x
                 WHERE x.empresa_id = pe.empresa_id AND x.origen_tipo = 'extra' AND x.extra_id = pe.extra_id
                   AND x.sucursal_id IS NOT DISTINCT FROM r.sucursal_id AND x.tipo_articulo_id = psp.tipo_articulo_id)))
     JOIN insumos i ON i.id = r.insumo_id AND i.empresa_id = r.empresa_id
     WHERE pe.empresa_id = $1 AND pe.padre_partida_id = ANY($3::uuid[])`,
    [empresaId, sucursalId, partidaIds]
  );
  return r.rows;
}

// Lo que ya se gastó por "Listo" y lo que ya se regresó por volver a "En espera"
export async function consumoNeto(db, empresaId, partidaIds) {
  exigirEmpresa(empresaId);
  const r = await db.query(
    `SELECT m.partida_id, m.venta_id, m.insumo_id, m.sucursal_id, i.nombre, i.costo_promedio,
            count(*) FILTER (WHERE m.tipo = 'consumo_servicio') AS consumos,
            count(*) FILTER (WHERE m.tipo = 'ajuste_entrada') AS regresos,
            COALESCE(-sum(m.cantidad) FILTER (WHERE m.tipo = 'consumo_servicio'), 0) AS consumido,
            COALESCE(sum(m.cantidad) FILTER (WHERE m.tipo = 'ajuste_entrada'), 0) AS regresado
     FROM inventario_movimientos m
     JOIN insumos i ON i.id = m.insumo_id AND i.empresa_id = m.empresa_id
     WHERE m.empresa_id = $1 AND m.partida_id = ANY($2::uuid[]) AND m.insumo_id IS NOT NULL
       AND (m.tipo = 'consumo_servicio' OR (m.tipo = 'ajuste_entrada' AND m.clave LIKE 'regreso:%'))
     GROUP BY m.partida_id, m.venta_id, m.insumo_id, m.sucursal_id, i.nombre, i.costo_promedio`,
    [empresaId, partidaIds]
  );
  return r.rows;
}