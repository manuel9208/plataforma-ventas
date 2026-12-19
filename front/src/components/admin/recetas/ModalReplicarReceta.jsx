import { useState } from 'react';
import Modal from '../../shared/Modal.jsx';
import Boton from '../../shared/Boton.jsx';
import MensajeError from '../../shared/MensajeError.jsx';
import * as svc from '../../../services/recetas.service.js';

const PLURAL = { producto: 'productos', servicio: 'servicios', extra: 'extras' };

// Identificadores de UNA receta, según su tipo
const idsDe = (l) =>
  l.origen === 'producto'
    ? { productoId: l.productoId }
    : l.origen === 'servicio'
      ? { servicioId: l.servicioId, tipoArticuloId: l.tipoArticuloId }
      : { extraId: l.extraId, tipoArticuloId: l.tipoArticuloId ?? null };

const Opcion = ({ activa, onClick, children }) => (
  <button
    type="button"
    onClick={onClick}
    className={`p-3 rounded-2xl border text-sm font-medium text-left ${activa ? 'border-[var(--c-primario)] bg-neutral-50' : 'border-neutral-200 text-neutral-600'}`}
  >
    {children}
  </button>
);

// Copia la receta guardada de esta sucursal a una o varias sucursales
export default function ModalReplicarReceta({ lugar, nombre, sucursales, onCerrar }) {
  const origen = sucursales.find((s) => s.id === lugar.sucursalId);
  const destinos = sucursales.filter((s) => s.id !== lugar.sucursalId);
  const [destinoIds, setDestinoIds] = useState([]);
  const [alcance, setAlcance] = useState('una');
  const [modo, setModo] = useState('reemplazar');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');
  const [resultado, setResultado] = useState(null);

  const alternar = (id) => setDestinoIds((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  const todas = destinoIds.length === destinos.length;

  const replicar = async () => {
    setError('');
    setGuardando(true);
    try {
      const r = await svc.replicar({
        origen: lugar.origen,
        origenSucursalId: lugar.sucursalId,
        destinoIds,
        alcance,
        modo,
        ...(alcance === 'una' ? idsDe(lugar) : {}),
      });
      setResultado(r.resultados);
    } catch (e) {
      setError(e.message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Modal
      abierto
      titulo="Replicar receta"
      onCerrar={onCerrar}
      pie={
        resultado ? (
          <Boton className="flex-1" onClick={onCerrar}>
            Listo
          </Boton>
        ) : (
          <>
            <Boton variante="secundario" className="flex-1" onClick={onCerrar}>
              Cancelar
            </Boton>
            <Boton className="flex-1" disabled={destinoIds.length === 0} cargando={guardando} onClick={replicar}>
              Replicar
            </Boton>
          </>
        )
      }
    >
      {resultado ? (
        <div className="space-y-3">
          <p className="font-medium text-emerald-700">Replicación terminada</p>
          <ul className="divide-y divide-neutral-100">
            {resultado.map((r) => (
              <li key={r.sucursalId} className="py-2 text-sm">
                <span className="font-medium">{r.nombre}:</span> {r.copiadas} receta{r.copiadas === 1 ? '' : 's'} copiada{r.copiadas === 1 ? '' : 's'}
                {r.omitidas > 0 && <span className="text-neutral-500"> · {r.omitidas} omitida{r.omitidas === 1 ? '' : 's'} (ya existían)</span>}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="space-y-5">
          <p className="text-sm text-neutral-500">
            Se copia lo que está guardado en <span className="font-medium text-neutral-700">{origen?.nombre}</span>. Los insumos dados de baja no se copian.
          </p>

          <div>
            <p className="text-sm font-medium text-neutral-600 mb-1.5">¿Qué se copia?</p>
            <div className="grid grid-cols-2 gap-2">
              <Opcion activa={alcance === 'una'} onClick={() => setAlcance('una')}>
                Solo esta receta
                <span className="block text-xs font-normal text-neutral-500 truncate">{nombre}</span>
              </Opcion>
              <Opcion activa={alcance === 'todas'} onClick={() => setAlcance('todas')}>
                Todas las recetas de {PLURAL[lugar.origen]}
              </Opcion>
            </div>
          </div>

          <div>
            <p className="text-sm font-medium text-neutral-600 mb-1.5">Si ya existe en la sucursal destino</p>
            <div className="grid grid-cols-2 gap-2">
              <Opcion activa={modo === 'reemplazar'} onClick={() => setModo('reemplazar')}>
                Reemplazarla
              </Opcion>
              <Opcion activa={modo === 'omitir'} onClick={() => setModo('omitir')}>
                Dejar la que tiene
              </Opcion>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <p className="text-sm font-medium text-neutral-600">Sucursales destino ({destinoIds.length})</p>
              <button type="button" onClick={() => setDestinoIds(todas ? [] : destinos.map((s) => s.id))} className="text-sm font-medium text-[var(--c-primario)]">
                {todas ? 'Quitar todas' : 'Elegir todas'}
              </button>
            </div>
            <ul className="rounded-2xl border border-neutral-200 divide-y divide-neutral-100 max-h-56 overflow-y-auto">
              {destinos.map((s) => (
                <li key={s.id}>
                  <label className="flex items-center gap-3 px-4 min-h-12 cursor-pointer">
                    <input type="checkbox" checked={destinoIds.includes(s.id)} onChange={() => alternar(s.id)} className="size-4" />
                    <span className="text-sm">{s.nombre}</span>
                  </label>
                </li>
              ))}
            </ul>
          </div>

          <MensajeError error={error} />
        </div>
      )}
    </Modal>
  );
}