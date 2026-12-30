import { pool } from '../config/db.js';
import { ErrorHttp } from '../utils/errores.js';
import { descifrar } from '../utils/cifrado.js';
import * as repo from '../repositories/notificaciones.repository.js';
import { enviarMensajeTexto, iniciarConexionBaileys, desconectarBaileys } from './whatsappBaileys.service.js';
import { listarSucursalesPorIds } from '../repositories/usuarios.repository.js';
import * as turnosRepo from '../repositories/turnos.repository.js';

// Variables entre llaves simples: {cliente}. {pin} se sustituye hasta el momento de enviar.
export const PLANTILLAS_DEFECTO = {
  nota_recibida:
    'Hola *{cliente}*, recibimos tu nota *{folio}* en *{sucursal}*.\nSaldo pendiente: ${saldo}\nTu PIN de entrega: *{pin}*',
  articulo_listo:
    'Hola *{cliente}*, ya están listos estos artículos de tu nota *{folio}*:\n{articulos_listos}\nPuedes pasar a recogerlos a *{sucursal}*.',
  nota_entregada:
    '¡Gracias, *{cliente}*! Entregamos tu nota *{folio}*. ¡Te esperamos pronto!',
};

// ---------- Plantillas ----------
function formatearPlantilla(texto, variables = {}, { conPin = false } = {}) {
  let r = String(texto || '');
  if (!conPin) r = r.split('\n').filter((l) => !l.includes('{pin}')).join('\n');
  for (const [k, v] of Object.entries(variables)) {
    r = r.replaceAll(`{${k}}`, v === null || v === undefined ? '' : String(v));
  }
  r = r.replace(/\{(?!pin\})[a-z_]+\}/g, '');
  return r.replace(/\n{3,}/g, '\n\n').trim();
}

// Une los artículos listos que llegan mientras el mensaje está "agrupando"
function combinarVariables(previas = {}, nuevas = {}) {
  const r = { ...previas, ...nuevas };
  if (previas.articulos_listos && nuevas.articulos_listos) {
    const lineas = new Set([...previas.articulos_listos.split('\n'), ...nuevas.articulos_listos.split('\n')]);
    r.articulos_listos = [...lineas].join('\n');
  }
  return r;
}

// ---------- Registro del aviso en la cola ----------
async function registrarNotificacionEvento(db, d) {
  const filas = await repo.listarConfigEventos(db, d.empresaId, d.sucursalId);
  const cfg =
    filas.find((f) => f.evento === d.evento && f.sucursal_id === d.sucursalId) ??
    filas.find((f) => f.evento === d.evento && f.sucursal_id === null);
  if (cfg && !cfg.activo) return null;

  const plantilla = cfg?.plantilla || PLANTILLAS_DEFECTO[d.evento];
  if (!plantilla) return null;
  const minutos = cfg?.minutos_agrupacion ?? 15;
  const conPin = Boolean(d.pinCifrado);
  const despues = new Date(Date.now() + minutos * 60 * 1000);

  if (d.agrupar) {
    const previo = await repo.buscarAgrupando(db, d.empresaId, d.ventaId, d.evento);
    if (previo) {
      const metadata = combinarVariables(previo.metadata ?? {}, d.variables);
      await repo.actualizarMensajeEnCola(db, previo.id, {
        mensaje: formatearPlantilla(plantilla, metadata, { conPin }),
        metadata,
        enviar_despues_de: despues,
      });
      return previo.id;
    }
  }

  return repo.insertarMensaje(db, d.empresaId, {
    sucursalId: d.sucursalId,
    clienteId: d.clienteId,
    ventaId: d.ventaId,
    evento: d.evento,
    telefono: d.telefono,
    mensaje: formatearPlantilla(plantilla, d.variables, { conPin }),
    metadata: d.variables,
    pinCifrado: d.pinCifrado,
    estado: d.agrupar ? 'agrupando' : 'pendiente',
    enviarDespuesDe: d.agrupar ? despues : new Date(),
  });
}

// Nunca rompe la operación principal: usa SAVEPOINT dentro de la transacción
export async function notificarSeguro(db, datos) {
  try {
    await db.query('SAVEPOINT notif');
    const id = await registrarNotificacionEvento(db, datos);
    await db.query('RELEASE SAVEPOINT notif');
    return id;
  } catch (err) {
    await db.query('ROLLBACK TO SAVEPOINT notif').catch(() => {});
    console.error('Aviso WhatsApp omitido:', err.message);
    return null;
  }
}

// Arma el aviso a partir de la nota ya guardada (cliente, folio, saldo).
// variables extra: p. ej. { articulos_listos }. pinCifrado: cifrar(pin) de utils/cifrado.js
export async function avisarDeNota(db, { empresaId, ventaId, evento, agrupar = false, variables = {}, pinCifrado = null }) {
  try {
    const n = await repo.datosNotaParaAviso(db, empresaId, ventaId);
    if (!n?.telefono || !n.acepta_whatsapp) return null;
    const saldo = await repo.saldoDeVenta(db, empresaId, ventaId);
    return await notificarSeguro(db, {
      empresaId, sucursalId: n.sucursal_id, clienteId: n.cliente_id, ventaId, evento,
      telefono: n.telefono, agrupar, pinCifrado,
      variables: { cliente: n.cliente, sucursal: n.sucursal, folio: n.folio, saldo: saldo.toFixed(2), ...variables },
    });
  } catch (err) {
    console.error('Aviso WhatsApp omitido:', err.message);
    return null;
  }
}

// Atajo para "artículos listos": arma la lista con marca y color
export async function avisarArticulosListos(db, { empresaId, ventaId, partidaIds }) {
  const lineas = await repo.nombresPartidas(db, empresaId, partidaIds);
  if (!lineas.length) return null;
  return avisarDeNota(db, {
    empresaId, ventaId, evento: 'articulo_listo', agrupar: true,
    variables: { articulos_listos: lineas.join('\n') },
  });
}

// Un envío que nunca responde no debe congelar la cola
function conLimite(promesa, ms, texto) {
  let t;
  const limite = new Promise((_, mal) => { t = setTimeout(() => mal(new Error(texto)), ms); });
  return Promise.race([promesa, limite]).finally(() => clearTimeout(t));
}

// ---------- Worker de envío ----------
export async function procesarColaEnvios() {
  await repo.liberarAtorados(pool);
  const pendientes = await repo.reclamarMensajes(pool, 10);
  if (pendientes.length) console.log(`[Cola WhatsApp] tomados ${pendientes.length}`);
  for (const item of pendientes) {
    try {
      const linea = await repo.obtenerLineaDisponible(pool, item.empresa_id, item.sucursal_id);
      if (!linea) {
        await repo.actualizarMensajeEnCola(pool, item.id, {
          estado: 'pendiente', proximo_intento: new Date(Date.now() + 2 * 60 * 1000),
        });
        continue;
      }
      let texto = item.mensaje;
      if (item.pin_cifrado) texto = texto.replaceAll('{pin}', descifrar(item.pin_cifrado));
      if (linea.proveedor !== 'baileys') throw new Error('Proveedor Meta aún no implementado');
      await conLimite(
        enviarMensajeTexto(item.empresa_id, linea.id, item.telefono, texto),
        60_000,
        'Tiempo agotado al enviar (60 s)'
      );
      await repo.actualizarMensajeEnCola(pool, item.id, {
        estado: 'enviado', linea_id: linea.id, enviado_en: new Date(), error_motivo: null,
      });
    } catch (err) {
      if (/otra instancia/.test(err.message)) {
        await repo.actualizarMensajeEnCola(pool, item.id, { estado: 'pendiente', proximo_intento: new Date(Date.now() + 60_000) });
        continue;
      }
      const intentos = item.intentos + 1;
      await repo.actualizarMensajeEnCola(pool, item.id, {
        intentos,
        estado: intentos >= item.max_intentos ? 'fallido' : 'pendiente',
        error_motivo: String(err.message).slice(0, 250),
        proximo_intento: new Date(Date.now() + 2 ** intentos * 60 * 1000),
      });
    }
  }
}

// ---------- Administración (lo llama el controlador) ----------
function exigirSucursal(actor, sucursalId) {
  if (sucursalId && !actor.esGlobal && !actor.sucursales?.includes(sucursalId)) {
    throw new ErrorHttp(403, 'No tienes acceso a esa sucursal');
  }
}

export const listarLineas = async (actor) => repo.listarLineas(pool, actor.empresaId);

export const listarSucursales = async (actor) => listarSucursalesPorIds(pool, actor.empresaId, actor.sucursales);

const MAX_LINEAS = 4; // por sucursal y por empresa (general)

// Máximo 4 líneas activas por sucursal y 4 generales de la empresa
const AVISO_NUMERO_REPETIDO = 'Ese número ya está registrado en esta sucursal.';

async function crearSinDuplicar(actor, sucursalId, { alias, numero, metodo }) {
  const existentes = await repo.listarLineas(pool, actor.empresaId);
  const usadas = existentes.filter((l) =>
    sucursalId ? l.sucursal_id !== null && Number(l.sucursal_id) === Number(sucursalId) : l.sucursal_id === null
  ).length;
  if (usadas >= MAX_LINEAS) {
    throw new ErrorHttp(
      409,
      sucursalId ? `Esta sucursal ya tiene el máximo de ${MAX_LINEAS} líneas de WhatsApp.` : `La empresa ya tiene el máximo de ${MAX_LINEAS} líneas generales.`
    );
  }
  if (await repo.existeNumero(pool, actor.empresaId, sucursalId, numero)) throw new ErrorHttp(409, AVISO_NUMERO_REPETIDO);
  let linea;
  try {
    linea = await repo.crearLinea(pool, actor.empresaId, { sucursalId: sucursalId ?? null, alias, numero, metodo });
  } catch (err) {
    if (err.code === '23505') throw new ErrorHttp(409, AVISO_NUMERO_REPETIDO);
    throw err;
  }
  // Arranca el socket para que genere el QR
  iniciarConexionBaileys(actor.empresaId, linea.id).catch((e) => console.error('Línea', linea.id, e.message));
  return linea;
}

export async function crearLinea(actor, datos) {
  exigirSucursal(actor, datos.sucursalId);
  return crearSinDuplicar(actor, datos.sucursalId ?? null, datos);
}

// ---------- Desde la Caja: la sucursal sale del turno abierto ----------
async function turnoDeCaja(actor) {
  if (actor.esGlobal) throw new ErrorHttp(403, 'El administrador global no opera cajas');
  const turno = await turnosRepo.turnoAbiertoDeUsuario(pool, actor.empresaId, actor.id);
  if (!turno) throw new ErrorHttp(409, 'Abre tu turno para ver las líneas de WhatsApp');
  return turno;
}

// Solo la línea de su sucursal (con QR) y la general de la empresa (sin QR, solo informativa)
export async function listarLineasCaja(actor) {
  const t = await turnoDeCaja(actor);
  const todas = await repo.listarLineas(pool, actor.empresaId);
  return todas
    .filter((l) => l.sucursal_id === null || Number(l.sucursal_id) === Number(t.sucursal_id))
    .map((l) => {
      const propia = l.sucursal_id !== null;
      return { ...l, propia, ultimo_qr: propia ? l.ultimo_qr : null, codigo_vinculacion: propia ? l.codigo_vinculacion : null };
    });
}

export async function crearLineaCaja(actor, datos) {
  const t = await turnoDeCaja(actor);
  return crearSinDuplicar(actor, Number(t.sucursal_id), datos);
}

async function exigirLinea(actor, lineaId) {
  const l = await repo.obtenerLinea(pool, actor.empresaId, lineaId);
  if (!l) throw new ErrorHttp(404, 'Línea no encontrada');
  return l;
}

export async function desconectarLinea(actor, lineaId) {
  await exigirLinea(actor, lineaId);
  await desconectarBaileys(actor.empresaId, lineaId);
  await repo.actualizarEstadoLinea(pool, actor.empresaId, lineaId, { estado: 'desconectado', ultimo_qr: null });
  return { ok: true };
}

export async function eliminarLinea(actor, lineaId) {
  await exigirLinea(actor, lineaId);
  await desconectarBaileys(actor.empresaId, lineaId);
  await repo.eliminarLinea(pool, actor.empresaId, lineaId);
  return { ok: true };
}

// ---------- Vincular de nuevo (QR o código) ----------
async function revincular(actor, l, { numero, metodo }) {
  const tel = numero ?? l.numero;
  if (!tel) throw new ErrorHttp(400, 'Escribe el número de WhatsApp de 10 dígitos');
  if (await repo.existeNumero(pool, actor.empresaId, l.sucursal_id, tel, l.id)) throw new ErrorHttp(409, AVISO_NUMERO_REPETIDO);
  await desconectarBaileys(actor.empresaId, l.id);
  let linea;
  try {
    linea = await repo.prepararRevincular(pool, actor.empresaId, l.id, { numero: tel, metodo });
  } catch (err) {
    if (err.code === '23505') throw new ErrorHttp(409, AVISO_NUMERO_REPETIDO);
    throw err;
  }
  iniciarConexionBaileys(actor.empresaId, l.id).catch((e) => console.error('Línea', l.id, e.message));
  return linea;
}

export async function revincularLinea(actor, lineaId, datos) {
  const l = await exigirLinea(actor, lineaId);
  exigirSucursal(actor, l.sucursal_id === null ? null : Number(l.sucursal_id));
  return revincular(actor, l, datos);
}

// Caja: solo las líneas de la sucursal de su turno
export async function revincularLineaCaja(actor, lineaId, datos) {
  const t = await turnoDeCaja(actor);
  const l = await exigirLinea(actor, lineaId);
  if (l.sucursal_id === null || Number(l.sucursal_id) !== Number(t.sucursal_id)) {
    throw new ErrorHttp(403, 'Solo puedes vincular las líneas de tu sucursal');
  }
  return revincular(actor, l, datos);
}

export async function listarEventos(actor, sucursalId) {
  exigirSucursal(actor, sucursalId);
  const filas = await repo.listarConfigEventos(pool, actor.empresaId, sucursalId ?? null);
  return Object.keys(PLANTILLAS_DEFECTO).map((evento) => {
    const propia = sucursalId ? filas.find((f) => f.evento === evento && f.sucursal_id === sucursalId) : null;
    const f = propia ?? filas.find((x) => x.evento === evento && x.sucursal_id === null);
    return {
      evento,
      activo: f?.activo ?? true,
      plantilla: f?.plantilla ?? PLANTILLAS_DEFECTO[evento],
      minutosAgrupacion: f?.minutos_agrupacion ?? 15,
      propio: Boolean(propia),
    };
  });
}

export async function guardarEvento(actor, datos) {
  if (!PLANTILLAS_DEFECTO[datos.evento]) throw new ErrorHttp(400, 'Evento desconocido');
  exigirSucursal(actor, datos.sucursalId);
  await repo.guardarConfigEvento(pool, actor.empresaId, datos);
  return { ok: true };
}