import { useState } from 'react';
import Modal from '../../shared/Modal.jsx';
import Boton from '../../shared/Boton.jsx';
import Selector from '../../shared/Selector.jsx';
import MensajeError from '../../shared/MensajeError.jsx';
import * as svc from '../../../services/recetas.service.js';

const EMPRESA = 'empresa';

// Regla del servidor: se copia desde la general hacia cualquier lugar, o dentro de la misma sucursal
export default function ModalCopiarReceta({ servicio, origen, sucursales, puedeEditarEmpresa, onCopiado, onCerrar }) {
  const lugares =
    origen.sucursalId == null
      ? [
          ...(puedeEditarEmpresa ? [{ valor: EMPRESA, nombre: 'Receta general' }] : []),
          ...sucursales.map((s) => ({ valor: String(s.id), nombre: `Solo en ${s.nombre}` })),
        ]
      : sucursales.filter((s) => s.id === origen.sucursalId).map((s) => ({ valor: String(s.id), nombre: `Solo en ${s.nombre}` }));

  const [lugar, setLugar] = useState(lugares[0]?.valor ?? '');
  const [tipoId, setTipoId] = useState('');
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  const sucursalDestino = lugar === EMPRESA ? null : Number(lugar);
  const tipos = servicio.tipos.filter((t) => !(Number(t.id) === Number(origen.tipoArticuloId) && sucursalDestino === origen.sucursalId));
  const tipo = tipos.find((t) => String(t.id) === String(tipoId)) ?? tipos[0];

  const copiar = async () => {
    setError('');
    setGuardando(true);
    try {
      const destino = { sucursalId: sucursalDestino, tipoArticuloId: Number(tipo.id) };
      await svc.copiar(servicio.id, { origen, destino });
      onCopiado(destino);
    } catch (e) {
      setError(e.message);
      setGuardando(false);
    }
  };

  const sinDestino = !lugares.length || !tipo;

  return (
    <Modal
      abierto
      titulo="Copiar receta"
      onCerrar={onCerrar}
      pie={
        <>
          <Boton variante="secundario" className="flex-1" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton className="flex-1" disabled={sinDestino} cargando={guardando} onClick={copiar}>
            Copiar
          </Boton>
        </>
      }
    >
      {sinDestino ? (
        <p className="text-neutral-600">No hay otro lugar a donde copiar esta receta.</p>
      ) : (
        <div className="space-y-4">
          <Selector etiqueta="¿A dónde?" value={lugar} onChange={(e) => setLugar(e.target.value)}>
            {lugares.map((l) => (
              <option key={l.valor} value={l.valor}>
                {l.nombre}
              </option>
            ))}
          </Selector>
          <Selector etiqueta="Tipo de artículo" value={tipo?.id ?? ''} onChange={(e) => setTipoId(e.target.value)}>
            {tipos.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nombre}
              </option>
            ))}
          </Selector>
          <p className="text-sm text-amber-700">Si el destino ya tiene receta, se reemplaza. Los insumos dados de baja no se copian.</p>
          <MensajeError error={error} />
        </div>
      )}
    </Modal>
  );
}