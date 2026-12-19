import { costoPorUnidadBase } from '@plataforma/calculos';

const r4 = (v) => Math.round(Number(v) * 10000) / 10000;

// Id de la operación: si la red falla y se reintenta, el servidor no la registra dos veces
export const nuevoId = () =>
  globalThis.crypto?.randomUUID?.() ??
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });

const formato = new Intl.NumberFormat('es', { maximumFractionDigits: 4 });
export const numero = (v) => formato.format(Number(v ?? 0));
export const formatearCantidad = (valor, unidad) => `${numero(valor)}${unidad ? ` ${unidad}` : ''}`;
export const conSigno = (valor) => {
  const n = Number(valor);
  return `${n > 0 ? '+' : ''}${numero(n)}`;
};

// Se muestra en la zona horaria de la sucursal (la manda el servidor)
export function formatearFecha(iso, zona) {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short', timeZone: zona || undefined }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString();
  }
}

const POR_SURTIR = { texto: 'Por surtir', clase: 'bg-amber-100 text-amber-800' };
const ESTADOS = {
  agotado: { texto: 'Agotado', clase: 'bg-red-100 text-red-700' },
  surtir: POR_SURTIR,
  ok: { texto: 'Suficiente', clase: 'bg-emerald-100 text-emerald-700' },
};
export const estadoVisual = (estado) => ESTADOS[estado] ?? ESTADOS.ok;

// ---------- Unidades ----------
export const esPieza = (unidad) => unidad === 'pz';
export const pasoDe = (unidad) => (esPieza(unidad) ? '1' : 'any');
export const unidadDe = (unidades, clave) => unidades.find((u) => u.clave === clave);

// Solo para mostrar: 3.785 l = 3785 ml (el servidor vuelve a calcular)
export function contenidoEnBase(unidades, clave, cantidad) {
  const u = unidadDe(unidades, clave);
  const q = Number(cantidad);
  if (!u || !(q > 0)) return null;
  return r4(q * Number(u.factor ?? 1));
}

export const textoPresentacion = (insumo, unidades) => {
  const p = insumo.presentacion;
  if (!p?.nombre) return '';
  const u = unidadDe(unidades, p.unidad);
  return `${p.nombre} de ${numero(p.cantidad)} ${u?.abreviatura ?? p.unidad}`;
};

// "7,570 ml" y "≈ 2 × Galón"
export function existenciaTexto(i) {
  return {
    principal: `${numero(i.existencia)} ${i.unidad}`,
    equivalente: i.enPresentaciones != null && i.presentacion ? `≈ ${numero(i.enPresentaciones)} × ${i.presentacion.nombre}` : '',
  };
}

// Costos chicos ($0.0661 por ml) con 4 decimales
export const costoFino = (n, moneda) =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency: moneda || 'MXN', maximumFractionDigits: 4 }).format(Number(n));

export function costoPorBase(precio, contenido) {
  if (precio === '' || precio == null || !contenido) return null;
  try {
    return costoPorUnidadBase(Number(precio), contenido);
  } catch {
    return null;
  }
}

// ---------- Renglones de los formularios ----------
// Renglón a partir de una existencia (lo que devuelve /inventario/existencias)
export const lineaDesde = (i) => ({
  insumoId: i.insumoId,
  nombre: i.nombre,
  unidad: i.unidad,
  existencia: Number(i.existencia),
  presentacion: i.presentacion ?? null,
  enPresentaciones: Boolean(i.presentacion), // si se compra por garrafa, empieza en garrafas
  cantidad: '',
  costo: '',
});

export const usaPresentacion = (l) => Boolean(l.enPresentaciones && l.presentacion);
export const medidaDe = (l) => (usaPresentacion(l) ? l.presentacion.nombre.toLowerCase() : l.unidad);
// Cantidad escrita -> unidad base (ml, g o pz)
export const baseDeLinea = (l) => r4(Number(l.cantidad) * (usaPresentacion(l) ? Number(l.presentacion.contenidoBase) : 1));

const maxDecimales = (n, d) => Math.abs(n * 10 ** d - Math.round(n * 10 ** d)) < 1e-6;

// Devuelve el primer problema encontrado, o '' si todo está bien (el servidor vuelve a revisar)
export function validarLineas(lineas, { permiteCero = false } = {}) {
  if (!lineas.length) return 'Agrega al menos un insumo';
  for (const l of lineas) {
    const q = Number(l.cantidad);
    if (l.cantidad === '' || !Number.isFinite(q) || (permiteCero ? q < 0 : q <= 0)) return `Escribe la cantidad de "${l.nombre}"`;
    if (!maxDecimales(q, 4)) return `"${l.nombre}": máximo 4 decimales`;
    if (esPieza(l.unidad) && !maxDecimales(baseDeLinea(l), 0)) return `"${l.nombre}" solo se mueve en piezas enteras`;
    if (l.costo !== '' && l.costo != null) {
      const c = Number(l.costo);
      if (!(c >= 0) || !maxDecimales(c, 2)) return `Revisa el costo de "${l.nombre}" (máximo 2 decimales)`;
    }
  }
  return '';
}