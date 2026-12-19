import { useState } from 'react';
import Modal from '../../shared/Modal.jsx';
import Boton from '../../shared/Boton.jsx';
import Campo from '../../shared/Campo.jsx';
import MensajeError from '../../shared/MensajeError.jsx';
import SelectorSucursal from './SelectorSucursal.jsx';
import BuscadorInsumo from './BuscadorInsumo.jsx';
import EditorLineas from './EditorLineas.jsx';
import * as svc from '../../../services/inventario.service.js';
import { lineaDesde, nuevoId, usaPresentacion, validarLineas } from './formatoInventario.js';

// Sale de una sucursal y entra a la otra en la misma operación
export default function ModalTraspaso({ opciones, sucursalId, onListo, onCerrar }) {
  const { sucursales } = opciones;
  const [id] = useState(nuevoId);
  const [origenId, setOrigenId] = useState(sucursalId);
  const [destinoId, setDestinoId] = useState(() => sucursales.find((s) => s.id !== sucursalId)?.id ?? null);
  const [motivo, setMotivo] = useState('');
  const [lineas, setLineas] = useState([]);
  const [error, setError] = useState('');
  const [detalles, setDetalles] = useState([]);
  const [guardando, setGuardando] = useState(false);

  // La existencia mostrada es la del origen: al cambiarlo se empieza de nuevo
  const cambiarOrigen = (idNuevo) => {
    setOrigenId(idNuevo);
    setLineas([]);
    if (destinoId === idNuevo) setDestinoId(sucursales.find((s) => s.id !== idNuevo)?.id ?? null);
  };

  const enviar = async (e) => {
    e.preventDefault();
    setError('');
    setDetalles([]);
    const m = motivo.trim();
    const aviso =
      (!destinoId || destinoId === origenId ? 'Elige dos sucursales distintas' : '') ||
      validarLineas(lineas) ||
      (m && m.length < 3 ? 'El motivo necesita mínimo 3 letras' : '');
    if (aviso) {
      setError(aviso);
      return;
    }
    setGuardando(true);
    try {
      const r = await svc.registrarTraspaso({
        id,
        origenId,
        destinoId,
        ...(m ? { motivo: m } : {}),
        lineas: lineas.map((l) => ({ insumoId: l.insumoId, cantidad: Number(l.cantidad), enPresentaciones: usaPresentacion(l) })),
      });
      onListo({ titulo: 'Traspaso guardado', ...r });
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
      titulo="Traspaso entre sucursales"
      onCerrar={onCerrar}
      pie={
        <>
          <Boton variante="secundario" className="flex-1" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" form="form-traspaso" className="flex-1" cargando={guardando}>
            Traspasar
          </Boton>
        </>
      }
    >
      <form id="form-traspaso" onSubmit={enviar} className="space-y-5">
        <div className="space-y-3">
          <SelectorSucursal sucursales={sucursales} valor={origenId} onCambiar={cambiarOrigen} etiqueta="Sale de" />
          <SelectorSucursal sucursales={sucursales} valor={destinoId} onCambiar={setDestinoId} etiqueta="Entra a" excluir={origenId} />
        </div>
        <Campo etiqueta="Motivo (opcional)" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} />
        <BuscadorInsumo sucursalId={origenId} excluir={lineas.map((l) => l.insumoId)} onElegir={(i) => setLineas((l) => [...l, lineaDesde(i)])} />
        <EditorLineas lineas={lineas} onCambiar={setLineas} avisarFaltante />
        <MensajeError error={error} detalles={detalles} />
      </form>
    </Modal>
  );
}