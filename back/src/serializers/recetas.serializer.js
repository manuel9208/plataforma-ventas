import { costoReceta } from '@plataforma/calculos';

export function receta({ lugar, nombre, tipo, filas }) {
  // costeo.js solo calcula; los datos del insumo se vuelven a unir aquí, renglón por renglón
  const calculo = costoReceta(
    filas.map((f) => ({
      cantidad: Number(f.cantidad),
      mermaPct: Number(f.merma_pct),
      // null = el insumo aún no tiene costo (no es lo mismo que $0)
      costoUnitario: f.costo_promedio == null ? null : Number(f.costo_promedio),
    }))
  );
  const detalle = calculo.lineas.map((l, i) => ({
    insumoId: Number(filas[i].insumo_id),
    insumo: filas[i].insumo,
    unidad: filas[i].unidad_medida,
    activo: filas[i].insumo_activo,
    ...l,
  }));
  return {
    origen: lugar.origen,
    sucursalId: lugar.sucursalId,
    productoId: lugar.productoId ?? null,
    servicioId: lugar.servicioId ?? null,
    extraId: lugar.extraId ?? null,
    tipoArticuloId: lugar.tipoArticuloId ?? null,
    nombre,
    tipo,
    renglones: detalle,
    costoTotal: calculo.total,
    // true si algún insumo no tiene costo: la pantalla avisa que el total está incompleto
    incompleta: calculo.incompleta,
  };
}