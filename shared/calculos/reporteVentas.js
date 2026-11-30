// Lo que el reporte de ventas ofrece. Lo usan el servidor (validar), la pantalla, el PDF y el Excel: una sola lista.

export const ESTADOS_REPORTE = [
  { id: 'todas', etiqueta: 'Todas' },
  { id: 'pendientes', etiqueta: 'Con saldo pendiente' },
  { id: 'liquidadas', etiqueta: 'Liquidadas' },
  { id: 'por_entregar', etiqueta: 'Por entregar' },
  { id: 'entregadas', etiqueta: 'Entregadas' },
  { id: 'canceladas', etiqueta: 'Canceladas' },
];

export const GIROS_REPORTE = [
  { id: 'todo', etiqueta: 'Todo' },
  { id: 'servicios', etiqueta: 'Notas de servicio' },
  { id: 'productos', etiqueta: 'Ventas de mostrador' },
];

export const ORDENES_REPORTE = ['fecha', 'total', 'abonado', 'pendiente', 'folio', 'sucursal', 'cliente'];

export const ETIQUETA_ESTADO_NOTA = {
  recibida: 'En espera',
  en_proceso: 'En espera',
  lista: 'Lista para recoger',
  entregada: 'Entregada',
  cancelada: 'Cancelada',
  venta: 'Venta',
};

// tipo: texto | fecha (con hora) | dia (solo fecha) | dinero. suma: la columna se puede totalizar.
// defecto: sale encendida la primera vez. Cada persona elige sus columnas (se guardan en su navegador).
export const COLUMNAS_REPORTE = [
  { id: 'sucursal', etiqueta: 'Sucursal', grupo: 'Datos', tipo: 'texto', defecto: true },
  { id: 'folio', etiqueta: 'Folio', grupo: 'Datos', tipo: 'texto', defecto: true },
  { id: 'fecha', etiqueta: 'Fecha y hora', grupo: 'Datos', tipo: 'fecha', defecto: true },
  { id: 'cliente', etiqueta: 'Cliente', grupo: 'Datos', tipo: 'texto', defecto: true },
  { id: 'telefono', etiqueta: 'Teléfono', grupo: 'Datos', tipo: 'texto' },
  { id: 'cajero', etiqueta: 'Cajero', grupo: 'Datos', tipo: 'texto' },
  { id: 'tipo', etiqueta: 'Tipo', grupo: 'Datos', tipo: 'texto' },
  { id: 'estado', etiqueta: 'Estado', grupo: 'Datos', tipo: 'texto', defecto: true },
  { id: 'articulos', etiqueta: 'Qué consumió', grupo: 'Datos', tipo: 'texto' },
  { id: 'entrega', etiqueta: 'Fecha prometida', grupo: 'Datos', tipo: 'dia' },
  { id: 'entregada', etiqueta: 'Última entrega', grupo: 'Datos', tipo: 'fecha' },
  { id: 'total', etiqueta: 'Total', grupo: 'Dinero', tipo: 'dinero', suma: true, defecto: true },
  { id: 'abonado', etiqueta: 'Abonado', grupo: 'Dinero', tipo: 'dinero', suma: true, defecto: true },
  { id: 'pendiente', etiqueta: 'Pendiente', grupo: 'Dinero', tipo: 'dinero', suma: true, defecto: true },
  { id: 'iva', etiqueta: 'IVA', grupo: 'Dinero', tipo: 'dinero', suma: true },
  { id: 'efectivo', etiqueta: 'Efectivo', grupo: 'Cómo pagaron', tipo: 'dinero', suma: true },
  { id: 'tarjeta', etiqueta: 'Tarjeta', grupo: 'Cómo pagaron', tipo: 'dinero', suma: true },
  { id: 'transferencia', etiqueta: 'Transferencia', grupo: 'Cómo pagaron', tipo: 'dinero', suma: true },
  { id: 'descuentoPromocion', etiqueta: 'Descuento por promoción', grupo: 'Descuentos', tipo: 'dinero', suma: true },
  { id: 'descuentoManual', etiqueta: 'Descuento manual', grupo: 'Descuentos', tipo: 'dinero', suma: true },
  { id: 'descuentoCupon', etiqueta: 'Descuento por cupón', grupo: 'Descuentos', tipo: 'dinero', suma: true },
  { id: 'puntosUsados', etiqueta: 'Puntos usados', grupo: 'Descuentos', tipo: 'dinero', suma: true },
  { id: 'financiamiento', etiqueta: 'Financiamiento', grupo: 'Descuentos', tipo: 'dinero', suma: true },
];

export const COLUMNAS_POR_DEFECTO = COLUMNAS_REPORTE.filter((c) => c.defecto).map((c) => c.id);

// Sin servicios (súper) estas columnas no tienen sentido
export const COLUMNAS_SOLO_LIMPIEZA = ['entrega', 'entregada', 'financiamiento'];

// ---------- Cobros de notas de días anteriores ----------
export const ETIQUETA_FORMA_PAGO = {
  sin_pago: 'Sin pago',
  efectivo: 'Efectivo',
  tarjeta: 'Tarjeta',
  transferencia: 'Transferencia',
  mixto: 'Mixto',
};

// Cómo se pagó un grupo de pagos: una sola forma, varias (mixto) o nada
export function formaDePago({ efectivo = 0, tarjeta = 0, transferencia = 0 } = {}) {
  const usadas = [
    ['efectivo', efectivo],
    ['tarjeta', tarjeta],
    ['transferencia', transferencia],
  ].filter(([, monto]) => Number(monto) > 0);
  if (!usadas.length) return 'sin_pago';
  if (usadas.length > 1) return 'mixto';
  return usadas[0][0];
}

export const ETIQUETA_SITUACION_COBRO = {
  liquidada: 'Liquidada',
  abono: 'Abono (aún debe)',
  cancelada: 'Cancelada',
};

// Texto de cómo se pagó: "Efectivo", "Tarjeta"... o "Mixto: Efectivo $50.00 · Tarjeta $30.00"
export function describirPago(p = {}, dinero = (v) => String(v)) {
  const forma = formaDePago(p);
  if (forma !== 'mixto') return ETIQUETA_FORMA_PAGO[forma];
  const partes = ['efectivo', 'tarjeta', 'transferencia']
    .filter((k) => Number(p[k]) > 0)
    .map((k) => `${ETIQUETA_FORMA_PAGO[k]} ${dinero(p[k])}`);
  return `Mixto: ${partes.join(' · ')}`;
}

// Pestañas del bloque "Movimiento del periodo". Las usan el servidor (validar), la pantalla, el PDF y el Excel.
export const PESTANAS_MOVIMIENTO = [
  { id: 'todas', etiqueta: 'Todas', ayuda: 'Todo lo que se levantó, se entregó o debía entregarse en el periodo.' },
  { id: 'nuevas_liquidadas', etiqueta: 'Nuevas pagadas', ayuda: 'Se levantaron en el periodo y se pagaron completas al dejarlas.' },
  { id: 'nuevas_saldo', etiqueta: 'Nuevas con saldo', ayuda: 'Se levantaron en el periodo con anticipo o sin pago.' },
  { id: 'entregadas_cobradas', etiqueta: 'Entregadas y cobradas', ayuda: 'Se entregaron en el periodo y el saldo se cobró al recoger.' },
  { id: 'entregadas_pagadas', etiqueta: 'Entregadas ya pagadas', ayuda: 'Se entregaron en el periodo y ya estaban pagadas.' },
  { id: 'vencidas', etiqueta: 'Debían entregarse', ayuda: 'Su fecha de entrega cayó en el periodo y no se entregaron en él.' },
];