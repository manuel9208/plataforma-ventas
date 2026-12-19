import { costoPorUnidadBase } from '@plataforma/calculos';

const r4 = (v) => Math.round(Number(v) * 10000) / 10000;

export const nuevaOperacion = () => crypto.randomUUID();
export const unidadDe = (unidades, clave) => unidades.find((u) => u.clave === clave);
export const nombreUnidad = (unidades, clave) => unidadDe(unidades, clave)?.nombre ?? clave;
export const numero = (v) => Number(v ?? 0).toLocaleString(undefined, { maximumFractionDigits: 2 });

// Solo para mostrar: "1 galón de 3.785 l" = 3785 ml (el servidor vuelve a calcular)
export function contenidoEnBase(unidades, clave, cantidad) {
  const u = unidadDe(unidades, clave);
  const q = Number(cantidad);
  if (!u || !(q > 0)) return null;
  return r4(q * Number(u.factor ?? 1));
}

export const contenidoDe = (insumo, unidades) =>
  Number(insumo.presentacion?.contenidoBase) ||
  contenidoEnBase(unidades, insumo.presentacion?.unidad, insumo.presentacion?.cantidad) ||
  1;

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

export const presentacionTexto = (insumo, unidades) => {
  const p = insumo.presentacion;
  if (!p?.nombre) return '';
  return `${p.nombre} de ${numero(p.cantidad)} ${nombreUnidad(unidades, p.unidad).toLowerCase()}`;
};

// "7,570 ml" y "2 Galón"
export function existenciaTexto(insumo, unidades) {
  const c = contenidoDe(insumo, unidades);
  const ex = Number(insumo.existencia ?? 0);
  return {
    principal: `${numero(ex)} ${insumo.unidad}`,
    equivalente: c > 1 && insumo.presentacion?.nombre ? `= ${numero(ex / c)} × ${insumo.presentacion.nombre}` : '',
  };
}

export const fechaLocal = (iso, zona) => {
  try {
    return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: zona || undefined }).format(new Date(iso));
  } catch {
    return new Date(iso).toLocaleString();
  }
};

export function estadoInicial(insumo, unidades) {
  if (insumo) {
    const p = insumo.presentacion ?? {};
    const c = contenidoDe(insumo, unidades);
    return {
      nombre: insumo.nombre,
      codigo: insumo.codigo ?? '',
      descripcion: insumo.descripcion ?? '',
      presNombre: p.nombre ?? '',
      presUnidad: p.unidad ?? unidades[0]?.clave ?? '',
      presCantidad: p.cantidad == null ? '' : String(p.cantidad),
      presPrecio: p.precio == null ? '' : String(p.precio),
      precioTocado: false,
      stockMinimo: String(r4(Number(insumo.stockMinimo ?? 0) / c)),
      existenciaInicial: '',
    };
  }
  return {
    nombre: '', codigo: '', descripcion: '',
    presNombre: '', presUnidad: unidades[0]?.clave ?? '', presCantidad: '', presPrecio: '', precioTocado: false,
    stockMinimo: '0', existenciaInicial: '',
  };
}

// Primer problema encontrado o '' (el servidor revisa todo de nuevo)
export function revisar(f) {
  if (!f.nombre.trim()) return 'Escribe el nombre del insumo';
  if (!f.presNombre.trim()) return 'Escribe en qué lo compras (galón, bolsa, caja…)';
  if (!(Number(f.presCantidad) > 0)) return 'Escribe cuánto trae cada presentación';
  if (f.presPrecio !== '' && !(Number(f.presPrecio) >= 0)) return 'El precio no es válido';
  if (!(Number(f.stockMinimo || 0) >= 0)) return 'El mínimo no es válido';
  if (f.existenciaInicial !== '' && !(Number(f.existenciaInicial) >= 0)) return 'La existencia inicial no es válida';
  return '';
}

export function armarDatos(f, { editando, unidades }) {
  const contenido = contenidoEnBase(unidades, f.presUnidad, f.presCantidad) ?? 1;
  const datos = {
    nombre: f.nombre.trim(),
    presentacion: { nombre: f.presNombre.trim(), unidad: f.presUnidad, cantidad: Number(f.presCantidad) },
    stockMinimo: r4(Number(f.stockMinimo || 0) * contenido), // se guarda en ml / g / pz
  };
  // El precio solo viaja si la persona lo cambió (así el costo promedio no se altera al editar otra cosa)
  if (f.precioTocado) datos.presentacion.precio = f.presPrecio === '' ? null : Number(f.presPrecio);
  for (const [clave, valor] of [['codigo', f.codigo.trim()], ['descripcion', f.descripcion.trim()]]) {
    if (valor) datos[clave] = valor;
    else if (editando) datos[clave] = null;
  }
  return datos;
}