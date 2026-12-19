import { pool, conTransaccion } from '../config/db.js';
import { ErrorHttp } from '../utils/errores.js';
import { registrarBitacora } from '../utils/bitacora.js';
import * as repo from '../repositories/recetas.repository.js';
import { receta as serializar } from '../serializers/recetas.serializer.js';

// El AdminGlobal firma con admin_global_id; los demás con usuario_id
const quien = (actor) => (actor.esGlobal ? { usuarioId: null, adminGlobalId: actor.adminGlobalId } : { usuarioId: actor.id, adminGlobalId: null });

function puedeAcceder(actor, sucursalId) {
  if (!actor.sucursales.includes(sucursalId)) throw new ErrorHttp(403, 'No tienes acceso a esa sucursal');
}

// Solo los datos que corresponden a cada tipo de receta (lo demás se ignora)
const lugarDe = (d) => ({
  origen: d.origen,
  sucursalId: d.sucursalId,
  productoId: d.origen === 'producto' ? d.productoId : null,
  servicioId: d.origen === 'servicio' ? d.servicioId : null,
  extraId: d.origen === 'extra' ? d.extraId : null,
  tipoArticuloId: d.origen === 'producto' ? null : d.tipoArticuloId ?? null,
});

async function exigirLugar(db, e, lugar) {
  const d = await repo.describir(db, e, lugar);
  if (!d) throw new ErrorHttp(404, 'Ese producto, servicio o extra no existe o no se ofrece con ese tipo de artículo');
  return d;
}

export async function ver(actor, q) {
  puedeAcceder(actor, q.sucursalId);
  const e = actor.empresaId;
  const lugar = lugarDe(q);
  const d = await exigirLugar(pool, e, lugar);
  return serializar({ lugar, ...d, filas: await repo.recetaExacta(pool, e, lugar) });
}

// Reemplaza la receta completa. Lista vacía = se borra.
export async function guardar(actor, datos, ip) {
  puedeAcceder(actor, datos.sucursalId);
  const e = actor.empresaId;
  const lugar = lugarDe(datos);
  const { renglones } = datos;

  try {
    return await conTransaccion(async (db) => {
      const d = await exigirLugar(db, e, lugar);
      if (renglones.length && (await repo.contarInsumosActivos(db, e, renglones.map((r) => r.insumoId))) !== renglones.length) {
        throw new ErrorHttp(409, 'Uno de los insumos no existe o está dado de baja');
      }
      await repo.bloquear(db, e, lugar.origen, [lugar.sucursalId]);
      const antes = await repo.recetaExacta(db, e, lugar);
      await repo.borrarReceta(db, e, lugar);
      await repo.insertarRenglones(db, e, lugar, renglones, quien(actor).usuarioId);

      await registrarBitacora(db, {
        empresaId: e,
        sucursalId: lugar.sucursalId,
        ...quien(actor),
        accion: 'receta.guardar',
        entidad: 'receta',
        antes: { lugar, renglones: antes.map((f) => ({ insumoId: Number(f.insumo_id), cantidad: Number(f.cantidad), mermaPct: Number(f.merma_pct) })) },
        despues: { lugar, renglones },
        ip,
      });
      return serializar({ lugar, ...d, filas: await repo.recetaExacta(db, e, lugar) });
    });
  } catch (err) {
    if (err.code === '23505') throw new ErrorHttp(409, 'La receta cambió mientras se guardaba. Vuelve a intentarlo.');
    throw err;
  }
}

// Replica de una sucursal a una o varias. Solo copia insumos activos. Cada sucursal puede tener su propia receta.
export async function replicar(actor, datos, ip) {
  const e = actor.empresaId;
  const todas = [datos.origenSucursalId, ...datos.destinoIds];
  todas.forEach((s) => puedeAcceder(actor, s));
  const lugar = lugarDe({ ...datos, sucursalId: datos.origenSucursalId });
  const filtro = datos.alcance === 'una' ? lugar : null;

  return conTransaccion(async (db) => {
    const sucursales = new Map((await repo.listarSucursales(db, e, todas)).map((s) => [Number(s.id), s.nombre]));
    if (sucursales.size !== new Set(todas).size) throw new ErrorHttp(409, 'Una de las sucursales no existe o está dada de baja');

    await repo.bloquear(db, e, datos.origen, todas);
    if (filtro) {
      await exigirLugar(db, e, lugar);
      if (!(await repo.recetaExacta(db, e, lugar)).length) throw new ErrorHttp(409, 'La receta de origen está vacía');
    }

    const total = await repo.contarRecetasOrigen(db, e, datos.origen, datos.origenSucursalId, filtro);
    if (!total) throw new ErrorHttp(409, 'No hay recetas con insumos activos para replicar');

    const resultados = [];
    for (const destinoId of [...datos.destinoIds].sort((a, b) => a - b)) {
      if (datos.modo === 'reemplazar') await repo.borrarReemplazadas(db, e, datos.origen, datos.origenSucursalId, destinoId, filtro);
      const copiadas = await repo.copiarRecetas(db, e, datos.origen, datos.origenSucursalId, destinoId, filtro, quien(actor).usuarioId);
      resultados.push({ sucursalId: destinoId, nombre: sucursales.get(destinoId), copiadas, omitidas: total - copiadas });
    }

    await registrarBitacora(db, {
      empresaId: e,
      sucursalId: datos.origenSucursalId,
      ...quien(actor),
      accion: 'receta.replicar',
      entidad: 'receta',
      antes: null,
      despues: { origen: datos.origen, alcance: datos.alcance, modo: datos.modo, lugar, origenSucursalId: datos.origenSucursalId, resultados },
      ip,
    });
    return { resultados };
  });
}

// Lo que la pantalla necesita para elegir sucursal, producto / servicio / extra, tipo de artículo e insumos
export async function opciones(actor) {
  const e = actor.empresaId;
  const [sucursales, productos, filas, extras, tiposArticulo, insumos] = await Promise.all([
    repo.listarSucursales(pool, e, actor.sucursales),
    repo.listarProductos(pool, e),
    repo.listarServiciosConTipos(pool, e),
    repo.listarExtras(pool, e),
    repo.listarTiposArticulo(pool, e),
    repo.listarInsumos(pool, e),
  ]);
  const servicios = [];
  for (const f of filas) {
    let s = servicios.find((x) => x.id === Number(f.servicio_id));
    if (!s) servicios.push((s = { id: Number(f.servicio_id), nombre: f.servicio, tipos: [] }));
    s.tipos.push({ id: Number(f.tipo_articulo_id), nombre: f.tipo });
  }
  return {
    sucursales,
    productos: productos.map((p) => ({ id: Number(p.id), nombre: p.nombre })),
    servicios,
    extras: extras.map((x) => ({ id: Number(x.id), nombre: x.nombre })),
    tiposArticulo: tiposArticulo.map((t) => ({ id: Number(t.id), nombre: t.nombre })),
    insumos: insumos.map((i) => ({
      id: Number(i.id),
      nombre: i.nombre,
      unidad: i.unidad_medida,
      costo: i.costo == null ? null : Number(i.costo),
    })),
  };
}