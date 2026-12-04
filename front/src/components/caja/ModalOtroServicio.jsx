import { useAuth } from '../../context/AuthContext.jsx';
import { formatearMoneda } from '../../utils/formato.js';
import Modal from '../shared/Modal.jsx';
import Campo from '../shared/Campo.jsx';
import MensajeError from '../shared/MensajeError.jsx';
import { useServiciosPorTipo } from './useServiciosPorTipo.js';

// Muestra TODOS los servicios con precio para el tipo de artículo, agrupados por departamento.
// La prop "catalogo" se sigue recibiendo para no tocar a quien abre esta ventana, pero ya no se usa.
export default function ModalOtroServicio({ tipoArticuloId, tipoNombre, onElegir, onCerrar }) {
  const { empresa } = useAuth();
  const { grupos, cargando, error, buscar, setBuscar } = useServiciosPorTipo(tipoArticuloId);

  return (
    <Modal abierto titulo={`Otro servicio · ${tipoNombre}`} onCerrar={onCerrar}>
      <div className="space-y-4">
        <Campo etiqueta="Buscar servicio" value={buscar} onChange={(e) => setBuscar(e.target.value)} autoFocus />
        <MensajeError error={error} />

        {cargando ? (
          <p className="text-center text-neutral-400 py-6">Cargando…</p>
        ) : grupos.length === 0 ? (
          <p className="text-center text-neutral-400 py-6">
            {buscar ? `No encontramos "${buscar}".` : 'No hay servicios para este tipo de artículo.'}
          </p>
        ) : (
          grupos.map((g) => (
            <section key={g.departamento}>
              <h4 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--c-acento)] mb-2">{g.departamento}</h4>
              <ul className="space-y-2">
                {g.items.map(({ s, p }) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => onElegir(s, p)}
                      className="w-full min-h-14 px-4 rounded-2xl border border-[var(--c-borde)] bg-white flex items-center justify-between gap-3 text-left transition hover:border-[var(--c-acento)] active:scale-[0.98]"
                    >
                      <span className="block font-medium truncate min-w-0">{s.nombre}</span>
                      <span className="font-semibold shrink-0">{formatearMoneda(p.precio, empresa.moneda)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </Modal>
  );
}