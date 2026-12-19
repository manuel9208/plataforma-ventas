import Modal from '../../shared/Modal.jsx';
import Boton from '../../shared/Boton.jsx';
import { formatearCantidad } from './formatoInventario.js';

const cambio = (x) => (x?.movido ? `${formatearCantidad(x.anterior)} → ${formatearCantidad(x.nueva)}` : 'Sin cambio');
const texto = (m) => (m.origen ? `Sale ${cambio(m.origen)} · Entra ${cambio(m.destino)}` : cambio(m));

// aviso: { titulo, repetido, movimientos }
export default function AvisoListo({ aviso, onCerrar }) {
  if (!aviso) return null;
  return (
    <Modal
      abierto
      titulo={aviso.titulo}
      onCerrar={onCerrar}
      pie={
        <Boton className="flex-1" onClick={onCerrar}>
          Listo
        </Boton>
      }
    >
      {aviso.repetido ? (
        <p className="text-neutral-600">Esta operación ya se había guardado. No se registró dos veces.</p>
      ) : (
        <ul className="divide-y divide-neutral-100">
          {(aviso.movimientos ?? []).map((m) => (
            <li key={m.insumoId} className="py-3 flex items-center justify-between gap-3">
              <span className="font-medium truncate">{m.nombre}</span>
              <span className="text-sm text-neutral-600 shrink-0">{texto(m)}</span>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}