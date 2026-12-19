import { NOMBRES_MOVIMIENTO, contenidoBase, estadoExistencia } from '@plataforma/calculos';

const num = (v) => (v === null || v === undefined ? null : Number(v));
const r4 = (v) => Math.round(Number(v) * 10000) / 10000;

const presentacion = (f, verCostos) => {
  if (!f.presentacion_unidad || f.presentacion_cantidad == null) return null;
  return {
    nombre: f.presentacion_nombre,
    unidad: f.presentacion_unidad,
    cantidad: Number(f.presentacion_cantidad),
    contenidoBase: contenidoBase(f.presentacion_cantidad, f.presentacion_unidad), // 1 garrafa = 4000 ml
    ...(verCostos ? { precio: num(f.presentacion_precio) } : {}),
  };
};

// Costo por unidad base; 0 en BD = "aún sin costo"
const costo = (f) => (Number(f.costo_promedio) > 0 ? Number(f.costo_promedio) : null);

export function insumo(f, { verCostos = false } = {}) {
  return {
    id: Number(f.id),
    codigo: f.codigo,
    nombre: f.nombre,
    descripcion: f.descripcion,
    unidad: f.unidad, // unidad base: ml, g o pz
    activo: f.activo,
    presentacion: presentacion(f, verCostos),
    ...(verCostos ? { costo: costo(f) } : {}),
  };
}

export function existencia(f, { verCostos = false } = {}) {
  const ex = Number(f.existencia);
  const pres = presentacion(f, verCostos);
  return {
    ...insumo(f, { verCostos }),
    insumoId: Number(f.id),
    existencia: ex,
    enPresentaciones: pres ? r4(ex / pres.contenidoBase) : null,
    stockMinimo: Number(f.stock_minimo),
    stockMaximo: num(f.stock_maximo),
    estado: estadoExistencia(ex, f.stock_minimo),
    actualizadoEn: f.actualizado_en,
  };
}

export function resumen(c, { verCostos = false } = {}) {
  return {
    insumos: Number(c.insumos),
    agotados: Number(c.agotados),
    porSurtir: Number(c.por_surtir),
    ...(verCostos ? { valor: Math.round(Number(c.valor) * 100) / 100 } : {}),
  };
}

export function movimiento(f, { verCostos = false } = {}) {
  return {
    id: Number(f.id),
    tipo: f.tipo,
    nombreTipo: NOMBRES_MOVIMIENTO[f.tipo] ?? f.tipo,
    insumoId: Number(f.insumo_id),
    insumo: f.insumo,
    unidad: f.unidad,
    cantidad: Number(f.cantidad),
    anterior: Number(f.existencia_anterior),
    nueva: Number(f.existencia_nueva),
    motivo: f.motivo,
    folio: f.folio,
    quien: f.por_global ? 'Soporte' : f.usuario,
    creadoEn: f.creado_en,
    zonaHoraria: f.zona,
    ...(verCostos ? { costoUnitario: num(f.costo_unitario) } : {}),
  };
}