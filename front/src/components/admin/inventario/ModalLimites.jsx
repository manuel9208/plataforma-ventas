import { useState } from 'react';
import Modal from '../../shared/Modal.jsx';
import Boton from '../../shared/Boton.jsx';
import Campo from '../../shared/Campo.jsx';
import MensajeError from '../../shared/MensajeError.jsx';
import * as svc from '../../../services/inventario.service.js';
import { numero } from './formatoInventario.js';

const r4 = (v) => Math.round(Number(v) * 10000) / 10000;

// Mínimo y máximo de un insumo en UNA sucursal
export default function ModalLimites({ insumo, sucursalId, sucursalNombre, onListo, onCerrar }) {
  const contenido = Number(insumo.presentacion?.contenidoBase) || null;
  const [enPres, setEnPres] = useState(false);
  const [minimo, setMinimo] = useState(String(insumo.stockMinimo ?? 0));
  const [maximo, setMaximo] = useState(insumo.stockMaximo == null ? '' : String(insumo.stockMaximo));
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  const medida = enPres ? insumo.presentacion.nombre.toLowerCase() : insumo.unidad;
  const aBase = (t) => (t === '' || !enPres ? null : r4(Number(t) * contenido));

  // Al cambiar de medida se convierten los números que ya estaban escritos
  const cambiarMedida = (aPresentaciones) => {
    if (aPresentaciones === enPres) return;
    const convertir = (t) => (t === '' ? '' : String(r4(aPresentaciones ? Number(t) / contenido : Number(t) * contenido)));
    setMinimo((t) => convertir(t));
    setMaximo((t) => convertir(t));
    setEnPres(aPresentaciones);
  };

  const enviar = async (e) => {
    e.preventDefault();
    setError('');
    const min = Number(minimo || 0);
    const max = maximo === '' ? null : Number(maximo);
    if (!(min >= 0)) return setError('El mínimo no es válido');
    if (max !== null && !(max >= min)) return setError('El máximo no puede ser menor al mínimo');
    setGuardando(true);
    try {
      await svc.guardarLimites(insumo.insumoId, { sucursalId, stockMinimo: min, stockMaximo: max, enPresentaciones: enPres });
      onListo();
    } catch (err) {
      setError(err.message);
      setGuardando(false);
    }
  };

  return (
    <Modal
      abierto
      titulo={`Mínimo y máximo · ${insumo.nombre}`}
      onCerrar={onCerrar}
      pie={
        <>
          <Boton variante="secundario" className="flex-1" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" form="form-limites" className="flex-1" cargando={guardando}>
            Guardar
          </Boton>
        </>
      }
    >
      <form id="form-limites" onSubmit={enviar} className="space-y-4">
        <p className="text-sm text-neutral-500">
          Solo aplica en <span className="font-medium text-neutral-700">{sucursalNombre}</span>.
        </p>

        {contenido && (
          <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-neutral-100">
            {[
              [true, insumo.presentacion.nombre],
              [false, insumo.unidad],
            ].map(([v, t]) => (
              <button
                key={String(v)}
                type="button"
                onClick={() => cambiarMedida(v)}
                className={`min-h-10 rounded-xl text-sm font-medium ${enPres === v ? 'bg-white shadow-sm' : 'text-neutral-500'}`}
              >
                En {t}
              </button>
            ))}
          </div>
        )}

        <Campo
          etiqueta={`Avísame cuando queden ${enPres ? 'menos de' : 'menos de'} (${medida})`}
          type="number"
          inputMode="decimal"
          step="any"
          min="0"
          value={minimo}
          onChange={(e) => setMinimo(e.target.value)}
          ayuda={enPres && Number(minimo) > 0 ? `= ${numero(aBase(minimo))} ${insumo.unidad}` : '0 = sin aviso'}
          required
        />
        <Campo
          etiqueta={`Máximo recomendado (${medida}) · opcional`}
          type="number"
          inputMode="decimal"
          step="any"
          min="0"
          value={maximo}
          onChange={(e) => setMaximo(e.target.value)}
          placeholder="Sin límite superior"
          ayuda={enPres && maximo !== '' ? `= ${numero(aBase(maximo))} ${insumo.unidad}` : undefined}
        />
        <MensajeError error={error} />
      </form>
    </Modal>
  );
}