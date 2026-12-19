import { exigirEmpresa } from '../utils/tenant.js';

// El tipo de receta va como texto fijo en el SQL (lista blanca) para que se usen los índices parciales
const ORIGENES = { producto: 'producto', servicio: 'servicio', extra: 'extra' };
const origenSql = (o) => {
  if (!ORIGENES[o]) throw new Error('Origen de receta no permitido');
  return ORIGENES[o];
};

// Llave de una receta: producto, servicio + tipo o extra (+ tipo). n = primer parámetro libre
const filtroClave = (alias, l, n) => ({
  sql: ` AND ${alias}.producto_id IS NOT DISTINCT FROM $${n}::bigint AND ${alias}.servicio_id IS NOT DISTINCT FROM $${n + 1}::bigint
         AND ${alias}.extra_id IS NOT DISTINCT FROM $${n + 2}::bigint AND ${alias}.tipo_articulo_id IS NOT DISTINCT FROM $${n + 3}::bigint`,
  params: [l.productoId ?? null, l.servicioId ?? null, l.extraId ?? null, l.tipoArticuloId ?? null],
});

const SELECT = `
  SELECT ri.insumo_id, i.nombre AS insumo, i.unidad AS unidad_medida,
         NULLIF(i.costo_promedio, 0) AS costo_promedio, i.activo AS insumo_activo,
         ri.cantidad, ri.merma_pct, ri.sucursal_id
  FROM recetas_insumos ri
  JOIN insumos i ON i.id = ri.insumo_id AND i.empresa_id = ri.empresa_id`;

// lugar: { origen, sucursalId, productoId?, servicioId?, extraId?, tipoArticuloId? }
export async function recetaExacta(db, empresaId, l) {
  exigirEmpresa(empresaId);
  const k = filtroClave('ri', l, 3);
  const r = await db.query(
    `${SELECT}
     WHERE ri.empresa_id = $1 AND ri.sucursal_id = $2 AND ri.origen_tipo = '${origenSql(l.origen)}'${k.sql}
     ORDER BY i.nombre, ri.id`,
    [empresaId, l.sucursalId, ...k.params]
  );
  return r.rows;
}

// Nombre del producto / servicio / extra (y tipo de artículo) o null si no existe
export async function describir(db, empresaId, l) {
  exigirEmpresa(empresaId);
  if (l.origen === 'producto') {
    const r = await db.query(`SELECT nombre FROM productos WHERE empresa_id = $1 AND id = $2 AND activo`, [empresaId, l.productoId]);
    return r.rows[0] ? { nombre: r.rows[0].nombre, tipo: null } : null;
  }
  if (l.origen === 'servicio') {
    // El servicio solo tiene receta para los tipos de artículo en los que tiene precio
    const r = await db.query(
      `SELECT s.nombre AS servicio, ta.nombre AS tipo
       FROM servicio_precios sp
       JOIN servicios s ON s.id = sp.servicio_id AND s.empresa_id = sp.empresa_id
       JOIN tipos_articulo ta ON ta.id = sp.tipo_articulo_id AND ta.empresa_id = sp.empresa_id
       WHERE sp.empresa_id = $1 AND sp.servicio_id = $2 AND sp.tipo_articulo_id = $3`,
      [empresaId, l.servicioId, l.tipoArticuloId]
    );
    return r.rows[0] ? { nombre: r.rows[0].servicio, tipo: r.rows[0].tipo } : null;
  }
  const x = await db.query(`SELECT nombre FROM extras WHERE empresa_id = $1 AND id = $2`, [empresaId, l.extraId]);
  if (!x.rows[0]) return null;
  if (l.tipoArticuloId == null) return { nombre: x.rows[0].nombre, tipo: null };
  const t = await db.query(`SELECT nombre FROM tipos_articulo WHERE empresa_id = $1 AND id = $2`, [empresaId, l.tipoArticuloId]);
  return t.rows[0] ? { nombre: x.rows[0].nombre, tipo: t.rows[0].nombre } : null;
}

export async function contarInsumosActivos(db, empresaId, ids) {
  exigirEmpresa(empresaId);
  const r = await db.query(`SELECT count(*) AS n FROM insumos WHERE empresa_id = $1 AND id = ANY($2::bigint[]) AND activo`, [empresaId, ids]);
  return Number(r.rows[0].n);
}

// Guardar o replicar al mismo tiempo en las mismas sucursales: el segundo espera al primero
export async function bloquear(db, empresaId, origen, sucursalIds) {
  exigirEmpresa(empresaId);
  for (const s of [...new Set(sucursalIds)].sort((a, b) => a - b)) {
    await db.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`receta:${empresaId}:${origen}:${s}`]);
  }
}

export async function borrarReceta(db, empresaId, l) {
  exigirEmpresa(empresaId);
  const k = filtroClave('ri', l, 3);
  const r = await db.query(
    `DELETE FROM recetas_insumos ri
     WHERE ri.empresa_id = $1 AND ri.sucursal_id = $2 AND ri.origen_tipo = '${origenSql(l.origen)}'${k.sql}`,
    [empresaId, l.sucursalId, ...k.params]
  );
  return r.rowCount;
}

// usuarioId: quién guardó (null si fue el AdminGlobal)
export async function insertarRenglones(db, empresaId, l, renglones, usuarioId = null) {
  exigirEmpresa(empresaId);
  if (!renglones.length) return;
  await db.query(
    `INSERT INTO recetas_insumos
       (empresa_id, origen_tipo, producto_id, servicio_id, extra_id, tipo_articulo_id, sucursal_id, insumo_id, cantidad, merma_pct, actualizado_por)
     SELECT $1::bigint, '${origenSql(l.origen)}', $2::bigint, $3::bigint, $4::bigint, $5::bigint, $6::bigint, x.i, x.c, x.m, $10::bigint
     FROM unnest($7::bigint[], $8::numeric[], $9::numeric[]) AS x(i, c, m)`,
    [
      empresaId, l.productoId ?? null, l.servicioId ?? null, l.extraId ?? null, l.tipoArticuloId ?? null, l.sucursalId,
      renglones.map((r) => r.insumoId), renglones.map((r) => r.cantidad), renglones.map((r) => r.mermaPct),
      usuarioId ?? null,
    ]
  );
}

// ---------- Replicar a otras sucursales ----------
// Cuántas recetas distintas (con al menos un insumo activo) hay en la sucursal origen
export async function contarRecetasOrigen(db, empresaId, origen, desde, filtro) {
  exigirEmpresa(empresaId);
  const params = [empresaId, desde];
  let f = '';
  if (filtro) {
    const k = filtroClave('ri', filtro, 3);
    f = k.sql;
    params.push(...k.params);
  }
  const r = await db.query(
    `SELECT count(*) AS n FROM (
       SELECT DISTINCT ri.producto_id, ri.servicio_id, ri.extra_id, ri.tipo_articulo_id
       FROM recetas_insumos ri
       JOIN insumos i ON i.id = ri.insumo_id AND i.empresa_id = ri.empresa_id AND i.activo
       WHERE ri.empresa_id = $1 AND ri.origen_tipo = '${origenSql(origen)}' AND ri.sucursal_id = $2${f}) k`,
    params
  );
  return Number(r.rows[0].n);
}

// Modo "reemplazar": borra en el destino las recetas que sí se van a copiar
export async function borrarReemplazadas(db, empresaId, origen, desde, hasta, filtro) {
  exigirEmpresa(empresaId);
  const o = origenSql(origen);
  const params = [empresaId, desde, hasta];
  let f = '';
  if (filtro) {
    const k = filtroClave('ri', filtro, 4);
    f = k.sql;
    params.push(...k.params);
  }
  const r = await db.query(
    `DELETE FROM recetas_insumos d
     USING (SELECT DISTINCT ri.producto_id, ri.servicio_id, ri.extra_id, ri.tipo_articulo_id
            FROM recetas_insumos ri
            JOIN insumos i ON i.id = ri.insumo_id AND i.empresa_id = ri.empresa_id AND i.activo
            WHERE ri.empresa_id = $1 AND ri.origen_tipo = '${o}' AND ri.sucursal_id = $2${f}) k
     WHERE d.empresa_id = $1 AND d.origen_tipo = '${o}' AND d.sucursal_id = $3
       AND d.producto_id IS NOT DISTINCT FROM k.producto_id AND d.servicio_id IS NOT DISTINCT FROM k.servicio_id
       AND d.extra_id IS NOT DISTINCT FROM k.extra_id AND d.tipo_articulo_id IS NOT DISTINCT FROM k.tipo_articulo_id`,
    params
  );
  return r.rowCount;
}

// Copia solo a donde esa receta aún no existe (con "reemplazar" ya se borró antes). Solo insumos activos.
// Devuelve cuántas recetas distintas copió.
export async function copiarRecetas(db, empresaId, origen, desde, hasta, filtro, usuarioId = null) {
  exigirEmpresa(empresaId);
  const o = origenSql(origen);
  const params = [empresaId, desde, hasta, usuarioId ?? null];
  let f = '';
  if (filtro) {
    const k = filtroClave('ri', filtro, 5);
    f = k.sql;
    params.push(...k.params);
  }
  const r = await db.query(
    `INSERT INTO recetas_insumos
       (empresa_id, origen_tipo, producto_id, servicio_id, tipo_articulo_id, extra_id, sucursal_id, insumo_id, cantidad, merma_pct, actualizado_por)
     SELECT ri.empresa_id, ri.origen_tipo, ri.producto_id, ri.servicio_id, ri.tipo_articulo_id, ri.extra_id, $3::bigint,
            ri.insumo_id, ri.cantidad, ri.merma_pct, $4::bigint
     FROM recetas_insumos ri
     JOIN insumos i ON i.id = ri.insumo_id AND i.empresa_id = ri.empresa_id AND i.activo
     WHERE ri.empresa_id = $1 AND ri.origen_tipo = '${o}' AND ri.sucursal_id = $2${f}
       AND NOT EXISTS (
         SELECT 1 FROM recetas_insumos d
         WHERE d.empresa_id = ri.empresa_id AND d.origen_tipo = '${o}' AND d.sucursal_id = $3
           AND d.producto_id IS NOT DISTINCT FROM ri.producto_id AND d.servicio_id IS NOT DISTINCT FROM ri.servicio_id
           AND d.extra_id IS NOT DISTINCT FROM ri.extra_id AND d.tipo_articulo_id IS NOT DISTINCT FROM ri.tipo_articulo_id)
     RETURNING producto_id, servicio_id, extra_id, tipo_articulo_id`,
    params
  );
  return new Set(r.rows.map((x) => `${x.producto_id}|${x.servicio_id}|${x.extra_id}|${x.tipo_articulo_id}`)).size;
}

// ---------- Datos para la pantalla ----------
export async function listarSucursales(db, empresaId, ids) {
  exigirEmpresa(empresaId);
  const r = await db.query(`SELECT id, nombre FROM sucursales WHERE empresa_id = $1 AND id = ANY($2::bigint[]) AND activo ORDER BY nombre`, [empresaId, ids]);
  return r.rows;
}

export async function listarProductos(db, empresaId) {
  exigirEmpresa(empresaId);
  const r = await db.query(`SELECT id, nombre FROM productos WHERE empresa_id = $1 AND activo ORDER BY nombre, id LIMIT 2000`, [empresaId]);
  return r.rows;
}

export async function listarExtras(db, empresaId) {
  exigirEmpresa(empresaId);
  const r = await db.query(`SELECT id, nombre FROM extras WHERE empresa_id = $1 ORDER BY nombre, id LIMIT 1000`, [empresaId]);
  return r.rows;
}

export async function listarTiposArticulo(db, empresaId) {
  exigirEmpresa(empresaId);
  const r = await db.query(`SELECT id, nombre FROM tipos_articulo WHERE empresa_id = $1 AND activo ORDER BY orden, id`, [empresaId]);
  return r.rows;
}

// Pareja servicio + tipo de artículo que tiene precio (solo así puede llevar receta)
export async function listarServiciosConTipos(db, empresaId) {
  exigirEmpresa(empresaId);
  const r = await db.query(
    `SELECT s.id AS servicio_id, s.nombre AS servicio, ta.id AS tipo_articulo_id, ta.nombre AS tipo
     FROM servicio_precios sp
     JOIN servicios s ON s.id = sp.servicio_id AND s.empresa_id = sp.empresa_id AND s.activo
     JOIN tipos_articulo ta ON ta.id = sp.tipo_articulo_id AND ta.empresa_id = sp.empresa_id AND ta.activo
     WHERE sp.empresa_id = $1
     ORDER BY s.nombre, s.id, ta.orden, ta.id
     LIMIT 2000`,
    [empresaId]
  );
  return r.rows;
}

// Insumos activos para elegir en la receta (costo por unidad base; 0 = sin costo)
export async function listarInsumos(db, empresaId) {
  exigirEmpresa(empresaId);
  const r = await db.query(
    `SELECT id, nombre, unidad AS unidad_medida, NULLIF(costo_promedio, 0) AS costo
     FROM insumos WHERE empresa_id = $1 AND activo ORDER BY nombre, id LIMIT 1000`,
    [empresaId]
  );
  return r.rows;
}