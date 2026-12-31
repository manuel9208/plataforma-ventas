import { resumenNota } from '@plataforma/calculos';
import { exigirEmpresa } from '../utils/tenant.js';

// ---------- Datos de la nota para los avisos ----------
export async function saldoDeVenta(db, empresaId, ventaId) {
  exigirEmpresa(empresaId);
  const r = await db.query(
    `SELECT v.total, v.cancelado, v.ajustado, v.retenido, v.reembolsado,
            (SELECT COALESCE(sum(monto), 0) FROM venta_pagos WHERE empresa_id = v.empresa_id AND venta_id = v.id) AS cobrado
     FROM ventas v WHERE v.empresa_id = $1 AND v.id = $2`,
    [empresaId, ventaId]
  );
  const f = r.rows[0];
  if (!f) return 0;
  return resumenNota({
    total: Number(f.total), cancelado: Number(f.cancelado), ajustado: Number(f.ajustado),
    retenido: Number(f.retenido), reembolsado: Number(f.reembolsado), cobrado: Number(f.cobrado),
  }).saldo;
}

export async function datosNotaParaAviso(db, empresaId, ventaId) {
  exigirEmpresa(empresaId);
  const r = await db.query(
    `SELECT v.folio, v.sucursal_id, s.nombre AS sucursal, c.id AS cliente_id, c.nombre AS cliente,
            c.telefono, c.acepta_whatsapp
     FROM ventas v
     JOIN sucursales s ON s.id = v.sucursal_id AND s.empresa_id = v.empresa_id
     LEFT JOIN clientes c ON c.id = v.cliente_id AND c.empresa_id = v.empresa_id
     WHERE v.empresa_id = $1 AND v.id = $2`,
    [empresaId, ventaId]
  );
  return r.rows[0] || null;
}

export async function nombresPartidas(db, empresaId, ids) {
  exigirEmpresa(empresaId);
  if (!ids?.length) return [];
  const r = await db.query(
    `SELECT vp.id, vp.nombre, pa.marca, pa.color
     FROM venta_partidas vp
     LEFT JOIN partida_articulos pa ON pa.partida_id = vp.id AND pa.empresa_id = vp.empresa_id
     WHERE vp.empresa_id = $1 AND vp.id = ANY($2::uuid[]) ORDER BY vp.orden`,
    [empresaId, ids]
  );
  return r.rows.map((f) => {
    const datos = [f.marca, f.color].filter(Boolean).join(' ');
    return `• ${f.nombre}${datos ? ` (${datos})` : ''}`;
  });
}

// ---------- Cola ----------
export async function insertarMensaje(db, empresaId, m) {
  exigirEmpresa(empresaId);
  const r = await db.query(
    `INSERT INTO whatsapp_cola
       (empresa_id, sucursal_id, cliente_id, venta_id, evento, telefono, mensaje, metadata, pin_cifrado,
        estado, enviar_despues_de, proximo_intento)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, $11, now())
     RETURNING id`,
    [
      empresaId, m.sucursalId ?? null, m.clienteId ?? null, m.ventaId ?? null, m.evento, m.telefono,
      m.mensaje, JSON.stringify(m.metadata ?? {}), m.pinCifrado ?? null, m.estado, m.enviarDespuesDe,
    ]
  );
  return r.rows[0].id;
}

// Mensaje de la misma nota y evento que sigue esperando para juntar más artículos
export async function buscarAgrupando(db, empresaId, ventaId, evento) {
  exigirEmpresa(empresaId);
  const r = await db.query(
    `SELECT * FROM whatsapp_cola
     WHERE empresa_id = $1 AND venta_id = $2 AND evento = $3 AND estado = 'agrupando'
     ORDER BY id DESC LIMIT 1 FOR UPDATE`,
    [empresaId, ventaId, evento]
  );
  return r.rows[0] || null;
}

const COLUMNAS_COLA = new Set([
  'estado', 'mensaje', 'metadata', 'enviar_despues_de', 'proximo_intento',
  'intentos', 'error_motivo', 'linea_id', 'enviado_en',
]);

export async function actualizarMensajeEnCola(db, id, campos) {
  const claves = Object.keys(campos);
  if (!claves.length || !claves.every((c) => COLUMNAS_COLA.has(c))) throw new Error('Columnas no permitidas');
  const sets = claves.map((c, i) => (c === 'metadata' ? `${c} = $${i + 2}::jsonb` : `${c} = $${i + 2}`)).join(', ');
  const valores = claves.map((c) => (c === 'metadata' ? JSON.stringify(campos[c]) : campos[c]));
  await db.query(`UPDATE whatsapp_cola SET ${sets} WHERE id = $1`, [id, ...valores]);
}

// Reclama mensajes de forma atómica: dos instancias nunca toman el mismo.
// Solo toma mensajes cuya sucursal tiene una línea conectada; los demás esperan sin tapar la cola.
export async function reclamarMensajes(db, limite = 10) {
  const r = await db.query(
    `UPDATE whatsapp_cola c SET estado = 'enviando', proximo_intento = now()
     WHERE c.id IN (
       SELECT q.id FROM whatsapp_cola q
       WHERE q.estado IN ('pendiente', 'agrupando') AND q.enviar_despues_de <= now() AND q.proximo_intento <= now()
         AND EXISTS (
           SELECT 1 FROM whatsapp_lineas l
           WHERE l.empresa_id = q.empresa_id AND l.activo AND l.estado = 'conectado'
             AND (l.sucursal_id = q.sucursal_id OR l.sucursal_id IS NULL))
       ORDER BY q.creado_en LIMIT $1 FOR UPDATE OF q SKIP LOCKED)
     RETURNING c.*`,
    [limite]
  );
  return r.rows;
}

// Mensajes que se quedaron "enviando" por un reinicio vuelven a la cola
export async function liberarAtorados(db) {
  await db.query(
    `UPDATE whatsapp_cola SET estado = 'pendiente'
     WHERE estado = 'enviando' AND proximo_intento < now() - interval '5 minutes'`
  );
}

// ---------- Líneas de WhatsApp ----------
export async function listarLineas(db, empresaId) {
  exigirEmpresa(empresaId);
  const r = await db.query(
    `SELECT id, sucursal_id, alias, proveedor, activo, estado, numero, ultimo_qr, qr_generado_en,
            conectado_en, ultimo_error, creado_en, metodo_vinculacion, codigo_vinculacion
     FROM whatsapp_lineas WHERE empresa_id = $1 AND activo ORDER BY id`,
    [empresaId]
  );
  return r.rows;
}

export async function obtenerLinea(db, empresaId, lineaId) {
  exigirEmpresa(empresaId);
  const r = await db.query(`SELECT * FROM whatsapp_lineas WHERE empresa_id = $1 AND id = $2`, [empresaId, lineaId]);
  return r.rows[0] || null;
}

export async function crearLinea(db, empresaId, { sucursalId, alias, numero, metodo = 'qr' }) {
  exigirEmpresa(empresaId);
  const r = await db.query(
    `INSERT INTO whatsapp_lineas (empresa_id, sucursal_id, alias, proveedor, activo, estado, numero, metodo_vinculacion)
     VALUES ($1, $2, $3, 'baileys', TRUE, 'conectando', $4, $5)
     RETURNING id, sucursal_id, alias, proveedor, estado, numero, metodo_vinculacion`,
    [empresaId, sucursalId ?? null, alias, numero, metodo]
  );
  return r.rows[0];
}

// ¿Ya hay una línea activa con ese número en la misma sucursal (o entre las generales)?
export async function existeNumero(db, empresaId, sucursalId, numero, excluirId = null) {
  exigirEmpresa(empresaId);
  const r = await db.query(
    `SELECT 1 FROM whatsapp_lineas
     WHERE empresa_id = $1 AND activo AND numero = $2
       AND sucursal_id IS NOT DISTINCT FROM $3::bigint
       AND ($4::bigint IS NULL OR id <> $4::bigint)
     LIMIT 1`,
    [empresaId, numero, sucursalId ?? null, excluirId]
  );
  return r.rowCount > 0;
}

// Deja la línea lista para vincular otra vez (QR o código)
export async function prepararRevincular(db, empresaId, lineaId, { numero, metodo }) {
  exigirEmpresa(empresaId);
  const r = await db.query(
    `UPDATE whatsapp_lineas
     SET estado = 'conectando', numero = $3, metodo_vinculacion = $4,
         ultimo_qr = NULL, codigo_vinculacion = NULL, ultimo_error = NULL
     WHERE empresa_id = $1 AND id = $2
     RETURNING id, sucursal_id, alias, proveedor, estado, numero, metodo_vinculacion`,
    [empresaId, lineaId, numero, metodo]
  );
  return r.rows[0];
}

const COLUMNAS_LINEA = new Set([
  'estado', 'numero', 'ultimo_qr', 'qr_generado_en', 'conectado_en', 'ultimo_error', 'codigo_vinculacion',
]);

export async function actualizarEstadoLinea(db, empresaId, lineaId, campos) {
  exigirEmpresa(empresaId);
  const claves = Object.keys(campos);
  if (!claves.length || !claves.every((c) => COLUMNAS_LINEA.has(c))) throw new Error('Columnas no permitidas');
  const sets = claves.map((c, i) => `${c} = $${i + 3}`).join(', ');
  await db.query(`UPDATE whatsapp_lineas SET ${sets} WHERE empresa_id = $1 AND id = $2`, [
    empresaId, lineaId, ...claves.map((c) => campos[c]),
  ]);
}

export async function eliminarLinea(db, empresaId, lineaId) {
  exigirEmpresa(empresaId);
  await db.query(`UPDATE whatsapp_cola SET linea_id = NULL WHERE empresa_id = $1 AND linea_id = $2`, [empresaId, lineaId]);
  await db.query(`DELETE FROM baileys_sesiones WHERE empresa_id = $1 AND linea_id = $2`, [empresaId, lineaId]);
  await db.query(`DELETE FROM whatsapp_lineas WHERE empresa_id = $1 AND id = $2`, [empresaId, lineaId]);
}

// Línea conectada: primero la de la sucursal, si no la general de la empresa
export async function obtenerLineaDisponible(db, empresaId, sucursalId) {
  exigirEmpresa(empresaId);
  const r = await db.query(
    `SELECT * FROM whatsapp_lineas
     WHERE empresa_id = $1 AND activo AND estado = 'conectado'
       AND (sucursal_id IS NULL OR sucursal_id = $2::bigint)
     ORDER BY (sucursal_id = $2::bigint) DESC NULLS LAST, id LIMIT 1`,
    [empresaId, sucursalId ?? null]
  );
  return r.rows[0] || null;
}

export async function lineasParaReconectar(db) {
  const r = await db.query(
    `SELECT id, empresa_id FROM whatsapp_lineas
     WHERE activo AND proveedor = 'baileys' AND estado IN ('conectado', 'conectando')`
  );
  return r.rows;
}

// ---------- Sesión de Baileys ----------
export async function getBaileysAuthKey(db, empresaId, lineaId, clave) {
  exigirEmpresa(empresaId);
  const r = await db.query(
    `SELECT valor FROM baileys_sesiones WHERE empresa_id = $1 AND linea_id = $2 AND clave = $3`,
    [empresaId, lineaId, clave]
  );
  const v = r.rows[0]?.valor;
  if (v === undefined || v === null) return null;
  if (typeof v === 'string') {
    try { return JSON.parse(v); } catch { return v; }
  }
  return v;
}

// valor null = borrar la llave
export async function setBaileysAuthKey(db, empresaId, lineaId, clave, valor) {
  exigirEmpresa(empresaId);
  if (valor === null || valor === undefined) {
    await db.query(`DELETE FROM baileys_sesiones WHERE empresa_id = $1 AND linea_id = $2 AND clave = $3`, [empresaId, lineaId, clave]);
    return;
  }
  await db.query(
    `INSERT INTO baileys_sesiones (empresa_id, linea_id, clave, valor)
     VALUES ($1, $2, $3, $4::jsonb)
     ON CONFLICT (linea_id, clave) DO UPDATE SET valor = EXCLUDED.valor, actualizado_en = now()`,
    [empresaId, lineaId, clave, JSON.stringify(valor)]
  );
}

export async function getBaileysAuthKeysBatch(db, empresaId, lineaId, claves) {
  exigirEmpresa(empresaId);
  if (!claves?.length) return new Map();
  const r = await db.query(
    `SELECT clave, valor FROM baileys_sesiones WHERE empresa_id = $1 AND linea_id = $2 AND clave = ANY($3::text[])`,
    [empresaId, lineaId, claves]
  );
  const mapa = new Map();
  for (const row of r.rows) {
    let v = row.valor;
    if (typeof v === 'string') {
      try { v = JSON.parse(v); } catch {}
    }
    if (v !== undefined && v !== null) mapa.set(row.clave, v);
  }
  return mapa;
}

export async function setBaileysAuthKeysBatch(db, empresaId, lineaId, entradasGuardar, clavesBorrar) {
  exigirEmpresa(empresaId);
  if (entradasGuardar.length) {
    const claves = entradasGuardar.map((e) => e.clave);
    const valores = entradasGuardar.map((e) => JSON.stringify(e.valor));
    await db.query(
      `INSERT INTO baileys_sesiones (empresa_id, linea_id, clave, valor)
       SELECT $1, $2, t.c, t.v::jsonb
       FROM UNNEST($3::text[], $4::text[]) AS t(c, v)
       ON CONFLICT (linea_id, clave) DO UPDATE SET valor = EXCLUDED.valor, actualizado_en = now()`,
      [empresaId, lineaId, claves, valores]
    );
  }
  if (clavesBorrar.length) {
    await db.query(
      `DELETE FROM baileys_sesiones WHERE empresa_id = $1 AND linea_id = $2 AND clave = ANY($3::text[])`,
      [empresaId, lineaId, clavesBorrar]
    );
  }
}

// ---------- Configuración de eventos (la sucursal manda sobre la empresa) ----------
export async function listarConfigEventos(db, empresaId, sucursalId) {
  exigirEmpresa(empresaId);
  const r = await db.query(
    `SELECT evento, sucursal_id, activo, plantilla, minutos_agrupacion
     FROM notificacion_eventos_config
     WHERE empresa_id = $1 AND (sucursal_id IS NULL OR sucursal_id = $2::bigint)`,
    [empresaId, sucursalId ?? null]
  );
  return r.rows;
}

// UNIQUE con NULL no detecta duplicados: se hace update y luego insert
export async function guardarConfigEvento(db, empresaId, d) {
  exigirEmpresa(empresaId);
  const u = await db.query(
    `UPDATE notificacion_eventos_config SET activo = $4, plantilla = $5, minutos_agrupacion = $6, actualizado_en = now()
     WHERE empresa_id = $1 AND evento = $2 AND sucursal_id IS NOT DISTINCT FROM $3::bigint`,
    [empresaId, d.evento, d.sucursalId ?? null, d.activo, d.plantilla, d.minutosAgrupacion]
  );
  if (u.rowCount === 0) {
    await db.query(
      `INSERT INTO notificacion_eventos_config (empresa_id, sucursal_id, evento, activo, plantilla, minutos_agrupacion)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [empresaId, d.sucursalId ?? null, d.evento, d.activo, d.plantilla, d.minutosAgrupacion]
    );
  }
}