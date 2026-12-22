import makeWASocket, { DisconnectReason, Browsers, BufferJSON, initAuthCreds, fetchLatestBaileysVersion } from '@whiskeysockets/baileys';
import * as baileys from '@whiskeysockets/baileys';

const proto = baileys.proto ?? baileys.default?.proto;
import pino from 'pino';
import qrcode from 'qrcode';
import { pool } from '../config/db.js';
import * as repo from '../repositories/notificaciones.repository.js';

const logger = pino({ level: 'warn' });
const socketsActivos = new Map();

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

  return {
    state: {
      creds,
      keys: {
        get: async (tipo, ids) => {
          const data = {};
          for (const id of ids) {
            let v = await leer(`${tipo}-${id}`);
            if (tipo === 'app-state-sync-key' && v && proto) v = proto.Message.AppStateSyncKeyData.fromObject(v);
            if (v) data[id] = v;
          }
          return data;
        },
        set: async (data) => {
          for (const [tipo, entradas] of Object.entries(data)) {
            for (const [id, v] of Object.entries(entradas)) await escribir(`${tipo}-${id}`, v);
          }
        },
      },
    },
    saveCreds: () => escribir('creds', creds),
  };
}

export async function iniciarConexionBaileys(empresaId, lineaId) {
  const clave = `${empresaId}:${lineaId}`;
  if (socketsActivos.has(clave)) return socketsActivos.get(clave);

  const { state, saveCreds } = await usePostgresAuthState(empresaId, lineaId);
  const { version } = await fetchLatestBaileysVersion().catch(() => ({ version: undefined }));

  const sock = makeWASocket({ version, logger, printQRInTerminal: false, auth: state, browser: Browsers.ubuntu('Chrome') });
  socketsActivos.set(clave, sock);
  sock.ev.on('creds.update', () => saveCreds().catch((e) => console.error(`[Baileys ${clave}] saveCreds falló:`, e.stack || e)));

  sock.ev.on('connection.update', async (u) => {
    const { connection, lastDisconnect, qr } = u;
    try {
      if (qr) {
        await repo.actualizarEstadoLinea(pool, empresaId, lineaId, {
          estado: 'qr_listo', ultimo_qr: await qrcode.toDataURL(qr), qr_generado_en: new Date(),
        });
      }
      if (connection === 'open') {
        const numero = sock.user?.id?.split(':')[0]?.split('@')[0] || null;
        await repo.actualizarEstadoLinea(pool, empresaId, lineaId, {
          estado: 'conectado', numero, ultimo_qr: null, conectado_en: new Date(), ultimo_error: null,
        });
      } else if (connection === 'close') {
        socketsActivos.delete(clave);
        const codigo = lastDisconnect?.error?.output?.statusCode;
        const cerroSesion = codigo === DisconnectReason.loggedOut;
        console.warn(`[Baileys ${clave}] cerrada. código=${codigo} motivo=${lastDisconnect?.error?.message}`);
        if (codigo === DisconnectReason.restartRequired) {
          // Tras escanear el QR, WhatsApp pide reiniciar: se reconecta de inmediato con las credenciales ya guardadas
          iniciarConexionBaileys(empresaId, lineaId).catch((e) => console.error(`[Baileys ${clave}] reinicio falló:`, e.stack || e));
          return;
        }
        await repo.actualizarEstadoLinea(pool, empresaId, lineaId, {
          estado: 'desconectado', ultimo_error: lastDisconnect?.error?.message || 'Conexión cerrada',
        });
        if (cerroSesion) {
          // El usuario cerró la sesión desde su teléfono: se borran las credenciales para pedir un QR nuevo
          await pool.query(`DELETE FROM baileys_sesiones WHERE empresa_id = $1 AND linea_id = $2`, [empresaId, lineaId]);
        } else {
          setTimeout(
            () => iniciarConexionBaileys(empresaId, lineaId).catch((e) => console.error(`[Baileys ${clave}] reconexión falló:`, e.stack || e)),
            5000
          );
        }
      }
    } catch (e) {
      console.error('Baileys connection.update:', e.message);
    }
  });
  return sock;
}

export async function desconectarBaileys(empresaId, lineaId) {
  const clave = `${empresaId}:${lineaId}`;
  const sock = socketsActivos.get(clave);
  if (sock) {
    try { await sock.logout(); } catch {}
    socketsActivos.delete(clave);
  }
}

export async function enviarMensajeTexto(empresaId, lineaId, telefono, mensaje) {
  const sock = await iniciarConexionBaileys(empresaId, lineaId);
  const digitos = telefono.replace(/\D/g, '');
  const numero = digitos.length === 10 ? `52${digitos}` : digitos; // clientes con 10 dígitos (México)
  return sock.sendMessage(`${numero}@s.whatsapp.net`, { text: mensaje });
}

// Al arrancar el servidor, vuelve a levantar las líneas que estaban conectadas
export async function reconectarLineas() {
  for (const l of await repo.lineasParaReconectar(pool)) {
    iniciarConexionBaileys(l.empresa_id, l.id).catch((e) => console.error('Reconexión línea', l.id, e.message));
  }
}