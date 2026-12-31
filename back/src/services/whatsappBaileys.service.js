import * as baileys from '@whiskeysockets/baileys';
import pino from 'pino';
import qrcode from 'qrcode';
import { pool } from '../config/db.js';
import * as repo from '../repositories/notificaciones.repository.js';

// Baileys 6.x es CommonJS: desde ESM, "import makeWASocket from" entrega el objeto del módulo y no la función
// (causa de "makeWASocket is not a function"). Se toma cada pieza donde venga.
const tomar = (nombre) => baileys[nombre] ?? baileys.default?.[nombre];
const makeWASocket = [baileys.makeWASocket, baileys.default?.makeWASocket, baileys.default?.default, baileys.default].find(
  (f) => typeof f === 'function'
);
const DisconnectReason = tomar('DisconnectReason') ?? {};
const Browsers = tomar('Browsers');
const BufferJSON = tomar('BufferJSON');
const initAuthCreds = tomar('initAuthCreds');
const fetchLatestBaileysVersion = tomar('fetchLatestBaileysVersion');
const proto = tomar('proto');
const isJidBroadcast = tomar('isJidBroadcast');
const makeCacheableSignalKeyStore = tomar('makeCacheableSignalKeyStore');

const COD = {
  cerroSesion: DisconnectReason.loggedOut ?? 401,
  reiniciar: DisconnectReason.restartRequired ?? 515,
  reemplazada: DisconnectReason.connectionReplaced ?? 440,
};
const ESPERA_MAX_MS = 5 * 60 * 1000;

const logger = pino({ level: 'warn' });
const socketsActivos = new Map(); // clave -> socket
const arrancando = new Map(); // clave -> promesa del socket en creación (evita dos conexiones de la misma línea)
const abiertas = new Set(); // claves con conexión abierta, listas para enviar
const detenidas = new Set(); // líneas desconectadas o eliminadas por el usuario: no se reconectan solas
const reintentos = new Map(); // clave -> reintentos seguidos tras un corte
const cedidas = new Set(); // líneas que tomó otra instancia (despliegue): esta ya no se reconecta
let apagando = false;

// Los Buffer se guardan con BufferJSON; si no, la sesión no se puede leer tras reiniciar
const serializar = (v) => JSON.parse(JSON.stringify(v, BufferJSON.replacer));
const deserializar = (v) => JSON.parse(JSON.stringify(v), BufferJSON.reviver);

async function usePostgresAuthState(empresaId, lineaId) {
  const leer = async (k) => {
    const v = await repo.getBaileysAuthKey(pool, empresaId, lineaId, k);
    return v ? deserializar(v) : null;
  };
  const escribir = (k, v) => repo.setBaileysAuthKey(pool, empresaId, lineaId, k, v == null ? null : serializar(v));

  const creds = (await leer('creds')) || initAuthCreds();

  const rawKeys = {
    get: async (tipo, ids) => {
      const data = {};
      for (const id of ids) {
        let v = await leer(`${tipo}-${id}`);
        if (tipo === 'app-state-sync-key' && v && proto) {
          v = proto.Message.AppStateSyncKeyData.fromObject(v);
        }
        if (v) data[id] = v;
      }
      return data;
    },
    set: async (data) => {
      for (const [tipo, entradas] of Object.entries(data)) {
        for (const [id, v] of Object.entries(entradas)) {
          await escribir(`${tipo}-${id}`, v);
        }
      }
    },
  };

  // Si Baileys expone makeCacheableSignalKeyStore, envuelve las llaves en caché en memoria para agilizar assertSessions
  const keys = typeof makeCacheableSignalKeyStore === 'function' ? makeCacheableSignalKeyStore(rawKeys, logger) : rawKeys;

  return {
    state: { creds, keys },
    saveCreds: () => escribir('creds', creds),
  };
}

const borrarSesion = (empresaId, lineaId) =>
  pool.query(`DELETE FROM baileys_sesiones WHERE empresa_id = $1 AND linea_id = $2`, [empresaId, lineaId]);

// Números: se comparan siempre con los últimos 10 dígitos (México)
const ultimos10 = (n) => String(n || '').replace(/\D/g, '').slice(-10);

// Para código de vinculación en México, WhatsApp suele registrar los móviles con prefijo 521
const telefonoPairing = (n) => `521${ultimos10(n)}`;

// Reconexión con revisión previa: no revive líneas eliminadas ni desconectadas por el usuario
function programarReconexion(empresaId, lineaId, ms) {
  const clave = `${empresaId}:${lineaId}`;
  const t = setTimeout(async () => {
    if (detenidas.has(clave) || socketsActivos.has(clave) || arrancando.has(clave)) return;
    const linea = await repo.obtenerLinea(pool, empresaId, lineaId).catch(() => null);
    if (!linea?.activo) return;
    iniciarConexionBaileys(empresaId, lineaId).catch((e) => console.error(`[Baileys ${clave}] reconexión falló:`, e.stack || e));
  }, ms);
  t.unref?.();
}

async function crearSocket(empresaId, lineaId, clave) {
  try {
    if (typeof makeWASocket !== 'function') throw new Error('No se pudo cargar Baileys (makeWASocket)');
    await repo.actualizarEstadoLinea(pool, empresaId, lineaId, { estado: 'conectando', ultimo_error: null });

    const linea = await repo.obtenerLinea(pool, empresaId, lineaId);
    const porCodigo = linea?.metodo_vinculacion === 'codigo' && Boolean(linea?.numero);
    let codigoPedido = false; // el código se pide una sola vez por conexión
    const { state, saveCreds } = await usePostgresAuthState(empresaId, lineaId);
    const { version } = await (fetchLatestBaileysVersion?.() ?? Promise.reject()).catch(() => ({ version: undefined }));
    const browser = Browsers?.ubuntu?.('Chrome') ?? ['Ubuntu', 'Chrome', '22.04.4'];

    const sock = makeWASocket({
      version,
      logger,
      printQRInTerminal: false,
      auth: state,
      browser,
      // La línea solo manda avisos: ignora Estados, difusiones y canales (evita el corte "Stream Errored (ack)")
      shouldIgnoreJid: (jid) =>
        Boolean(isJidBroadcast?.(jid)) || String(jid || '').endsWith('@newsletter') || String(jid || '').endsWith('@g.us'),
      markOnlineOnConnect: false,
      syncFullHistory: false,
      fireInitQueries: false, // evita el "Timed Out" de las consultas iniciales al reconectar
      generateHighQualityLinkPreview: false,
    });
    socketsActivos.set(clave, sock);
    sock.ev.on('creds.update', () => saveCreds().catch((e) => console.error(`[Baileys ${clave}] saveCreds falló:`, e.stack || e)));

    sock.ev.on('connection.update', async (u) => {
      const { connection, lastDisconnect, qr } = u;
      try {
        if (qr && porCodigo) {
          // Vinculación por código: en lugar del QR se muestra un código de 8 caracteres
          if (!codigoPedido) {
            codigoPedido = true;
            try {
              const codigo = await sock.requestPairingCode(telefonoPairing(linea.numero));
              await repo.actualizarEstadoLinea(pool, empresaId, lineaId, {
                estado: 'qr_listo',
                ultimo_qr: null,
                codigo_vinculacion: codigo,
                qr_generado_en: new Date(),
                ultimo_error: null,
              });
            } catch (e) {
              console.error(`[Baileys ${clave}] no se pudo pedir el código:`, e.stack || e);
              await repo.actualizarEstadoLinea(pool, empresaId, lineaId, {
                estado: 'desconectado',
                codigo_vinculacion: null,
                ultimo_error: 'No se pudo generar el código',
              });
            }
          }
        } else if (qr) {
          await repo.actualizarEstadoLinea(pool, empresaId, lineaId, {
            estado: 'qr_listo',
            ultimo_qr: await qrcode.toDataURL(qr),
            codigo_vinculacion: null,
            qr_generado_en: new Date(),
          });
        }
        if (connection === 'open') {
          const conectado = ultimos10(sock.user?.id?.split(':')[0]?.split('@')[0]);
          const registrado = ultimos10(linea?.numero);
          if (registrado && conectado !== registrado) {
            // Se vinculó un WhatsApp distinto al registrado: se desconecta con aviso
            detenidas.add(clave);
            if (socketsActivos.get(clave) === sock) socketsActivos.delete(clave);
            try {
              await sock.logout();
            } catch {
              try {
                sock.end?.(undefined);
              } catch {}
            }
            await borrarSesion(empresaId, lineaId);
            await repo.actualizarEstadoLinea(pool, empresaId, lineaId, {
              estado: 'desconectado',
              ultimo_qr: null,
              codigo_vinculacion: null,
              ultimo_error: `El WhatsApp vinculado (${conectado}) no es el número registrado (${registrado})`,
            });
            return;
          }
          abiertas.add(clave);
          reintentos.delete(clave);
          console.log(`[Baileys ${clave}] conectada`);
          await repo.actualizarEstadoLinea(pool, empresaId, lineaId, {
            estado: 'conectado',
            numero: registrado || conectado || null,
            ultimo_qr: null,
            codigo_vinculacion: null,
            conectado_en: new Date(),
            ultimo_error: null,
          });
        } else if (connection === 'close') {
          abiertas.delete(clave);
          if (socketsActivos.get(clave) === sock) socketsActivos.delete(clave);
          const codigo = lastDisconnect?.error?.output?.statusCode;
          const motivo = lastDisconnect?.error?.message || 'Conexión cerrada';
          console.warn(`[Baileys ${clave}] cerrada. código=${codigo} motivo=${motivo}`);

          if (detenidas.has(clave)) return;

          if (codigo === COD.reiniciar) {
            // Tras escanear el QR, WhatsApp pide reiniciar: se reconecta con las credenciales ya guardadas
            programarReconexion(empresaId, lineaId, 0);
            return;
          }
          if (codigo === COD.cerroSesion) {
            // Se cerró la sesión desde el teléfono: se borran credenciales para pedir un QR nuevo
            await borrarSesion(empresaId, lineaId);
            await repo.actualizarEstadoLinea(pool, empresaId, lineaId, {
              estado: 'desconectado',
              ultimo_qr: null,
              codigo_vinculacion: null,
              ultimo_error: 'Sesión cerrada desde el teléfono',
            });
            return;
          }
          if (codigo === COD.reemplazada) {
            // Si esta instancia se está apagando, se retira. Si no, la otra era la vieja del despliegue: recupera la línea en 60 s
            if (apagando) return;
            console.warn(`[Baileys ${clave}] reemplazada por otra instancia; se recupera en 60 s`);
            programarReconexion(empresaId, lineaId, 60_000);
            return;
          }
          if (!state.creds?.me?.id) {
            // Nunca se vinculó (el QR venció sin escanearse): se detiene para no generar QR sin que nadie lo vea
            await borrarSesion(empresaId, lineaId);
            await repo.actualizarEstadoLinea(pool, empresaId, lineaId, {
              estado: 'desconectado',
              ultimo_qr: null,
              codigo_vinculacion: null,
              ultimo_error: 'La vinculación venció sin completarse',
            });
            return;
          }
          // Línea vinculada con corte de red: reintenta con espera creciente (5 s, 10 s, 20 s… hasta 5 min)
          const n = (reintentos.get(clave) ?? 0) + 1;
          reintentos.set(clave, n);
          await repo.actualizarEstadoLinea(pool, empresaId, lineaId, { estado: 'conectando', ultimo_error: motivo });
          programarReconexion(empresaId, lineaId, Math.min(5000 * 2 ** (n - 1), ESPERA_MAX_MS));
        }
      } catch (e) {
        console.error(`[Baileys ${clave}] connection.update:`, e.stack || e);
      }
    });
    return sock;
  } catch (e) {
    socketsActivos.delete(clave);
    await repo
      .actualizarEstadoLinea(pool, empresaId, lineaId, {
        estado: 'desconectado',
        ultimo_qr: null,
        ultimo_error: String(e.message).slice(0, 250),
      })
      .catch(() => {});
    throw e;
  }
}

// Una sola conexión por línea aunque la pidan varias partes al mismo tiempo (alta, cola, arranque)
export function iniciarConexionBaileys(empresaId, lineaId) {
  const clave = `${empresaId}:${lineaId}`;
  if (apagando) return Promise.reject(new Error('La línea la atiende otra instancia'));
  if (socketsActivos.has(clave)) return Promise.resolve(socketsActivos.get(clave));
  if (arrancando.has(clave)) return arrancando.get(clave);
  detenidas.delete(clave);
  const p = crearSocket(empresaId, lineaId, clave).finally(() => arrancando.delete(clave));
  arrancando.set(clave, p);
  return p;
}

export async function desconectarBaileys(empresaId, lineaId) {
  const clave = `${empresaId}:${lineaId}`;
  detenidas.add(clave);
  reintentos.delete(clave);
  cedidas.delete(clave);
  const sock = socketsActivos.get(clave) ?? (await arrancando.get(clave)?.catch(() => null));
  socketsActivos.delete(clave);
  abiertas.delete(clave);
  if (sock) {
    try {
      await sock.logout();
    } catch {
      try {
        sock.end?.(undefined);
      } catch {}
    }
  }
  await borrarSesion(empresaId, lineaId);
}

// Espera a que la conexión esté abierta antes de enviar
function esperarConexion(clave, sock, ms = 20000) {
  if (abiertas.has(clave)) return Promise.resolve();
  return new Promise((ok, mal) => {
    const fin = (err) => {
      clearTimeout(t);
      sock.ev.off('connection.update', oir);
      if (err) mal(err);
      else ok();
    };
    const oir = (u) => {
      if (u.connection === 'open') fin();
      else if (u.connection === 'close') fin(new Error('La línea de WhatsApp se desconectó'));
    };
    const t = setTimeout(() => fin(new Error('La línea de WhatsApp no está conectada')), ms);
    sock.ev.on('connection.update', oir);
  });
}

export async function enviarMensajeTexto(empresaId, lineaId, telefono, mensaje) {
  const clave = `${empresaId}:${lineaId}`;
  const sock = await iniciarConexionBaileys(empresaId, lineaId);
  await esperarConexion(clave, sock);
  const digitos = ultimos10(telefono);

  if (digitos.length !== 10) {
    throw new Error(`Número telefónico inválido (${telefono})`);
  }

  // WhatsApp confirma si el número existe y entrega el JID real en su servidor (521... o 52...)
  let destino;
  try {
    const resultados = (await sock.onWhatsApp(`521${digitos}@s.whatsapp.net`, `52${digitos}@s.whatsapp.net`)) ?? [];
    const cuenta = resultados.find((item) => item?.exists && item?.jid);
    if (!cuenta) throw new Error('sin-cuenta');

    // Se usa exactamente el JID devuelto por WhatsApp (sin quitar el "1") para que assertSessions no falle con 400
    destino = cuenta.jid;
  } catch (e) {
    if (e.message === 'sin-cuenta') throw new Error(`El número ${digitos} no tiene WhatsApp`);
    console.error(`[Baileys ${clave}] verificación falló:`, e.output?.statusCode, e.data ?? '', e.stack || e);
    throw new Error(`verificación: ${e.message}`);
  }

  try {
    return await sock.sendMessage(destino, { text: mensaje });
  } catch (e) {
    console.error(`[Baileys ${clave}] envío falló a ${destino}:`, e.output?.statusCode, e.data ?? '', e.stack || e);
    throw new Error(`envío: ${e.message}`);
  }
}

// Al arrancar el servidor, vuelve a levantar las líneas que estaban conectadas
export async function reconectarLineas() {
  for (const l of await repo.lineasParaReconectar(pool)) {
    iniciarConexionBaileys(l.empresa_id, l.id).catch((e) => console.error('Reconexión línea', l.id, e.message));
  }
}

// Al apagar (despliegue en Render): suelta los sockets sin cerrar sesión y sin tocar la BD
export function cerrarConexiones() {
  apagando = true;
  for (const [clave, sock] of socketsActivos) {
    detenidas.add(clave);
    try {
      sock.end?.(undefined);
    } catch {}
  }
  socketsActivos.clear();
  abiertas.clear();
}