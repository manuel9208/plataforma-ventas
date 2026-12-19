// Costeo de insumos y recetas. Lo usan la pantalla (para mostrar) y el servidor (para decidir).
// Solo informa: no cobra nada.
const redondear = (v, decimales) => {
  const f = 10 ** decimales;
  return Math.round((Number(v) + Number.EPSILON) * f) / f;
};

export const DECIMALES_COSTO = 6; // igual que NUMERIC(14,6) en productos

// $120 por botella de 1000 ml -> 0.12 por ml
export function costoPorUnidadBase(costoPresentacion, factor) {
  const costo = Number(costoPresentacion);
  const f = Number(factor);
  if (!Number.isFinite(costo) || costo < 0) throw new Error('El costo no es válido');
  if (!Number.isFinite(f) || f <= 0) throw new Error('La presentación no tiene un contenido válido');
  return redondear(costo / f, DECIMALES_COSTO);
}

// Lo contrario, para mostrar en el formulario: 0.12 por ml × 1000 = $120
export function costoDePresentacion(costoUnitario, factor) {
  if (costoUnitario == null) return null;
  return redondear(Number(costoUnitario) * Number(factor), 2);
}

// 20 ml con 5 % de merma -> 21 ml
export const cantidadConMerma = (cantidad, mermaPct = 0) =>
  redondear(Number(cantidad) * (1 + Number(mermaPct ?? 0) / 100), DECIMALES_COSTO);

// Una línea de la receta: 20 ml × $0.12 = $2.40 (con 5 % de merma: $2.52)
export function costoLineaReceta({ cantidad, costoUnitario, mermaPct = 0 }) {
  const q = Number(cantidad);
  if (!Number.isFinite(q) || q <= 0) throw new Error('La cantidad debe ser mayor a cero');
  const m = Number(mermaPct ?? 0);
  if (!Number.isFinite(m) || m < 0 || m > 100) throw new Error('La merma debe estar entre 0 y 100');
  const sinCosto = costoUnitario == null;
  const cu = sinCosto ? 0 : Number(costoUnitario);
  const cantidadReal = cantidadConMerma(q, m);
  const costo = redondear(cantidadReal * cu, 4);
  return {
    cantidad: q,
    cantidadReal,
    costoUnitario: cu,
    mermaPct: m,
    sinCosto, // el insumo aún no tiene costo capturado
    costoSinMerma: redondear(q * cu, 4),
    costo, // ya incluye la merma
    costoConMerma: costo,
  };
}

// Toda la receta. Cada línea conserva sus datos (insumo, nombre, unidad…) y agrega su costo.
export function costoReceta(renglones = []) {
  const detalle = renglones.map((x) => ({ ...x, ...costoLineaReceta(x) }));
  return {
    detalle,
    lineas: detalle,
    total: redondear(detalle.reduce((s, l) => s + l.costo, 0), 2),
    incompleta: detalle.some((l) => l.sinCosto),
  };
}

// Ganancia del servicio. El precio debe ir SIN IVA para que el margen sea real.
export function margenServicio(precioSinIva, costo) {
  const p = Number(precioSinIva);
  const ganancia = redondear(p - Number(costo), 2);
  return { ganancia, margenPct: p > 0 ? redondear((ganancia / p) * 100, 1) : null };
}