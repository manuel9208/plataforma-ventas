import { exigirEmpresa } from '../utils/tenant.js';
import { SALDO_SQL, VALOR_SQL } from './notasLista.repository.js';

// $1 empresa, $2 sucursales, $3 desde, $4 hasta, $5 empleado (o null). El día es el de la sucursal.
const ZONA = `COALESCE(s.zona_horaria, e.zona_horaria)`;
const CANCELADA = `(v.total > 0 AND v.cancelado >= v.total)`;
const local = (col) => `(${col} AT TIME ZONE ${ZONA})::date`;
const EN_PERIODO = (col) =>
  `${col} >= ($3::date - 1) AND ${col} < ($4::date + 2) AND ${local(col)} BETWEEN $3::date AND $4::date`;
const EMPLEADO = (col) => `($5::bigint IS NULL OR ${col} = $5::bigint)`;

// Artículo cuya fecha prometida cayó en el periodo y no se entregó dentro de él
const VENCIDO = `ps.estado_trabajo IN ('recibido', 'en_proceso', 'listo', 'entregado')
  AND ps.fecha_prometida BETWEEN $3::date AND $4::date
  AND (vp.entregado_en IS NULL OR ${local('vp.entregado_en')} > $4::date)`;

// Condición de cada pestaña (lista cerrada: nunca viene del usuario)
const PESTANAS = {
  todas: '(nueva OR entregada OR vencida)',
  nuevas_liquidadas: '(nueva AND NOT cancelada AND NOT con_saldo_inicial)',
  nuevas_saldo: '(nueva AND NOT cancelada AND con_saldo_inicial)',
  entregadas_cobradas: '(entregada AND cobrada_al_recoger)',
  entregadas_pagadas: '(entregada AND NOT cobrada_al_recoger)',
  vencidas: 'vencida',
};

const BASE = `
WITH cand AS (
  SELECT v.id FROM ventas v
  JOIN sucursales s ON s.id = v.sucursal_id AND s.empresa_id = v.empresa_id
  JOIN empresas e ON e.id = v.empresa_id
  WHERE v.empresa_id = $1 AND v.sucursal_id = ANY($2::bigint[]) AND v.tiene_servicios
    AND ${EN_PERIODO('v.creado_en')} AND ${EMPLEADO('v.usuario_id')}
  UNION
  SELECT x.venta_id FROM venta_entregas x
  JOIN sucursales s ON s.id = x.sucursal_id AND s.empresa_id = x.empresa_id
  JOIN empresas e ON e.id = x.empresa_id
  WHERE x.empresa_id = $1 AND x.sucursal_id = ANY($2::bigint[])
    AND ${EN_PERIODO('x.creado_en')} AND ${EMPLEADO('x.usuario_id')}
  UNION
  SELECT vp.venta_id FROM partida_servicio ps
  JOIN venta_partidas vp ON vp.id = ps.partida_id AND vp.empresa_id = ps.empresa_id
  JOIN ventas v ON v.id = vp.venta_id AND v.empresa_id = vp.empresa_id
  JOIN sucursales s ON s.id = v.sucursal_id AND s.empresa_id = v.empresa_id
  JOIN empresas e ON e.id = v.empresa_id
  WHERE ps.empresa_id = $1 AND v.sucursal_id = ANY($2::bigint[]) AND ${VENCIDO} AND ${EMPLEADO('v.usuario_id')}
),
m AS (
  SELECT v.id, v.folio, v.creado_en, s.nombre AS sucursal, ${ZONA} AS zona, u.nombre AS cajero,
         c.nombre AS cliente_nombre, c.telefono AS cliente_telefono,
         ${VALOR_SQL} AS valor, ${SALDO_SQL} AS saldo,
         pg.en_periodo AS cobrado_periodo, pg.al_recoger AS cobrado_al_recoger,
         en.ultima AS entregada_en, en.entrego, en.recogio, en.articulos AS articulos_entregados,
         sv.en_espera, sv.listos,
         vc.vencidos, to_char(vc.prometida, 'YYYY-MM-DD') AS prometida_vencida,
         (${local('v.creado_en')} BETWEEN $3::date AND $4::date AND ${EMPLEADO('v.usuario_id')}) AS nueva,
         ${CANCELADA} AS cancelada,
         (pg.inicial < ${VALOR_SQL}) AS con_saldo_inicial,
         (en.entregas > 0) AS entregada,
         (pg.al_recoger > 0) AS cobrada_al_recoger,
         (vc.vencidos > 0) AS vencida,
         GREATEST(v.creado_en, COALESCE(en.ultima, v.creado_en)) AS momento
  FROM cand
  JOIN ventas v ON v.id = cand.id AND v.empresa_id = $1
  JOIN sucursales s ON s.id = v.sucursal_id AND s.empresa_id = v.empresa_id
  JOIN empresas e ON e.id = v.empresa_id
  JOIN usuarios u ON u.id = v.usuario_id AND u.empresa_id = v.empresa_id
  LEFT JOIN clientes c ON c.id = v.cliente_id AND c.empresa_id = v.empresa_id
  LEFT JOIN LATERAL (
    SELECT count(*) AS entregas, max(x.creado_en) AS ultima,
           string_agg(DISTINCT ue.nombre, ', ') AS entrego,
           string_agg(DISTINCT x.recoge_nombre, ', ') AS recogio,
           COALESCE(sum(x.articulos), 0) AS articulos,
           array_agg(DISTINCT ${local('x.creado_en')}) AS dias
    FROM venta_entregas x
    JOIN usuarios ue ON ue.id = x.usuario_id AND ue.empresa_id = x.empresa_id
    WHERE x.empresa_id = v.empresa_id AND x.venta_id = v.id
      AND ${local('x.creado_en')} BETWEEN $3::date AND $4::date AND ${EMPLEADO('x.usuario_id')}
  ) en ON TRUE
  LEFT JOIN LATERAL (
    SELECT COALESCE(sum(p.monto), 0) AS pagado,
           COALESCE(sum(p.monto) FILTER (WHERE p.cobro_id IS NULL), 0) AS inicial,
           COALESCE(sum(p.monto) FILTER (WHERE ${local('p.creado_en')} BETWEEN $3::date AND $4::date), 0) AS en_periodo,
           COALESCE(sum(p.monto) FILTER (WHERE p.cobro_id IS NOT NULL AND ${local('p.creado_en')} = ANY(en.dias)), 0) AS al_recoger
    FROM venta_pagos p WHERE p.empresa_id = v.empresa_id AND p.venta_id = v.id
  ) pg ON TRUE
  LEFT JOIN LATERAL (
    SELECT count(*) FILTER (WHERE ps.estado_trabajo IN ('recibido', 'en_proceso')) AS en_espera,
           count(*) FILTER (WHERE ps.estado_trabajo = 'listo') AS listos
    FROM venta_partidas vp
    JOIN partida_servicio ps ON ps.partida_id = vp.id AND ps.empresa_id = vp.empresa_id
    WHERE vp.empresa_id = v.empresa_id AND vp.venta_id = v.id AND vp.tipo = 'servicio'
  ) sv ON TRUE
  LEFT JOIN LATERAL (
    SELECT count(*) AS vencidos, min(ps.fecha_prometida) AS prometida
    FROM venta_partidas vp
    JOIN partida_servicio ps ON ps.partida_id = vp.id AND ps.empresa_id = vp.empresa_id
    WHERE vp.empresa_id = v.empresa_id AND vp.venta_id = v.id AND vp.tipo = 'servicio'
      AND ${VENCIDO} AND ${EMPLEADO('v.usuario_id')}
  ) vc ON TRUE
  WHERE v.sucursal_id = ANY($2::bigint[])
)`;

const params = (empresaId, sucursales, f) => [empresaId, sucursales, f.desde, f.hasta, f.empleadoId ?? null];

// Cuántas notas y cuánto dinero hay en cada pestaña
export async function contadores(db, empresaId, sucursales, f) {
  exigirEmpresa(empresaId);
  const columnas = Object.entries(PESTANAS)
    .map(
      ([k, c]) => `count(*) FILTER (WHERE ${c}) AS ${k}_n,
        COALESCE(sum(valor) FILTER (WHERE ${c}), 0) AS ${k}_total,
        COALESCE(sum(cobrado_periodo) FILTER (WHERE ${c}), 0) AS ${k}_cobrado,
        COALESCE(sum(saldo) FILTER (WHERE ${c} AND NOT cancelada), 0) AS ${k}_pendiente`
    )
    .join(', ');
  const r = await db.query(`${BASE} SELECT ${columnas} FROM m`, params(empresaId, sucursales, f));
  return r.rows[0] ?? {};
}

export async function listar(db, empresaId, sucursales, f, { pestana, limite, pagina }) {
  exigirEmpresa(empresaId);
  const cond = PESTANAS[pestana];
  if (!cond) throw new Error('Pestaña desconocida');
  const p = params(empresaId, sucursales, f);
  p.push(limite, (pagina - 1) * limite);
  const r = await db.query(
    `${BASE} SELECT * FROM m WHERE ${cond} ORDER BY momento DESC, id LIMIT $6 OFFSET $7`,
    p
  );
  return r.rows;
}