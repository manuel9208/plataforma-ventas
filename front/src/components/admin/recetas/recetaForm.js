import { costoReceta } from '@plataforma/calculos';

let contador = 0;
const clave = () => `r${++contador}`;

export const desdeReceta = (receta) =>
  (receta?.renglones ?? []).map((r) => ({
    _k: clave(),
    insumoId: Number(r.insumoId),
    cantidad: String(r.cantidad),
    mermaPct: String(r.mermaPct ?? 0),
  }));

export const renglonNuevo = (insumoId) => ({ _k: clave(), insumoId: Number(insumoId), cantidad: '', mermaPct: '0' });

const max4 = (n) => Math.abs(n * 10000 - Math.round(n * 10000)) < 1e-6;

// Primer problema encontrado, o '' (el servidor vuelve a revisar todo)
export function revisar(lista, insumosPorId) {
  for (const r of lista) {
    const ins = insumosPorId.get(r.insumoId);
    const nombre = ins?.nombre ?? 'un insumo';
    const q = Number(r.cantidad);
    if (r.cantidad === '' || !(q > 0)) return `Escribe cuánto se usa de ${nombre}`;
    if (!max4(q)) return `La cantidad de ${nombre} admite máximo 4 decimales`;
    const m = Number(r.mermaPct || 0);
    if (!(m >= 0 && m <= 100)) return `La merma de ${nombre} debe estar entre 0 y 100`;
    if (ins?.activo === false) return `${nombre} está dado de baja. Quítalo para poder guardar.`;
  }
  return '';
}

export const armarRenglones = (lista) =>
  lista.map((r) => ({ insumoId: r.insumoId, cantidad: Number(r.cantidad), mermaPct: Number(r.mermaPct || 0) }));

// Para saber si hay cambios sin guardar
export const firma = (lista) => JSON.stringify(armarRenglones(lista));

// Costo solo para mostrar: misma fórmula que el servidor (shared/calculos/costeo.js). Lo que aún no es válido se ignora.
export function costoEnPantalla(lista, insumosPorId) {
  const validos = lista.filter((r) => Number(r.cantidad) > 0 && Number(r.mermaPct || 0) >= 0 && Number(r.mermaPct || 0) <= 100);
  const calc = costoReceta(
    validos.map((r) => ({
      cantidad: Number(r.cantidad),
      mermaPct: Number(r.mermaPct || 0),
      costoUnitario: insumosPorId.get(r.insumoId)?.costo ?? null,
    }))
  );
  return { total: calc.total, incompleta: calc.incompleta, porClave: new Map(validos.map((r, i) => [r._k, calc.lineas[i]])) };
}