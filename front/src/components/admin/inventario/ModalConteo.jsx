import { useState } from 'react';
import Modal from '../../shared/Modal.jsx';
import Boton from '../../shared/Boton.jsx';
import Campo from '../../shared/Campo.jsx';
import MensajeError from '../../shared/MensajeError.jsx';
import BuscadorInsumo from './BuscadorInsumo.jsx';
import EditorLineas from './EditorLineas.jsx';
import * as svc from '../../../services/inventario.service.js';
import { lineaDesde, nuevoId, usaPresentacion, validarLineas } from './formatoInventario.js';

// Conteo físico: cada existencia queda igual a lo que se contó
export default function ModalConteo({ opciones, sucursalId, onListo, onCerrar }) {
  const [id] = useState(nuevoId);
  const [motivo, setMotivo] = useState('');
  const [lineas, setLineas] = useState([]);
  const [error, setError] = useState('');
  const [detalles, setDetalles] = useState([]);
  const [guardando, setGuardando] = useState(false);
  const sucursal = opciones.sucursales.find((s) => s.id === sucursalId)?.nombre ?? '';

  const enviar = async (e) => {
    e.preventDefault();
    setError('');
    setDetalles([]);
    const m = motivo.trim();
    const aviso = validarLineas(lineas, { permiteCero: true }) || (m && m.length < 3 ? 'El motivo necesita mínimo 3 letras' : '');
    if (aviso) {
      setError(aviso);
      return;
    }
    setGuardando(true);
    try {
      const r = await svc.registrarConteo({
        id,
        sucursalId,
        ...(m ? { motivo: m } : {}),
        lineas: lineas.map((l) => ({ insumoId: l.insumoId, contado: Number(l.cantidad), enPresentaciones: usaPresentacion(l) })),
      });
      onListo({ titulo: 'Conteo guardado', ...r });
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
      titulo={`Conteo en ${sucursal}`}
      onCerrar={onCerrar}
      pie={
        <>
          <Boton variante="secundario" className="flex-1" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" form="form-conteo" className="flex-1" cargando={guardando}>
            Guardar conteo
          </Boton>
        </>
      }
    >
      <form id="form-conteo" onSubmit={enviar} className="space-y-5">
        <p className="text-sm text-neutral-500">Escribe lo que contaste en el almacén. El sistema ajusta la diferencia y la deja registrada.</p>
        <Campo etiqueta="Motivo (opcional)" value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={200} placeholder="Conteo físico" />
        <BuscadorInsumo
          sucursalId={sucursalId}
          excluir={lineas.map((l) => l.insumoId)}
          onElegir={(i) => setLineas((l) => [...l, lineaDesde(i)])}
          etiqueta="Insumo contado"
        />
        <EditorLineas lineas={lineas} onCambiar={setLineas} etiquetaCantidad="Contaste" conDiferencia />
        <MensajeError error={error} detalles={detalles} />
      </form>
    </Modal>
  );
}