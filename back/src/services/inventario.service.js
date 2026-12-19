import {
  NOMBRES_MOVIMIENTO, TIPOS_CON_MOTIVO, TIPOS_MANUALES, UNIDADES_INSUMO,
  aBase, aplicarMovimiento, cantidadConSigno, consumoDeReceta, contenidoBase, costoPorUnidadBase, costoPromedioPonderado,
  diferenciaConteo, esEntrada, textoCantidad, unidadInsumo,
} from '@plataforma/calculos';
import { pool, conTransaccion } from '../config/db.js';
import { ErrorHttp } from '../utils/errores.js';
import { tienePermiso } from '../utils/permisos.js';
import { moduloActivo } from '../utils/modulos.js';
import { registrarBitacora } from '../utils/bitacora.js';
import * as repo from '../repositories/inventario.repository.js';
import { listarSucursalesPorIds } from '../repositories/usuarios.repository.js';
import * as ser from '../serializers/inventario.serializer.js';

const verCostos = (actor) => tienePermiso(actor.permisos, 'costos.ver');
// El AdminGlobal firma con admin_global_id; los demás con usuario_id (la tabla exige uno de los dos)
const quien = (actor) => (actor.esGlobal ? { usuarioId: null, adminGlobalId: actor.adminGlobalId } : { usuarioId: actor.id, adminGlobalId: null });
const porInsumo = (a, b) => Number(a.insumo_id ?? a.insumoId) - Number(b.insumo_id ?? b.insumoId);

// El AdminGlobal no tiene candados comerciales
async function exigirModulo(actor) {
  if (actor.esGlobal) return;
  if (!(await moduloActivo(actor.empresaId, 'inventario'))) throw new ErrorHttp(403, 'Este módulo no está activo en tu plan');
}

function exigirSucursal(actor, sucursalId) {
  if (!actor.sucursales.includes(sucursalId)) throw new ErrorHttp(403, 'No tienes acceso a esa sucursal');
}

// ---------- Unidades ----------
// 1 garrafa de 4 l = 4000 ml
const contenidoDe = (i) =>
  i.presentacion_cantidad != null && i.presentacion_unidad ? contenidoBase(i.presentacion_cantidad, i.presentacion_unidad) : null;

// Cantidad que escribió la persona -> unidad base (ml, g o pz)
function aCantidadBase(i, cantidad, enPresentaciones) {
  let q = cantidad;
  if (enPresentaciones) {
    const c = contenidoDe(i);
    if (!c) throw new ErrorHttp(400, `"${i.nombre}" no tiene presentación de compra`);
    q = aBase(cantidad, c);
  }
  if (i.unidad === 'pz' && !Number.isInteger(q)) throw new ErrorHttp(400, `"${i.nombre}" solo se mueve en piezas enteras`);
  return q;
}

// Costo que escribió la persona (por presentación o por unidad base) -> costo por unidad base
function costoABase(i, costo, enPresentaciones) {
  try {
    return costoPorUnidadBase(costo, enPresentaciones ? contenidoDe(i) : 1);
  } catch (err) {
    throw new ErrorHttp(400, err.message);
  }
}

// ---------- El único lugar que cambia una existencia ----------
// m: { sucursalId, insumoId, nombre, tipo, cantidad (con signo), clave, sinNegativos, costoUnitario, motivo, ventaId, partidaId, ajusteId, usuarioId, adminGlobalId }
async function mover(db, empresaId, m) {
  const actual = await repo.bloquearExistencia(db, empresaId, m.sucursalId, m.insumoId);
  const r = aplicarMovimiento(actual, m.cantidad);
  if (m.sinNegativos && r.nueva < 0) throw new ErrorHttp(409, `No hay suficiente "${m.nombre}": quedan ${r.anterior}`);

  const id = await repo.insertarMovimiento(db, empresaId, {
    ...m,
    cantidad: textoCantidad(r.cantidad),
    anterior: textoCantidad(r.anterior),
    nueva: textoCantidad(r.nueva),
  });
  if (!id) return { insumoId: Number(m.insumoId), nombre: m.nombre, movido: false };
  await repo.guardarExistencia(db, empresaId, m.sucursalId, m.insumoId, textoCantidad(r.nueva));
  return { insumoId: Number(m.insumoId), nombre: m.nombre, movido: true, anterior: r.anterior, nueva: r.nueva };
}

async function cargarInsumos(db, e, ids) {
  const porId = new Map((await repo.insumosPorIds(db, e, ids)).map((f) => [Number(f.id), f]));
  for (const id of ids) {
    const i = porId.get(id);
    if (!i) throw new ErrorHttp(404, 'Uno de los insumos no existe');
    if (!i.activo) throw new ErrorHttp(409, `"${i.nombre}" está dado de baja`);
  }
  return porId;
}

// ---------- Uso interno (ventas, cancelaciones, servicios) ----------
// Al cobrar: descuenta los insumos que gastan los productos de la venta. Nunca bloquea.
// Sirve también para lo agregado a una nota (solo toma lo pendiente).
export async function descontarVenta(db, { empresaId, sucursalId, ventaId, actor }) {
  if (!(await moduloActivo(empresaId, 'inventario'))) return [];
  const filas = (await repo.partidasPorDescontar(db, empresaId, ventaId, sucursalId)).sort(porInsumo);
  const hechos = [];
  for (const f of filas) {
    const cantidad = consumoDeReceta(Number(f.cantidad) * Number(f.cantidad_base), f.merma_pct);
    if (!(cantidad > 0)) continue;
    hechos.push(
      await mover(db, empresaId, {
        sucursalId, insumoId: f.insumo_id, nombre: f.nombre, tipo: 'venta',
        cantidad: cantidadConSigno('venta', cantidad), costoUnitario: f.costo_promedio,
        ventaId, partidaId: f.partida_id, clave: `venta:${f.partida_id}:${f.insumo_id}`, ...quien(actor),
      })
    );
  }
  return hechos;
}

// Cancelación o devolución de productos: regresa lo que salió del Kardex, a la sucursal donde salió.
// lineas: [{ partidaId, cantidad }] en la unidad de la partida; cantidad null = todo lo que falta por regresar.
export async function reingresar(db, { empresaId, ventaId, ajusteId, tipo, lineas, actor }) {
  if (!['devolucion_venta', 'reingreso_cancelacion'].includes(tipo)) throw new Error('Tipo de reingreso inválido');
  const filas = await repo.movimientosParaReingreso(db, empresaId, ventaId, lineas.map((l) => l.partidaId));
  const pedido = new Map(lineas.map((l) => [l.partidaId, l.cantidad]));
  const hechos = [];
  for (const f of [...filas].sort(porInsumo)) {
    const restante = Number(f.descontado) - Number(f.reingresado);
    if (!(restante > 0)) continue;
    const pedida = pedido.get(f.partida_id);
    let cantidad = restante;
    if (pedida != null) {
      const fraccion = aBase(pedida, f.factor ?? 1) / Number(f.cantidad_base);
      cantidad = Math.min(restante, Number(f.descontado) * fraccion);
    }
    cantidad = aBase(cantidad, 1);
    if (!(cantidad > 0)) continue;
    hechos.push(
      await mover(db, empresaId, {
        sucursalId: f.sucursal_id, insumoId: f.insumo_id, nombre: f.nombre, tipo,
        cantidad: cantidadConSigno(tipo, cantidad), costoUnitario: f.costo_promedio,
        ventaId, partidaId: f.partida_id, ajusteId, clave: `reing:${ajusteId}:${f.partida_id}:${f.insumo_id}`, ...quien(actor),
      })
    );
  }
  return hechos;
}

// Servicio en "Listo": descuenta lo que gasta su receta y la de sus extras. Nunca bloquea (el trabajo ya se hizo).
// La clave lleva un contador: si regresa a En espera y vuelve a Listo, descuenta otra vez.
export async function consumirServicios(db, { empresaId, sucursalId, ventaId, partidaIds, actor }) {
  if (!partidaIds.length || !(await moduloActivo(empresaId, 'inventario'))) return [];
  const filas = await repo.consumoDeServicios(db, empresaId, sucursalId, partidaIds);
  const netos = new Map((await repo.consumoNeto(db, empresaId, partidaIds)).map((n) => [`${n.partida_id}|${n.insumo_id}`, n]));

  // Si el servicio y un extra usan el mismo insumo, se suman en un solo movimiento
  const juntos = new Map();
  for (const f of filas) {
    const k = `${f.partida_id}|${f.insumo_id}`;
    const x = juntos.get(k) ?? { ...f, total: 0 };
    x.total += consumoDeReceta(f.cantidad, f.merma_pct);
    juntos.set(k, x);
  }

  const hechos = [];
  for (const [k, f] of [...juntos].sort((a, b) => porInsumo(a[1], b[1]))) {
    const neto = netos.get(k);
    if (neto && Number(neto.consumos) > Number(neto.regresos)) continue; // ya descontado y sin regresar
    const cantidad = aBase(f.total, 1);
    if (!(cantidad > 0)) continue;
    const vuelta = Number(neto?.consumos ?? 0) + 1;
    hechos.push(
      await mover(db, empresaId, {
        sucursalId, insumoId: f.insumo_id, nombre: f.nombre, tipo: 'consumo_servicio',
        cantidad: cantidadConSigno('consumo_servicio', cantidad), costoUnitario: f.costo_promedio,
        ventaId, partidaId: f.partida_id, clave: `consumo:${f.partida_id}:${f.insumo_id}:${vuelta}`, ...quien(actor),
      })
    );
  }
  return hechos;
}

// Servicio que regresa de "Listo" a "En espera": devuelve lo que se había descontado
export async function regresarServicios(db, { empresaId, ventaId, partidaIds, actor }) {
  if (!partidaIds.length) return [];
  const netos = (await repo.consumoNeto(db, empresaId, partidaIds)).sort(porInsumo);
  const hechos = [];
  for (const n of netos) {
    if (!(Number(n.consumos) > Number(n.regresos))) continue;
    const cantidad = aBase(Number(n.consumido) - Number(n.regresado), 1);
    if (!(cantidad > 0)) continue;
    hechos.push(
      await mover(db, empresaId, {
        sucursalId: n.sucursal_id, insumoId: n.insumo_id, nombre: n.nombre, tipo: 'ajuste_entrada',
        cantidad: cantidadConSigno('ajuste_entrada', cantidad), costoUnitario: n.costo_promedio,
        motivo: 'Regresó a En espera', ventaId, partidaId: n.partida_id,
        clave: `regreso:${n.partida_id}:${n.insumo_id}:${Number(n.regresos) + 1}`, ...quien(actor),
      })
    );
  }
  return hechos;
}

// ---------- Pantalla ----------
export async function opciones(actor) {
  await exigirModulo(actor);
  return {
    sucursales: await listarSucursalesPorIds(pool, actor.empresaId, actor.sucursales),
    unidades: UNIDADES_INSUMO.map(({ clave, nombre, abreviatura, familia, base, factor }) => ({ clave, nombre, abreviatura, familia, base, factor })),
    tipos: TIPOS_MANUALES.map((id) => ({ id, nombre: NOMBRES_MOVIMIENTO[id], entrada: esEntrada(id), pideMotivo: TIPOS_CON_MOTIVO.includes(id) })),
    puedeVerCostos: verCostos(actor),
    puedeMover: tienePermiso(actor.permisos, 'inventario.mover'),
    puedeTraspasar: tienePermiso(actor.permisos, 'inventario.traspasar'),
  };
}

// ---------- Catálogo de insumos (de la empresa) ----------
export async function listarInsumos(actor, q) {
  await exigirModulo(actor);
  const { filas, total } = await repo.listarInsumos(pool, actor.empresaId, q);
  const ver = verCostos(actor);
  return { datos: filas.map((f) => ser.insumo(f, { verCostos: ver })), total, pagina: q.pagina, limite: q.limite };
}

function traducirDuplicado(err) {
  if (err.code === '23505' && err.constraint === 'uq_insumos_nombre') return new ErrorHttp(409, 'Ya existe un insumo activo con ese nombre');
  if (err.code === '23505' && err.constraint === 'uq_insumos_codigo') return new ErrorHttp(409, 'Ya existe un insumo con ese código');
  return err;
}

export async function crearInsumo(actor, datos, ip) {
  await exigirModulo(actor);
  const e = actor.empresaId;
  const p = datos.presentacion;
  if (p.precio != null && !verCostos(actor)) throw new ErrorHttp(403, 'No tienes permiso para registrar costos');
  const base = unidadInsumo(p.unidad).base;
  const costo = p.precio != null ? costoPorUnidadBase(p.precio, contenidoBase(p.cantidad, p.unidad)) : 0;

  try {
    return await conTransaccion(async (db) => {
      const f = await repo.insertarInsumo(db, e, { ...datos, base, costo, usuarioId: quien(actor).usuarioId });
      await registrarBitacora(db, {
        empresaId: e, sucursalId: null, ...quien(actor), accion: 'insumo.crear', entidad: 'insumo',
        antes: null, despues: { insumoId: Number(f.id), nombre: f.nombre, unidad: base, presentacion: { ...p, precio: undefined } }, ip,
      });
      return ser.insumo(f, { verCostos: verCostos(actor) });
    });
  } catch (err) {
    throw traducirDuplicado(err);
  }
}

export async function actualizarInsumo(actor, insumoId, datos, ip) {
  await exigirModulo(actor);
  const e = actor.empresaId;
  try {
    return await conTransaccion(async (db) => {
      const actual = await repo.buscarInsumo(db, e, insumoId, true);
      if (!actual) throw new ErrorHttp(404, 'Insumo no encontrado');

      const cambios = {};
      if (datos.nombre !== undefined) cambios.nombre = datos.nombre;
      if (datos.codigo !== undefined) cambios.codigo = datos.codigo;
      if (datos.descripcion !== undefined) cambios.descripcion = datos.descripcion;

      if (datos.presentacion) {
        const p = datos.presentacion;
        // La existencia y las recetas ya están en esa unidad base: no se cambia de familia (ml / g / pz)
        if (unidadInsumo(p.unidad).base !== actual.unidad) {
          throw new ErrorHttp(409, `Este insumo se cuenta en ${actual.unidad}: la presentación debe ser de la misma familia`);
        }
        cambios.presentacion_nombre = p.nombre;
        cambios.presentacion_unidad = p.unidad;
        cambios.presentacion_cantidad = p.cantidad;
        if (p.precio !== undefined) {
          if (!verCostos(actor)) throw new ErrorHttp(403, 'No tienes permiso para cambiar costos');
          cambios.presentacion_precio = p.precio;
          if (p.precio !== null) {
            const c = costoPorUnidadBase(p.precio, contenidoBase(p.cantidad, p.unidad));
            cambios.costo_ultimo = c;
            cambios.costo_promedio = c;
          }
        }
      }

      if (datos.activo === false) {
        if (!datos.motivoBaja) throw new ErrorHttp(400, 'Escribe el motivo de la baja');
        Object.assign(cambios, { activo: false, baja_motivo: datos.motivoBaja, baja_por: quien(actor).usuarioId, baja_en: new Date() });
      } else if (datos.activo === true) {
        Object.assign(cambios, { activo: true, baja_motivo: null, baja_por: null, baja_en: null });
      }

      const f = await repo.actualizarInsumo(db, e, insumoId, cambios, quien(actor).usuarioId);
      await registrarBitacora(db, {
        empresaId: e, sucursalId: null, ...quien(actor), accion: 'insumo.editar', entidad: 'insumo',
        antes: { insumoId, nombre: actual.nombre, activo: actual.activo },
        despues: { insumoId, campos: Object.keys(cambios).filter((c) => !c.startsWith('costo') && c !== 'presentacion_precio') }, ip,
      });
      return ser.insumo(f, { verCostos: verCostos(actor) });
    });
  } catch (err) {
    throw traducirDuplicado(err);
  }
}

// ---------- Existencias por sucursal ----------
export async function existencias(actor, q) {
  await exigirModulo(actor);
  exigirSucursal(actor, q.sucursalId);
  const [lista, cont] = await Promise.all([
    repo.listarExistencias(pool, actor.empresaId, q.sucursalId, q),
    repo.contadores(pool, actor.empresaId, q.sucursalId),
  ]);
  const ver = verCostos(actor);
  return {
    datos: lista.filas.map((f) => ser.existencia(f, { verCostos: ver })),
    total: lista.total,
    pagina: q.pagina,
    limite: q.limite,
    resumen: ser.resumen(cont, { verCostos: ver }),
  };
}

// Mínimo y máximo: solo de esa sucursal
export async function guardarLimites(actor, { insumoId }, datos, ip) {
  await exigirModulo(actor);
  exigirSucursal(actor, datos.sucursalId);
  const e = actor.empresaId;
  return conTransaccion(async (db) => {
    const i = (await cargarInsumos(db, e, [insumoId])).get(insumoId);
    const minimo = aCantidadBase(i, datos.stockMinimo, datos.enPresentaciones);
    const maximo = datos.stockMaximo == null ? null : aCantidadBase(i, datos.stockMaximo, datos.enPresentaciones);
    if (maximo !== null && maximo < minimo) throw new ErrorHttp(400, 'El máximo no puede ser menor al mínimo');
    await repo.guardarLimites(db, e, datos.sucursalId, insumoId, textoCantidad(minimo), maximo === null ? null : textoCantidad(maximo));
    await registrarBitacora(db, {
      empresaId: e, sucursalId: datos.sucursalId, ...quien(actor), accion: 'inventario.limites', entidad: 'inventario',
      antes: null, despues: { insumoId, stockMinimo: minimo, stockMaximo: maximo }, ip,
    });
    return { insumoId, sucursalId: datos.sucursalId, stockMinimo: minimo, stockMaximo: maximo };
  });
}

export async function movimientos(actor, q) {
  await exigirModulo(actor);
  exigirSucursal(actor, q.sucursalId);
  const { filas, total } = await repo.listarMovimientos(pool, actor.empresaId, q.sucursalId, q);
  const ver = verCostos(actor);
  return { datos: filas.map((f) => ser.movimiento(f, { verCostos: ver })), total, pagina: q.pagina, limite: q.limite };
}

const bitacora = (db, actor, sucursalId, accion, id, despues, ip) =>
  registrarBitacora(db, {
    empresaId: actor.empresaId, sucursalId, ...quien(actor),
    accion, entidad: 'inventario', entidadUuid: id, antes: null, despues, ip,
  });

// Entradas y salidas a mano: inventario inicial, compra, ajustes y merma
export async function registrar(actor, datos, ip) {
  const e = actor.empresaId;
  await exigirModulo(actor);
  exigirSucursal(actor, datos.sucursalId);
  if (TIPOS_CON_MOTIVO.includes(datos.tipo) && !datos.motivo) throw new ErrorHttp(400, 'Escribe el motivo');
  const conCosto = datos.lineas.some((l) => l.costo != null);
  if (conCosto && datos.tipo !== 'compra') throw new ErrorHttp(400, 'Solo las compras llevan costo');
  if (conCosto && !verCostos(actor)) throw new ErrorHttp(403, 'No tienes permiso para registrar costos');

  const clave = (insumoId) => `mov:${datos.id}:${insumoId}`;
  if ((await repo.clavesRegistradas(pool, e, datos.lineas.map((l) => clave(l.insumoId)))) > 0) return { repetido: true, movimientos: [] };

  return conTransaccion(async (db) => {
    const ids = datos.lineas.map((l) => l.insumoId);
    const insumos = await cargarInsumos(db, e, ids);

    if (datos.tipo === 'inventario_inicial') {
      const ya = await repo.conMovimientos(db, e, datos.sucursalId, ids);
      if (ya.length) throw new ErrorHttp(409, `"${insumos.get(ya[0]).nombre}" ya tiene movimientos. Usa "Conteo" para corregir.`);
    }

    const lineas = datos.lineas.map((l) => {
      const i = insumos.get(l.insumoId);
      return {
        insumoId: l.insumoId,
        i,
        cantidad: aCantidadBase(i, l.cantidad, l.enPresentaciones),
        costo: l.costo != null ? costoABase(i, l.costo, l.enPresentaciones) : null,
      };
    });

    const resultado = [];
    for (const l of lineas.sort(porInsumo)) {
      const hecho = await mover(db, e, {
        sucursalId: datos.sucursalId, insumoId: l.insumoId, nombre: l.i.nombre, tipo: datos.tipo,
        cantidad: cantidadConSigno(datos.tipo, l.cantidad), costoUnitario: l.costo ?? l.i.costo_promedio,
        motivo: datos.motivo ?? null, clave: clave(l.insumoId), sinNegativos: !esEntrada(datos.tipo), ...quien(actor),
      });
      // Compra con costo: último costo y promedio ponderado (con la existencia de todas las sucursales antes de la compra)
      if (hecho.movido && l.costo != null) {
        const antes = (await repo.existenciaTotal(db, e, l.insumoId)) - l.cantidad;
        const promedio = costoPromedioPonderado({ existencia: antes, costoPromedio: l.i.costo_promedio, cantidad: l.cantidad, costo: l.costo });
        await repo.actualizarCostos(db, e, l.insumoId, { ultimo: l.costo, promedio, usuarioId: quien(actor).usuarioId });
      }
      resultado.push(hecho);
    }

    await bitacora(db, actor, datos.sucursalId, 'inventario.movimiento', datos.id, {
      tipo: datos.tipo, motivo: datos.motivo ?? null,
      lineas: lineas.map((l) => ({ insumoId: l.insumoId, cantidad: l.cantidad, costo: l.costo })),
    }, ip);
    return { repetido: false, movimientos: resultado };
  });
}

// Conteo físico: deja cada existencia igual a lo contado
export async function contar(actor, datos, ip) {
  const e = actor.empresaId;
  await exigirModulo(actor);
  exigirSucursal(actor, datos.sucursalId);
  const clave = (insumoId) => `conteo:${datos.id}:${insumoId}`;
  if ((await repo.clavesRegistradas(pool, e, datos.lineas.map((l) => clave(l.insumoId)))) > 0) return { repetido: true, movimientos: [] };

  return conTransaccion(async (db) => {
    const insumos = await cargarInsumos(db, e, datos.lineas.map((l) => l.insumoId));
    const resultado = [];
    for (const l of [...datos.lineas].sort(porInsumo)) {
      const i = insumos.get(l.insumoId);
      const contado = aCantidadBase(i, l.contado, l.enPresentaciones);
      const actual = await repo.bloquearExistencia(db, e, datos.sucursalId, l.insumoId);
      const dif = diferenciaConteo(actual, contado);
      if (!dif) {
        resultado.push({ insumoId: l.insumoId, nombre: i.nombre, movido: false, anterior: actual, nueva: actual });
        continue;
      }
      resultado.push(
        await mover(db, e, {
          sucursalId: datos.sucursalId, insumoId: l.insumoId, nombre: i.nombre, tipo: dif.tipo,
          cantidad: cantidadConSigno(dif.tipo, dif.cantidad), costoUnitario: i.costo_promedio,
          motivo: datos.motivo ?? 'Conteo físico', clave: clave(l.insumoId), ...quien(actor),
        })
      );
    }
    await bitacora(db, actor, datos.sucursalId, 'inventario.conteo', datos.id, {
      motivo: datos.motivo ?? null, lineas: resultado.map((r) => ({ insumoId: r.insumoId, anterior: r.anterior, nueva: r.nueva })),
    }, ip);
    return { repetido: false, movimientos: resultado };
  });
}

// Traspaso entre sucursales: sale de una y entra a la otra en la misma operación
export async function traspasar(actor, datos, ip) {
  const e = actor.empresaId;
  await exigirModulo(actor);
  exigirSucursal(actor, datos.origenId);
  exigirSucursal(actor, datos.destinoId);
  const clave = (insumoId, lado) => `trasp:${datos.id}:${insumoId}:${lado}`;
  if ((await repo.clavesRegistradas(pool, e, datos.lineas.map((l) => clave(l.insumoId, 's')))) > 0) return { repetido: true, movimientos: [] };

  return conTransaccion(async (db) => {
    const insumos = await cargarInsumos(db, e, datos.lineas.map((l) => l.insumoId));
    // Siempre se bloquea primero la sucursal de id menor: dos traspasos cruzados no se traban
    const [primera, segunda] = [datos.origenId, datos.destinoId].sort((a, b) => a - b);

    const resultado = [];
    for (const l of [...datos.lineas].sort(porInsumo)) {
      const i = insumos.get(l.insumoId);
      const cantidad = aCantidadBase(i, l.cantidad, l.enPresentaciones);
      await repo.bloquearExistencia(db, e, primera, l.insumoId);
      await repo.bloquearExistencia(db, e, segunda, l.insumoId);
      const comun = { insumoId: l.insumoId, nombre: i.nombre, costoUnitario: i.costo_promedio, motivo: datos.motivo ?? null, ...quien(actor) };
      const sale = await mover(db, e, {
        ...comun, sucursalId: datos.origenId, tipo: 'traspaso_salida',
        cantidad: cantidadConSigno('traspaso_salida', cantidad), clave: clave(l.insumoId, 's'), sinNegativos: true,
      });
      const entra = await mover(db, e, {
        ...comun, sucursalId: datos.destinoId, tipo: 'traspaso_entrada',
        cantidad: cantidadConSigno('traspaso_entrada', cantidad), clave: clave(l.insumoId, 'e'),
      });
      resultado.push({ insumoId: l.insumoId, nombre: i.nombre, origen: sale, destino: entra });
    }
    await bitacora(db, actor, datos.origenId, 'inventario.traspaso', datos.id, {
      origenId: datos.origenId, destinoId: datos.destinoId, motivo: datos.motivo ?? null, lineas: datos.lineas,
    }, ip);
    return { repetido: false, movimientos: resultado };
  });
}