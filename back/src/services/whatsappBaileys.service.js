import * as baileys from '@whiskeysockets/baileys';
import pino from 'pino';
import { Writable } from 'node:stream';
import qrcode from 'qrcode';
import { pool } from '../config/db.js';
import * as repo from '../repositories/notificaciones.repository.js';

// Compatible con Baileys 7.x (ESM nativo) y 6.x (CommonJS)
const base = baileys.default && typeof baileys.default === 'object' ? baileys.default : baileys;
const tomar = (nombre) => baileys[nombre] ?? base[nombre];
const makeWASocket = [baileys.makeWASocket, base.makeWASocket, baileys.default, base.default].find(
  (f) => typeof f === 'function'
);

const DisconnectReason = tomar('DisconnectReason') ?? {};
const BufferJSON = tomar('BufferJSON');
const initAuthCreds = tomar('initAuthCreds');
const fetchLatestBaileysVersion = tomar('fetchLatestBaileysVersion');
const proto = tomar('proto');
const makeCacheableSignalKeyStore = tomar('makeCacheableSignalKeyStore');

const COD = {
  cerroSesion: DisconnectReason.loggedOut ?? 401,
  sesionInvalida: 500,
  reiniciar: DisconnectReason.restartRequired ?? 515,
  reemplazada: DisconnectReason.connectionReplaced ?? 440,
};

const ESPERA_MAX_MS = 5 * 60 * 1000;
const VERSION_TTL_MS = 6 * 60 * 60 * 1000;
const VERSION_TIMEOUT_MS = 8000;

// Filtra ruido interno de Baileys/libsignal igual que en misistemapos
const RUIDO_BAILEYS = /failed to decrypt message|stream errored out|unexpected error in 'init queries'|Invalid mex newsletter/;
const destinoLog = new Writable({
  write(chunk, _enc, cb) {
    const linea = chunk.toString();
    if (!RUIDO_BAILEYS.test(linea)) process.stdout.write(linea);
    cb();
  },
});
const logger = pino({ level: process.env.BAILEYS_LOG || 'silent' }, destinoLog);

const socketsActivos = new Map(); // clave -> socket
const arrancando = new Map(); // clave -> promesa del socket en creación
const abiertas = new Set(); // claves con conexión abierta, listas para enviar
const detenidas = new Set(); // líneas desconectadas o eliminadas por el usuario
const reintentos = new Map(); // clave -> reintentos seguidos tras un corte
const jidCachePorLinea = new Map(); // clave -> Map(telefono -> jid)
let versionCache = { valor: undefined, ts: 0 };
let apagando = false;

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

const serializar = (v) => JSON.parse(JSON.stringify(v, BufferJSON.replacer));
const deserializar = (v) => (v ? JSON.parse(JSON.stringify(v), BufferJSON.reviver) : null);

async function obtenerVersion() {
  if (versionCache.valor && Date.now() - versionCache.ts < VERSION_TTL_MS) return versionCache.valor;
  if (typeof fetchLatestBaileysVersion !== 'function') return undefined;
  try {
    const { version } = await Promise.race([
      fetchLatestBaileysVersion(),
      new Promise((_, rechazar) =>
        setTimeout(() => rechazar(new Error('timeout consultando versión de WhatsApp Web')), VERSION_TIMEOUT_MS)
      ),
    ]);
    versionCache = { valor: version, ts: Date.now() };
    return version;
  } catch {
    return versionCache.valor;
  }
}

function navegadorBaileys() {
  const modo = String(process.env.BAILEYS_BROWSER || '').toLowerCase();
  if (modo === 'ubuntu') return ['Ubuntu', 'Chrome', '22.04.4'];
  if (modo === 'windows') return ['Windows', 'Chrome', '10.0.22631'];
  return ['MiSistemaPOS', 'Chrome', '1.0.0'];
}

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
      if (!ids?.length) return data;

      if (typeof repo.getBaileysAuthKeysBatch === 'function') {
        const claves = ids.map((id) => `${tipo}-${id}`);
        const mapa = await repo.getBaileysAuthKeysBatch(pool, empresaId, lineaId, claves);
        for (const id of ids) {
          let v = deserializar(mapa.get(`${tipo}-${id}`));
          if (tipo === 'app-state-sync-key' && v && proto) {
            v = proto.Message.AppStateSyncKeyData.fromObject(v);
          }
          if (v) data[id] = v;
        }
        return data;
      }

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
      if (typeof repo.setBaileysAuthKeysBatch === 'function') {
        const guardar = [];
        const borrar = [];
        for (const [tipo, entradas] of Object.entries(data)) {
          for (const [id, v] of Object.entries(entradas)) {
            const clave = `${tipo}-${id}`;
            if (v != null) guardar.push({ clave, valor: serializar(v) });
            else borrar.push(clave);
          }
        }
        await repo.setBaileysAuthKeysBatch(pool, empresaId, lineaId, guardar, borrar);
        return;
      }

      for (const [tipo, entradas] of Object.entries(data)) {
        for (const [id, v] of Object.entries(entradas)) {
          await escribir(`${tipo}-${id}`, v);
        }
      }
    },
  };

  const keys =
    typeof makeCacheableSignalKeyStore === 'function' ? makeCacheableSignalKeyStore(rawKeys, logger) : rawKeys;

  return {
    state: { creds, keys },
    saveCreds: () => escribir('creds', creds),
  };
}

const borrarSesion = (empresaId, lineaId) =>
  pool.query(`DELETE FROM baileys_sesiones WHERE empresa_id = $1 AND linea_id = $2`, [empresaId, lineaId]);

const ultimos10 = (n) => String(n || '').replace(/\D/g, '').slice(-10);
const limpiarDigitos = (n) => String(n || '').replace(/\D/g, '');

// Si el número viene a 10 dígitos (México), agrega 52; si ya trae lada internacional (11-15 dígitos), la respeta
const normalizarTelefono = (n) => {
  const d = limpiarDigitos(n);
  if (d.length === 10) return `52${d}`;
  return d;
};

function detenerSocketLimpio(sock) {
  if (!sock) return;
  try {
    ['connection.update', 'creds.update', 'messages.upsert'].forEach((ev) => sock.ev?.removeAllListeners?.(ev));
    sock.end?.(undefined);
  } catch {}
}

function programarReconexion(empresaId, lineaId, ms) {
  const clave = `${empresaId}:${lineaId}`;
  const t = setTimeout(async () => {
    if (detenidas.has(clave) || socketsActivos.has(clave) || arrancando.has(clave)) return;
    const linea = await repo.obtenerLinea(pool, empresaId, lineaId).catch(() => null);
    if (!linea?.activo) return;
    iniciarConexionBaileys(empresaId, lineaId).catch((e) =>
      console.error(`[Baileys ${clave}] reconexión falló:`, e.stack || e)
    );
  }, ms);
  t.unref?.();
}

async function crearSocket(empresaId, lineaId, clave) {
  try {
    if (typeof makeWASocket !== 'function') throw new Error('No se pudo cargar Baileys (makeWASocket)');
    await repo.actualizarEstadoLinea(pool, empresaId, lineaId, { estado: 'conectando', ultimo_error: null });

    const linea = await repo.obtenerLinea(pool, empresaId, lineaId);
    const porCodigo = linea?.metodo_vinculacion === 'codigo' && Boolean(linea?.numero);
    let codigoPedido = false;

    const { state, saveCreds } = await usePostgresAuthState(empresaId, lineaId);
    const version = await obtenerVersion();
    const browser = navegadorBaileys();

    // Misma configuración probada en misistemapos (sin fireInitQueries: false ni filtros que bloqueen @lid)
    const sock = makeWASocket({
      version,
      logger,
      auth: state,
      printQRInTerminal: false,
      browser,
      markOnlineOnConnect: false,
      syncFullHistory: false,
      generateHighQualityLinkPreview: false,
    });

    socketsActivos.set(clave, sock);
    sock.ev.on('creds.update', () =>
      saveCreds().catch((e) => console.error(`[Baileys ${clave}] saveCreds falló:`, e.stack || e))
    );

    sock.ev.on('connection.update', async (u) => {
      if (socketsActivos.get(clave) !== sock) return;
      const { connection, lastDisconnect, qr } = u;
      try {
        if (qr && porCodigo) {
          if (!codigoPedido && !state.creds?.registered) {
            codigoPedido = true;
            try {
              const codigo = await sock.requestPairingCode(normalizarTelefono(linea.numero));
              if (socketsActivos.get(clave) !== sock) return;
              await repo.actualizarEstadoLinea(pool, empresaId, lineaId, {
                estado: 'qr_listo',
                ultimo_qr: null,
                codigo_vinculacion: codigo,
                qr_generado_en: new Date(),
                ultimo_error: null,
              });
            } catch (e) {
              console.error(`[Baileys ${clave}] no se pudo pedir el código:`, e.stack || e);
              detenerSocketLimpio(sock);
              socketsActivos.delete(clave);
              await repo.actualizarEstadoLinea(pool, empresaId, lineaId, {
                estado: 'desconectado',
                codigo_vinculacion: null,
                ultimo_error: 'No se pudo generar el código de 8 dígitos. Revisa el número o usa QR.',
              });
            }
          }
        } else if (qr) {
          await repo.actualizarEstadoLinea(pool, empresaId, lineaId, {
            estado: 'qr_listo',
            ultimo_qr: await qrcode.toDataURL(qr, { margin: 1, width: 320 }),
            codigo_vinculacion: null,
            qr_generado_en: new Date(),
          });
        }

        if (connection === 'open') {
          const conectado = ultimos10(sock.user?.id?.split(':')[0]?.split('@')[0]);
          const registrado = ultimos10(linea?.numero);
          if (registrado && conectado && conectado !== registrado) {
            detenidas.add(clave);
            socketsActivos.delete(clave);
            try {
              await sock.logout();
            } catch {}
            detenerSocketLimpio(sock);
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
          console.log(`[Baileys ${clave}] conectada (versión WA: ${version ? version.join('.') : 'por defecto'})`);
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
          detenerSocketLimpio(sock);

          const codigo = lastDisconnect?.error?.output?.statusCode;
          const motivo = lastDisconnect?.error?.message || 'Conexión cerrada';
          console.warn(`[Baileys ${clave}] cerrada. código=${codigo} motivo=${motivo}`);

          if (detenidas.has(clave)) return;

          if (codigo === COD.reiniciar) {
            programarReconexion(empresaId, lineaId, 0);
            return;
          }
          if (codigo === COD.cerroSesion || codigo === COD.sesionInvalida) {
            jidCachePorLinea.delete(clave);
            await borrarSesion(empresaId, lineaId);
            await repo.actualizarEstadoLinea(pool, empresaId, lineaId, {
              estado: 'desconectado',
              ultimo_qr: null,
              codigo_vinculacion: null,
              ultimo_error:
                codigo === COD.cerroSesion
                  ? 'Sesión cerrada desde el teléfono'
                  : 'La sesión guardada era inválida. Vuelve a vincular.',
            });
            return;
          }
          if (codigo === COD.reemplazada) {
            if (apagando) return;
            console.warn(`[Baileys ${clave}] reemplazada por otra instancia; se recupera en 60 s`);
            programarReconexion(empresaId, lineaId, 60_000);
            return;
          }
          if (!state.creds?.me?.id) {
            await borrarSesion(empresaId, lineaId);
            await repo.actualizarEstadoLinea(pool, empresaId, lineaId, {
              estado: 'desconectado',
              ultimo_qr: null,
              codigo_vinculacion: null,
              ultimo_error: 'La vinculación venció sin completarse',
            });
            return;
          }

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
  jidCachePorLinea.delete(clave);
  const sock = socketsActivos.get(clave) ?? (await arrancando.get(clave)?.catch(() => null));
  socketsActivos.delete(clave);
  abiertas.delete(clave);
  if (sock) {
    try {
      await sock.logout();
    } catch {}
    detenerSocketLimpio(sock);
  }
  await borrarSesion(empresaId, lineaId);
}

function esperarConexion(clave, sock, ms = 25000) {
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

  const numeroConsulta = normalizarTelefono(telefono); // Ej. 523318645839 (igual que en misistemapos)
  let cache = jidCachePorLinea.get(clave);
  if (!cache) {
    cache = new Map();
    jidCachePorLinea.set(clave, cache);
  }

  let destino = cache.get(digitos);
  if (!destino) {
    try {
      const r = await sock.onWhatsApp(numeroConsulta, `521${digitos}`);
      const encontrado = r?.find((x) => x?.exists && x?.jid);
      if (!encontrado) throw new Error('sin-cuenta');
      // Exactamente igual que en misistemapos: usar el JID tal cual lo entrega WhatsApp (sin quitar el "1")
      destino = encontrado.jid;
      cache.set(digitos, destino);
    } catch (e) {
      if (e.message === 'sin-cuenta') throw new Error(`El número ${digitos} no tiene WhatsApp`);
      console.error(`[Baileys ${clave}] verificación falló:`, e.output?.statusCode, e.data ?? '', e.stack || e);
      throw new Error(`verificación: ${e.message}`);
    }
  }

  try {
    try {
      await sock.sendPresenceUpdate('composing', destino);
      await dormir(600);
    } catch {}

    return await sock.sendMessage(destino, { text: mensaje });
  } catch (e) {
    cache.delete(digitos);
    console.error(`[Baileys ${clave}] envío falló a ${destino}:`, e.output?.statusCode, e.data ?? '', e.stack || e);
    throw new Error(`envío: ${e.message}`);
  }
}

// Reconexión escalonada al arrancar (igual que restaurarSesiones en misistemapos)
export async function reconectarLineas() {
  const lineas = await repo.lineasParaReconectar(pool);
  for (const l of lineas) {
    iniciarConexionBaileys(l.empresa_id, l.id).catch((e) => console.error('Reconexión línea', l.id, e.message));
    await dormir(2500);
  }
}

export function cerrarConexiones() {
  apagando = true;
  for (const [clave, sock] of socketsActivos) {
    detenidas.add(clave);
    detenerSocketLimpio(sock);
  }
  socketsActivos.clear();
  abiertas.clear();
}