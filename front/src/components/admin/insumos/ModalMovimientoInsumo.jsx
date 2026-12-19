import { useState } from 'react';
import { NOMBRES_MOVIMIENTO, TIPOS_CON_MOTIVO, esEntrada } from '@plataforma/calculos';
import Modal from '../../shared/Modal.jsx';
import Boton from '../../shared/Boton.jsx';
import Campo from '../../shared/Campo.jsx';
import Selector from '../../shared/Selector.jsx';
import MensajeError from '../../shared/MensajeError.jsx';
import * as svc from '../../../services/insumos.service.js';
import { contenidoDe, costoFino, costoPorBase, nuevaOperacion, numero } from './insumoForm.js';

const TIPOS = ['compra', 'conteo', 'merma', 'ajuste_entrada', 'ajuste_salida', 'inventario_inicial'];
const nombreTipo = (t) => (t === 'conteo' ? 'Conteo físico (lo que hay de verdad)' : NOMBRES_MOVIMIENTO[t]);

export default function ModalMovimientoInsumo({ insumo, unidades, sucursal, puedeVerCostos, moneda, onHecho, onCerrar }) {
  const [operacion] = useState(nuevaOperacion); // la misma en reintentos: nunca se registra dos veces
  const [tipo, setTipo] = useState('compra');
  const [enPres, setEnPres] = useState(true);
  const [cantidad, setCantidad] = useState('');
  const [costo, setCosto] = useState('');
  const [motivo, setMotivo] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  const c = contenidoDe(insumo, unidades);
  const conPresentacion = c > 1 && insumo.presentacion?.nombre;
  const usaPres = conPresentacion && enPres;
  const medida = usaPres ? insumo.presentacion.nombre.toLowerCase() : insumo.unidad;
  const actual = Number(insumo.existencia ?? 0);
  const q = Number(cantidad);
  const qBase = cantidad === '' ? null : usaPres ? q * c : q;
  const quedan = qBase === null ? null : tipo === 'conteo' ? qBase : esEntrada(tipo) ? actual + qBase : actual - qBase;
  const pideMotivo = TIPOS_CON_MOTIVO.includes(tipo);
  const conCosto = tipo === 'compra' && puedeVerCostos;
  const porBase = conCosto ? costoPorBase(costo, usaPres ? c : 1) : null;

  const registrar = async () => {
    setError('');
    if (cantidad === '' || !(tipo === 'conteo' ? q >= 0 : q > 0)) return setError('Escribe la cantidad');
    if (pideMotivo && motivo.trim().length < 3) return setError('Escribe el motivo');
    setGuardando(true);
    try {
      await svc.mover(insumo.id, {
        id: operacion,
        sucursalId: Number(sucursal.id),
        tipo,
        cantidad: q,
        enPresentaciones: Boolean(usaPres),
        ...(conCosto && costo !== '' ? { costo: Number(costo) } : {}),
        ...(motivo.trim() ? { motivo: motivo.trim() } : {}),
      });
      onHecho();
    } catch (e) {
      setError(e.message);
      setGuardando(false);
    }
  };

  return (
    <Modal
      abierto
      titulo={insumo.nombre}
      onCerrar={onCerrar}
      pie={
        <>
          <Boton variante="secundario" className="flex-1" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton className="flex-1" cargando={guardando} onClick={registrar}>
            Registrar
          </Boton>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-neutral-500">
          Hay {numero(actual)} {insumo.unidad} en {sucursal.nombre}
        </p>
        <Selector etiqueta="¿Qué pasó?" value={tipo} onChange={(e) => setTipo(e.target.value)}>
          {TIPOS.map((t) => (
            <option key={t} value={t}>
              {nombreTipo(t)}
            </option>
          ))}
        </Selector>

        {conPresentacion && (
          <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-neutral-100">
            {[
              [true, insumo.presentacion.nombre],
              [false, insumo.unidad],
            ].map(([v, t]) => (
              <button
                key={String(v)}
                type="button"
                onClick={() => setEnPres(v)}
                className={`min-h-10 rounded-xl text-sm font-medium ${enPres === v ? 'bg-white shadow-sm' : 'text-neutral-500'}`}
              >
                En {t}
              </button>
            ))}
          </div>
        )}

        <Campo
          etiqueta={tipo === 'conteo' ? `¿Cuánto hay? (${medida})` : `Cantidad (${medida})`}
          type="number"
          inputMode="decimal"
          step="any"
          min="0"
          value={cantidad}
          onChange={(e) => setCantidad(e.target.value)}
          ayuda={usaPres && qBase !== null ? `= ${numero(qBase)} ${insumo.unidad}` : undefined}
        />

        {conCosto && (
          <Campo
            etiqueta={`Costo de cada ${medida} (opcional)`}
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            value={costo}
            onChange={(e) => setCosto(e.target.value)}
            ayuda={porBase !== null ? `${costoFino(porBase, moneda)} por ${insumo.unidad}. Se recalcula el costo promedio.` : 'Vacío = no cambia el costo'}
          />
        )}

        {(pideMotivo || tipo === 'conteo') && (
          <Campo etiqueta={pideMotivo ? 'Motivo *' : 'Nota (opcional)'} value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} />
        )}

        {quedan !== null && (
          <div className="rounded-2xl bg-neutral-50 border border-neutral-200 p-4 flex items-center justify-between">
            <span className="text-sm text-neutral-600">Quedarán</span>
            <span className={`text-xl font-semibold ${quedan < 0 ? 'text-red-600' : ''}`}>
              {numero(quedan)} {insumo.unidad}
            </span>
          </div>
        )}

        <MensajeError error={error} />
      </div>
    </Modal>
  );
}