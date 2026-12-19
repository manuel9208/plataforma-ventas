import { useEffect, useState } from 'react';
import Modal from '../../shared/Modal.jsx';
import Boton from '../../shared/Boton.jsx';
import MensajeError from '../../shared/MensajeError.jsx';
import * as svc from '../../../services/insumos.service.js';
import { fechaLocal, numero } from './insumoForm.js';

const LIMITE = 20;

export default function HistorialInsumo({ insumo, sucursal, onCerrar }) {
  const [pagina, setPagina] = useState(1);
  const [datos, setDatos] = useState([]);
  const [total, setTotal] = useState(0);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let vivo = true;
    setCargando(true);
    svc
      .movimientos(insumo.id, { sucursalId: sucursal.id, pagina, limite: LIMITE })
      .then((r) => {
        if (!vivo) return;
        setDatos(r.datos);
        setTotal(r.total);
        setError('');
      })
      .catch((e) => vivo && setError(e.message))
      .finally(() => vivo && setCargando(false));
    return () => {
      vivo = false;
    };
  }, [insumo.id, sucursal.id, pagina]);

  const paginas = Math.max(1, Math.ceil(total / LIMITE));

  return (
    <Modal
      abierto
      titulo={`Historial · ${insumo.nombre}`}
      onCerrar={onCerrar}
      pie={
        <Boton variante="secundario" className="flex-1" onClick={onCerrar}>
          Cerrar
        </Boton>
      }
    >
      <p className="text-sm text-neutral-500 mb-3">{sucursal.nombre}</p>
      {error && <MensajeError error={error} />}
      {cargando && !datos.length ? (
        <p className="text-center text-neutral-400 py-8">Cargando…</p>
      ) : !datos.length ? (
        <p className="text-center text-neutral-400 py-8">Sin movimientos.</p>
      ) : (
        <ul className="divide-y divide-neutral-100">
          {datos.map((m) => {
            const entra = Number(m.cantidad) > 0;
            return (
              <li key={m.id} className="py-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium">{m.nombreTipo ?? m.tipo}</p>
                  <p className="text-xs text-neutral-500">
                    {fechaLocal(m.creadoEn, m.zonaHoraria)}
                    {m.quien ? ` · ${m.quien}` : ''}
                    {m.folio ? ` · Venta ${m.folio}` : ''}
                  </p>
                  {m.motivo && <p className="text-xs text-neutral-500 mt-0.5 truncate">{m.motivo}</p>}
                </div>
                <div className="text-right shrink-0">
                  <p className={`font-semibold ${entra ? 'text-emerald-600' : 'text-red-600'}`}>
                    {entra ? '+' : ''}
                    {numero(m.cantidad)} {insumo.unidad}
                  </p>
                  <p className="text-xs text-neutral-500">
                    Quedó {numero(m.nueva)}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {paginas > 1 && (
        <div className="flex items-center justify-between mt-4">
          <Boton compacto variante="secundario" disabled={pagina <= 1} onClick={() => setPagina(pagina - 1)}>
            Anterior
          </Boton>
          <span className="text-sm text-neutral-500">
            {pagina} de {paginas}
          </span>
          <Boton compacto variante="secundario" disabled={pagina >= paginas} onClick={() => setPagina(pagina + 1)}>
            Siguiente
          </Boton>
        </div>
      )}
    </Modal>
  );
}