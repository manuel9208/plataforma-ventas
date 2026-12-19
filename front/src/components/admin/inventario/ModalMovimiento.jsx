import { useState } from 'react';
import Modal from '../../shared/Modal.jsx';
import Boton from '../../shared/Boton.jsx';
import Campo from '../../shared/Campo.jsx';
import Selector from '../../shared/Selector.jsx';
import MensajeError from '../../shared/MensajeError.jsx';
import BuscadorInsumo from './BuscadorInsumo.jsx';
import EditorLineas from './EditorLineas.jsx';
import * as svc from '../../../services/inventario.service.js';
import { lineaDesde, nuevoId, usaPresentacion, validarLineas } from './formatoInventario.js';

// Entradas y salidas a mano: inventario inicial, compra, ajustes y merma
export default function ModalMovimiento({ opciones, sucursalId, onListo, onCerrar }) {
  const [id] = useState(nuevoId);
  const [tipo, setTipo] = useState(opciones.tipos[0]?.id ?? '');
  const [motivo, setMotivo] = useState('');
  const [lineas, setLineas] = useState([]);
  const [error, setError] = useState('');
  const [detalles, setDetalles] = useState([]);
  const [guardando, setGuardando] = useState(false);

  const t = opciones.tipos.find((x) => x.id === tipo);
  const conCosto = tipo === 'compra' && opciones.puedeVerCostos;
  const sucursal = opciones.sucursales.find((s) => s.id === sucursalId)?.nombre ?? '';

  const enviar = async (e) => {
    e.preventDefault();
    setError('');
    setDetalles([]);
    const m = motivo.trim();
    const aviso =
      validarLineas(lineas) ||
      (t?.pideMotivo && m.length < 3 ? 'Escribe el motivo (mínimo 3 letras)' : '') ||
      (m && m.length < 3 ? 'El motivo necesita mínimo 3 letras' : '');
    if (aviso) {
      setError(aviso);
      return;
    }
    setGuardando(true);
    try {
      const r = await svc.registrarMovimiento({
        id,
        sucursalId,
        tipo,
        ...(m ? { motivo: m } : {}),
        lineas: lineas.map((l) => ({
          insumoId: l.insumoId,
          cantidad: Number(l.cantidad),
          enPresentaciones: usaPresentacion(l),
          ...(conCosto && l.costo !== '' ? { costo: Number(l.costo) } : {}),
        })),
      });
      onListo({ titulo: t?.nombre ?? 'Movimiento guardado', ...r });
    } catch (err) {
      setError(err.message);
      setDetalles(err.detalles || []);
      setGuardando(false);
    }
  };

  return (
    <Modal
      abierto
      ancho="sm:max-w-2xl"
      titulo="Entrada o salida"
      onCerrar={onCerrar}
      pie={
        <>
          <Boton variante="secundario" className="flex-1" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" form="form-movimiento" className="flex-1" cargando={guardando}>
            Guardar
          </Boton>
        </>
      }
    >
      <form id="form-movimiento" onSubmit={enviar} className="space-y-5">
        <Selector etiqueta="¿Qué pasó?" value={tipo} onChange={(e) => setTipo(e.target.value)}>
          {opciones.tipos.map((x) => (
            <option key={x.id} value={x.id}>
              {x.nombre} ({x.entrada ? 'entra' : 'sale'})
            </option>
          ))}
        </Selector>
        <p className="text-sm text-neutral-500 -mt-3">
          {t?.entrada ? 'Se suma' : 'Se descuenta'} en <span className="font-medium text-neutral-700">{sucursal}</span>.
        </p>

        <Campo
          etiqueta={t?.pideMotivo ? 'Motivo *' : 'Motivo (opcional)'}
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          maxLength={200}
          placeholder={t?.pideMotivo ? 'Ejemplo: se derramó un galón' : ''}
        />

        <BuscadorInsumo sucursalId={sucursalId} excluir={lineas.map((l) => l.insumoId)} onElegir={(i) => setLineas((l) => [...l, lineaDesde(i)])} />
        <EditorLineas lineas={lineas} onCambiar={setLineas} conCosto={conCosto} avisarFaltante={t && !t.entrada} />

        <MensajeError error={error} detalles={detalles} />
      </form>
    </Modal>
  );
}