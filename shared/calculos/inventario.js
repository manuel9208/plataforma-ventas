// Fórmulas del inventario. Las cantidades llevan 4 decimales (NUMERIC 14,4): se calculan en diezmilésimas.
const dm = (v) => Math.round(Number(v ?? 0) * 10000);
const deDm = (n) => n / 10000;
const r6 = (v) => Math.round(Number(v) * 1e6) / 1e6;

export const TIPOS_ENTRADA = ['inventario_inicial', 'compra', 'ajuste_entrada', 'traspaso_entrada', 'devolucion_venta', 'reingreso_cancelacion'];
export const TIPOS_SALIDA = ['venta', 'consumo_servicio', 'merma', 'ajuste_salida', 'traspaso_salida'];
export const TIPOS_MOVIMIENTO = [...TIPOS_ENTRADA, ...TIPOS_SALIDA];
// Los que una persona registra a mano
export const TIPOS_MANUALES = ['inventario_inicial', 'compra', 'ajuste_entrada', 'merma', 'ajuste_salida'];
export const TIPOS_CON_MOTIVO = ['ajuste_entrada', 'merma', 'ajuste_salida'];

export const NOMBRES_MOVIMIENTO = {
  inventario_inicial: 'Inventario inicial',
  compra: 'Compra',
  ajuste_entrada: 'Ajuste (entrada)',
  traspaso_entrada: 'Llegó de otra sucursal',
  devolucion_venta: 'Devolución de venta',
  reingreso_cancelacion: 'Regresó por cancelación',
  venta: 'Venta',
  consumo_servicio: 'Gasto en servicio',
  merma: 'Merma',
  ajuste_salida: 'Ajuste (salida)',
  traspaso_salida: 'Se envió a otra sucursal',
};

export const esEntrada = (tipo) => TIPOS_ENTRADA.includes(tipo);

// Texto exacto para la base de datos (evita errores de decimales en el CHECK nueva = anterior + cantidad)
export const textoCantidad = (v) => (dm(v) / 10000).toFixed(4);

// Cantidad positiva -> con el signo que exige el tipo
export function cantidadConSigno(tipo, cantidad) {
  if (!TIPOS_MOVIMIENTO.includes(tipo)) throw new Error('Tipo de movimiento desconocido');
  const q = dm(Math.abs(Number(cantidad)));
  if (!Number.isFinite(q) || q <= 0) throw new Error('La cantidad debe ser mayor a cero');
  return deDm(esEntrada(tipo) ? q : -q);
}

export function aplicarMovimiento(existencia, cantidadFirmada) {
  const anterior = dm(existencia);
  const mov = dm(cantidadFirmada);
  return { anterior: deDm(anterior), cantidad: deDm(mov), nueva: deDm(anterior + mov) };
}

// 3 cajas de 12 -> 36 piezas
export const aBase = (cantidad, factor = 1) => deDm(dm(Number(cantidad) * Number(factor)));

// Lo que gasta una receta: cantidad × (1 + merma%)
export const consumoDeReceta = (cantidad, mermaPct = 0) => deDm(dm(Number(cantidad) * (1 + Number(mermaPct ?? 0) / 100)));

// Conteo físico: qué movimiento deja la existencia igual a lo contado (null = ya cuadra)
export function diferenciaConteo(existencia, contado) {
  const d = dm(contado) - dm(existencia);
  if (d === 0) return null;
  return { tipo: d > 0 ? 'ajuste_entrada' : 'ajuste_salida', cantidad: deDm(Math.abs(d)) };
}

// Mismo criterio que el filtro en SQL
export function estadoExistencia(existencia, minimo = 0) {
  const e = Number(existencia);
  if (e <= 0) return 'agotado';
  if (Number(minimo) > 0 && e <= Number(minimo)) return 'surtir';
  return 'ok';
}

// Costo promedio después de una compra (todo por unidad base)
export function costoPromedioPonderado({ existencia, costoPromedio, cantidad, costo }) {
  const ex = Number(existencia);
  const q = Number(cantidad);
  const c = Number(costo);
  if (!(q > 0) || !(c >= 0)) throw new Error('Datos de compra inválidos');
  if (costoPromedio == null || !(ex > 0)) return r6(c);
  return r6((ex * Number(costoPromedio) + q * c) / (ex + q));
}