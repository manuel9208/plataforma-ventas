// Unidades de los insumos. Las claves son las que acepta la BD (insumos_unidad_check).
// Existencia, receta y costo siempre van en la unidad BASE de la familia: ml, g o pz.
export const UNIDADES_INSUMO = [
  { clave: 'ml', nombre: 'Mililitro', abreviatura: 'ml', familia: 'volumen', base: 'ml', factor: 1 },
  { clave: 'l', nombre: 'Litro', abreviatura: 'lt', familia: 'volumen', base: 'ml', factor: 1000 },
  { clave: 'oz_liq', nombre: 'Onza líquida', abreviatura: 'oz líq', familia: 'volumen', base: 'ml', factor: 29.5735 },
  { clave: 'g', nombre: 'Gramo', abreviatura: 'gr', familia: 'peso', base: 'g', factor: 1 },
  { clave: 'kg', nombre: 'Kilogramo', abreviatura: 'kl', familia: 'peso', base: 'g', factor: 1000 },
  { clave: 'oz_peso', nombre: 'Onza (peso)', abreviatura: 'oz', familia: 'peso', base: 'g', factor: 28.3495 },
  { clave: 'pz', nombre: 'Pieza', abreviatura: 'pz', familia: 'conteo', base: 'pz', factor: 1 },
];

export const CLAVES_UNIDAD_INSUMO = UNIDADES_INSUMO.map((u) => u.clave);

const redondear4 = (v) => Math.round((Number(v) + Number.EPSILON) * 10000) / 10000;

export const unidadInsumo = (clave) => UNIDADES_INSUMO.find((u) => u.clave === clave) ?? null;
export const baseDeUnidad = (clave) => unidadInsumo(clave)?.base ?? null;

// 3.785 l -> 3785 ml · 2 kg -> 2000 g · 12 pz -> 12 pz
export function contenidoBase(cantidad, clave) {
  const u = unidadInsumo(clave);
  if (!u) throw new Error('Unidad no válida');
  const q = Number(cantidad);
  if (!Number.isFinite(q) || q <= 0) throw new Error('La cantidad debe ser mayor a cero');
  return redondear4(q * u.factor);
}