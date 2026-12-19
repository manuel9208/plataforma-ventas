// Estado y validación del formulario de insumo
export function estadoInicial(insumo, unidades) {
  if (insumo) {
    const p = insumo.presentacion ?? {};
    return {
      nombre: insumo.nombre,
      codigo: insumo.codigo ?? '',
      descripcion: insumo.descripcion ?? '',
      presNombre: p.nombre ?? '',
      presUnidad: p.unidad ?? unidades.find((u) => u.base === insumo.unidad)?.clave ?? '',
      presCantidad: p.cantidad == null ? '' : String(p.cantidad),
      presPrecio: p.precio == null ? '' : String(p.precio),
      precioTocado: false,
    };
  }
  return { nombre: '', codigo: '', descripcion: '', presNombre: '', presUnidad: unidades[0]?.clave ?? '', presCantidad: '', presPrecio: '', precioTocado: false };
}

// Primer problema encontrado o '' (el servidor revisa todo de nuevo)
export function revisar(f) {
  if (f.nombre.trim().length < 2) return 'Escribe el nombre del insumo';
  if (!f.presNombre.trim()) return 'Escribe en qué lo compras (galón, bolsa, caja…)';
  if (!(Number(f.presCantidad) > 0)) return 'Escribe cuánto trae cada presentación';
  if (f.presPrecio !== '') {
    const p = Number(f.presPrecio);
    if (!(p >= 0) || Math.abs(p * 100 - Math.round(p * 100)) > 1e-6) return 'El precio no es válido (máximo 2 decimales)';
  }
  return '';
}

export function armarDatos(f, { editando, puedeVerCostos }) {
  const datos = {
    nombre: f.nombre.trim(),
    presentacion: { nombre: f.presNombre.trim(), unidad: f.presUnidad, cantidad: Number(f.presCantidad) },
  };
  // El precio solo viaja si la persona lo escribió o cambió (así el costo promedio no se altera al editar otra cosa)
  if (puedeVerCostos && f.precioTocado) datos.presentacion.precio = f.presPrecio === '' ? null : Number(f.presPrecio);
  for (const [clave, valor] of [['codigo', f.codigo.trim()], ['descripcion', f.descripcion.trim()]]) {
    if (valor) datos[clave] = valor;
    else if (editando) datos[clave] = null;
  }
  return datos;
}