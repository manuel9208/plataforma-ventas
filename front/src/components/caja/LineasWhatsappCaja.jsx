import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../../utils/apiFetch.js';
import MensajeError from '../shared/MensajeError.jsx';
import {
  ESTADOS_LINEA, avisoLinea, numeroValido, CampoNumero, SelectorMetodo, VistaVinculacion, FormVincularDeNuevo,
} from '../shared/VinculacionWhatsapp.jsx';

const MAX_LINEAS = 4;
const ESTADOS = ESTADOS_LINEA;
const btn = 'px-4 min-h-10 rounded-xl text-sm font-medium';
const input = 'w-full min-h-11 px-3 rounded-xl bg-white border border-[var(--c-borde)] outline-none focus:border-[var(--c-acento)]';

export default function LineasWhatsappCaja({ onCerrar }) {
  const [lineas, setLineas] = useState(null);
  const [error, setError] = useState(null);
  const [alias, setAlias] = useState('');
  const [numero, setNumero] = useState('');
  const [metodo, setMetodo] = useState('qr');
  const [ocupado, setOcupado] = useState(false);
  const [revincularId, setRevincularId] = useState(null);

  const cargar = useCallback(async () => {
    try {
      setLineas((await apiFetch('/notificaciones/caja/lineas')).datos);
      setError(null);
    } catch (e) {
      setError(e);
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const esperando = lineas?.some((l) => l.estado === 'qr_listo' || l.estado === 'conectando');
  useEffect(() => {
    if (!esperando) return undefined;
    const t = setInterval(cargar, 3000);
    return () => clearInterval(t);
  }, [esperando, cargar]);

  const crear = async (ev) => {
    ev.preventDefault();
    setOcupado(true);
    try {
      await apiFetch('/notificaciones/caja/lineas', { metodo: 'POST', cuerpo: { alias: alias.trim(), numero, metodo } });
      setAlias('');
      setNumero('');
      await cargar();
    } catch (e) {
      setError(e);
    } finally {
      setOcupado(false);
    }
  };

  const revincular = async (id, cuerpo) => {
    setOcupado(true);
    try {
      await apiFetch(`/notificaciones/caja/lineas/${id}/revincular`, { metodo: 'POST', cuerpo });
      setRevincularId(null);
      setError(null);
      await cargar();
    } catch (e) {
      setError(e);
    } finally {
      setOcupado(false);
    }
  };

  const propias = lineas?.filter((l) => l.propia) ?? [];
  const generales = lineas?.filter((l) => !l.propia) ?? [];
  const lleno = propias.length >= MAX_LINEAS;

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onCerrar}>
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl bg-white p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold tracking-tight">Líneas WhatsApp</h2>
          <button type="button" onClick={onCerrar} className={`${btn} bg-white border border-neutral-200`}>Cerrar</button>
        </div>

        {error && <MensajeError error={error} />}
        {!lineas && !error && <p className="text-neutral-400">Cargando…</p>}

        {lineas && (
          <p className="text-xs text-neutral-500">
            Líneas de esta sucursal: {propias.length} de {MAX_LINEAS}
          </p>
        )}

        {propias.map((l) => (
          <div key={l.id} className="border border-neutral-200 rounded-2xl p-4">
            <p className="font-semibold">{l.alias}</p>
            <p className="text-sm text-neutral-500">
              {ESTADOS[l.estado] ?? l.estado}
              {l.numero ? ` · +${l.numero}` : ''}
            </p>
            {avisoLinea(l) && <p className="text-xs text-red-600 mt-1">{avisoLinea(l)}</p>}
            <VistaVinculacion linea={l} />
            {l.estado === 'desconectado' && revincularId !== l.id && (
              <button
                type="button"
                disabled={ocupado}
                onClick={() => setRevincularId(l.id)}
                className={`${btn} mt-3 bg-[var(--c-primario)] text-white disabled:opacity-50`}
              >
                Vincular de nuevo
              </button>
            )}
            {revincularId === l.id && (
              <FormVincularDeNuevo
                linea={l}
                ocupado={ocupado}
                onVincular={(cuerpo) => revincular(l.id, cuerpo)}
                onCancelar={() => setRevincularId(null)}
              />
            )}
          </div>
        ))}

        {lineas && !lleno && (
          <form onSubmit={crear} className="space-y-2">
            <p className="text-sm text-neutral-500">
              {propias.length ? 'Agrega otra línea y vincúlala con QR o código.' : 'Esta sucursal aún no tiene línea. Agrégala y vincúlala con QR o código.'}
            </p>
            <input className={input} placeholder="Nombre de la línea (ej. Principal)" value={alias} onChange={(e) => setAlias(e.target.value)} />
            <CampoNumero valor={numero} onCambiar={setNumero} />
            <SelectorMetodo valor={metodo} onCambiar={setMetodo} />
            <button
              type="submit"
              disabled={ocupado || alias.trim().length < 2 || !numeroValido(numero)}
              className={`${btn} bg-[var(--c-primario)] text-white disabled:opacity-50`}
            >
              Agregar
            </button>
          </form>
        )}
        {lineas && lleno && <p className="text-xs text-neutral-500">Esta sucursal ya tiene el máximo de {MAX_LINEAS} líneas.</p>}

        {generales.length > 0 && (
          <p className="text-xs text-neutral-500">
            Líneas generales de la empresa: {generales.map((g) => `${g.alias} (${ESTADOS[g.estado] ?? g.estado})`).join(', ')}. Se usan si la sucursal no tiene las suyas.
          </p>
        )}
      </div>
    </div>
  );
}