import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../../../utils/apiFetch.js';
import EncabezadoApp from '../../shared/EncabezadoApp.jsx';
import MensajeError from '../../shared/MensajeError.jsx';
import {
  ESTADOS_LINEA, avisoLinea, numeroValido, CampoNumero, SelectorMetodo, VistaVinculacion, FormVincularDeNuevo,
} from '../../shared/VinculacionWhatsapp.jsx';

const SECCIONES = [
  { id: 'lineas', nombre: 'WhatsApp' },
  { id: 'plantillas', nombre: 'Mensajes' },
];

const EVENTOS = {
  nota_recibida: 'Nota recibida (lleva el PIN)',
  articulo_listo: 'Artículos listos',
  nota_entregada: 'Nota entregada',
};

const ESTADOS = ESTADOS_LINEA;

const btn = 'px-4 min-h-10 rounded-xl text-sm font-medium';
const btnPrimario = `${btn} bg-[var(--c-primario)] text-white disabled:opacity-50`;
const btnSecundario = `${btn} bg-white border border-neutral-200`;
const input =
  'w-full min-h-11 px-3 rounded-xl bg-white border border-[var(--c-borde)] outline-none focus:border-[var(--c-acento)]';

// ---------- Líneas de WhatsApp (sesión y QR) ----------
const nombreAlcance = (sucursales, id) => (id ? (sucursales.find((s) => Number(s.id) === id)?.nombre ?? `Sucursal ${id}`) : 'Toda la empresa');

function SelectorAlcance({ sucursales, valor, onCambiar }) {
  return (
    <select className={input} value={valor ?? ''} onChange={(e) => onCambiar(e.target.value ? Number(e.target.value) : null)}>
      <option value="">Toda la empresa</option>
      {sucursales.map((s) => (
        <option key={s.id} value={s.id}>
          {s.nombre}
        </option>
      ))}
    </select>
  );
}

function Lineas({ sucursales }) {
  const [lineas, setLineas] = useState(null);
  const [error, setError] = useState(null);
  const [alias, setAlias] = useState('');
  const [numero, setNumero] = useState('');
  const [metodo, setMetodo] = useState('qr');
  const [sucursalId, setSucursalId] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [confirmarId, setConfirmarId] = useState(null);
  const [revincularId, setRevincularId] = useState(null);

  const cargar = useCallback(async () => {
    try {
      setLineas((await apiFetch('/notificaciones/lineas')).datos);
      setError(null);
    } catch (e) {
      setError(e);
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  // Mientras alguna línea espera QR o conexión, se refresca sola
  const esperando = lineas?.some((l) => l.estado === 'qr_listo' || l.estado === 'conectando');
  useEffect(() => {
    if (!esperando) return undefined;
    const t = setInterval(cargar, 3000);
    return () => clearInterval(t);
  }, [esperando, cargar]);

  const accion = async (fn) => {
    setOcupado(true);
    try {
      await fn();
      setError(null);
      await cargar();
    } catch (e) {
      setError(e);
    } finally {
      setOcupado(false);
    }
  };

  const crear = (ev) => {
    ev.preventDefault();
    accion(async () => {
      await apiFetch('/notificaciones/lineas', { metodo: 'POST', cuerpo: { alias: alias.trim(), sucursalId, numero, metodo } });
      setAlias('');
      setNumero('');
    });
  };
  const revincular = (id, cuerpo) =>
    accion(async () => {
      await apiFetch(`/notificaciones/lineas/${id}/revincular`, { metodo: 'POST', cuerpo });
      setRevincularId(null);
    });
  const desconectar = (id) => accion(() => apiFetch(`/notificaciones/lineas/${id}/desconectar`, { metodo: 'POST' }));
  const eliminar = (id) => {
    setConfirmarId(null);
    accion(() => apiFetch(`/notificaciones/lineas/${id}`, { metodo: 'DELETE' }));
  };

  const visibles = lineas?.filter((l) =>
    sucursalId ? Number(l.sucursal_id) === Number(sucursalId) : l.sucursal_id === null
  );

  return (
    <div className="space-y-4">
      {error && <MensajeError error={error} />}
      <form onSubmit={crear} className="flex flex-wrap gap-2">
        <input className={`${input} flex-1 min-w-48`} placeholder="Nombre de la línea (ej. Principal)" value={alias} onChange={(e) => setAlias(e.target.value)} />
        <CampoNumero className="flex-1 min-w-48" valor={numero} onCambiar={setNumero} />
        <div className="min-w-48">
          <SelectorAlcance sucursales={sucursales} valor={sucursalId} onCambiar={setSucursalId} />
        </div>
        <div className="min-w-48">
          <SelectorMetodo valor={metodo} onCambiar={setMetodo} />
        </div>
        <button type="submit" disabled={ocupado || alias.trim().length < 2 || !numeroValido(numero)} className={btnPrimario}>
          Agregar
        </button>
      </form>

      {!lineas ? (
        <p className="text-neutral-400">Cargando…</p>
      ) : !visibles.length ? (
        <p className="text-neutral-500">No hay líneas en esta selección. Agrega una y escanea el QR con el WhatsApp del negocio.</p>
      ) : (
        <ul className="space-y-3">
          {visibles.map((l) => (
            <li key={l.id} className="bg-white border border-neutral-200 rounded-2xl p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold">{l.alias}</p>
                  <p className="text-xs font-medium text-[var(--c-acento)]">{nombreAlcance(sucursales, l.sucursal_id ? Number(l.sucursal_id) : null)}</p>
                  <p className="text-sm text-neutral-500">
                    {ESTADOS[l.estado] ?? l.estado}
                    {l.numero ? ` · +${l.numero}` : ''}
                  </p>
                  {avisoLinea(l) && <p className="text-xs text-amber-700 mt-1">{avisoLinea(l)}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {confirmarId === l.id ? (
                    <>
                      <span className="text-sm text-neutral-600">¿Eliminar? Tendrás que escanear un QR nuevo.</span>
                      <button type="button" disabled={ocupado} onClick={() => eliminar(l.id)} className={`${btn} bg-red-600 text-white disabled:opacity-50`}>
                        Sí, eliminar
                      </button>
                      <button type="button" onClick={() => setConfirmarId(null)} className={btnSecundario}>
                        Cancelar
                      </button>
                    </>
                  ) : (
                    <>
                      {l.estado === 'desconectado' ? (
                        <button type="button" disabled={ocupado} onClick={() => setRevincularId(l.id)} className={btnPrimario}>
                          Vincular de nuevo
                        </button>
                      ) : (
                        <button type="button" disabled={ocupado} onClick={() => desconectar(l.id)} className={btnSecundario}>
                          Desconectar
                        </button>
                      )}
                      <button type="button" disabled={ocupado} onClick={() => setConfirmarId(l.id)} className={`${btnSecundario} text-red-600`}>
                        Eliminar
                      </button>
                    </>
                  )}
                </div>
              </div>
              <VistaVinculacion linea={l} />
              {revincularId === l.id && (
                <FormVincularDeNuevo
                  linea={l}
                  ocupado={ocupado}
                  onVincular={(cuerpo) => revincular(l.id, cuerpo)}
                  onCancelar={() => setRevincularId(null)}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------- Mensajes por evento ----------
function TarjetaEvento({ e, sucursalId, onGuardar }) {
  const [activo, setActivo] = useState(e.activo);
  const [plantilla, setPlantilla] = useState(e.plantilla);
  const [minutos, setMinutos] = useState(e.minutosAgrupacion);
  const [guardando, setGuardando] = useState(false);
  const [ok, setOk] = useState(false);

  const guardar = async () => {
    setGuardando(true);
    setOk(false);
    const bien = await onGuardar({ evento: e.evento, sucursalId, activo, plantilla, minutosAgrupacion: Number(minutos) || 15 });
    setGuardando(false);
    setOk(bien);
  };

  return (
    <li className="bg-white border border-neutral-200 rounded-2xl p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="font-semibold">{EVENTOS[e.evento] ?? e.evento}</p>
          {sucursalId && (
            <p className="text-xs text-neutral-500">{e.propio ? 'Configuración propia de la sucursal' : 'Hereda la de la empresa (al guardar se crea la propia)'}</p>
          )}
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={activo} onChange={(x) => setActivo(x.target.checked)} />
          Activo
        </label>
      </div>
      <textarea className={`${input} py-2 min-h-32`} maxLength={2000} value={plantilla} onChange={(x) => setPlantilla(x.target.value)} />
      <p className="text-xs text-neutral-500">
        Variables: {'{cliente} {folio} {sucursal} {saldo}'}
        {e.evento === 'nota_recibida' && ' {pin}'}
        {e.evento === 'articulo_listo' && ' {articulos_listos}'}
      </p>
      {e.evento === 'articulo_listo' && (
        <label className="block text-sm">
          Esperar (minutos) para juntar artículos en un solo mensaje
          <input type="number" min={1} max={120} className={`${input} max-w-32 mt-1`} value={minutos} onChange={(x) => setMinutos(x.target.value)} />
        </label>
      )}
      <div className="flex items-center gap-3">
        <button type="button" disabled={guardando} onClick={guardar} className={btnPrimario}>
          {guardando ? 'Guardando…' : 'Guardar'}
        </button>
        {ok && <span className="text-sm text-emerald-700">Guardado</span>}
      </div>
    </li>
  );
}

function Mensajes({ sucursales }) {
  const [eventos, setEventos] = useState(null);
  const [error, setError] = useState(null);
  const [sucursalId, setSucursalId] = useState(null);

  useEffect(() => {
    setEventos(null);
    apiFetch('/notificaciones/eventos', { query: { sucursalId: sucursalId ?? undefined } })
      .then((r) => setEventos(r.datos))
      .catch(setError);
  }, [sucursalId]);

  const guardar = async (cuerpo) => {
    try {
      await apiFetch('/notificaciones/eventos', { metodo: 'PUT', cuerpo });
      setError(null);
      return true;
    } catch (e) {
      setError(e);
      return false;
    }
  };

  if (error && !eventos) return <MensajeError error={error} />;
  if (!eventos) return <p className="text-neutral-400">Cargando…</p>;
  return (
    <div className="space-y-4">
      <label className="block text-sm">
        Aplica a
        <div className="max-w-sm mt-1">
          <SelectorAlcance sucursales={sucursales} valor={sucursalId} onCambiar={setSucursalId} />
        </div>
      </label>
      {error && <MensajeError error={error} />}
      <ul className="space-y-4">
        {eventos.map((e) => (
          <TarjetaEvento key={`${e.evento}|${sucursalId ?? 'e'}|${e.propio}`} e={e} sucursalId={sucursalId} onGuardar={guardar} />
        ))}
      </ul>
    </div>
  );
}

export default function AdminNotificaciones() {
  const [activa, setActiva] = useState(SECCIONES[0].id);
  const [sucursales, setSucursales] = useState([]);
  useEffect(() => {
    apiFetch('/notificaciones/sucursales')
      .then((r) => setSucursales(r.datos))
      .catch(() => {});
  }, []);
  return (
    <>
      <EncabezadoApp titulo="Notificaciones" atras="/panel" />
      <main className="max-w-3xl mx-auto px-4 py-5 pb-24">
        <div className="flex gap-2 mb-4 overflow-x-auto">
          {SECCIONES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setActiva(s.id)}
              className={`px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap ${
                s.id === activa ? 'bg-[var(--c-primario)] text-white' : 'bg-white border border-neutral-200'
              }`}
            >
              {s.nombre}
            </button>
          ))}
        </div>
        {activa === 'lineas' ? <Lineas sucursales={sucursales} /> : <Mensajes sucursales={sucursales} />}
      </main>
    </>
  );
}