import Campo from '../../shared/Campo.jsx';
import { baseDeLinea, conSigno, formatearCantidad, medidaDe, numero, pasoDe, usaPresentacion } from './formatoInventario.js';

// linea: { insumoId, nombre, unidad, existencia, presentacion, enPresentaciones, cantidad, costo }
export default function EditorLineas({ lineas, onCambiar, etiquetaCantidad = 'Cantidad', conCosto = false, conDiferencia = false, avisarFaltante = false }) {
  const cambiar = (id, cambios) => onCambiar(lineas.map((l) => (l.insumoId === id ? { ...l, ...cambios } : l)));

  if (!lineas.length) return <p className="text-sm text-neutral-400 text-center py-4">Todavía no agregas insumos.</p>;

  return (
    <ul className="space-y-3">
      {lineas.map((l) => {
        const q = l.cantidad === '' ? null : Number(l.cantidad);
        const base = q !== null && Number.isFinite(q) ? baseDeLinea(l) : null;
        const dif = conDiferencia && base !== null ? base - l.existencia : null;
        const falta = avisarFaltante && base !== null && base > l.existencia;
        const medida = medidaDe(l);
        return (
          <li key={l.insumoId} className="rounded-2xl border border-neutral-200 bg-neutral-50 p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold truncate">{l.nombre}</p>
                <p className="text-xs text-neutral-500">Hay {formatearCantidad(l.existencia, l.unidad)}</p>
              </div>
              <button
                type="button"
                aria-label={`Quitar ${l.nombre}`}
                onClick={() => onCambiar(lineas.filter((x) => x.insumoId !== l.insumoId))}
                className="size-10 shrink-0 rounded-2xl bg-neutral-200/70 text-neutral-600"
              >
                ✕
              </button>
            </div>

            {l.presentacion && (
              <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-neutral-200/60">
                {[
                  [true, l.presentacion.nombre],
                  [false, l.unidad],
                ].map(([v, t]) => (
                  <button
                    key={String(v)}
                    type="button"
                    onClick={() => cambiar(l.insumoId, { enPresentaciones: v, costo: '' })}
                    className={`min-h-9 rounded-xl text-sm font-medium ${l.enPresentaciones === v ? 'bg-white shadow-sm' : 'text-neutral-500'}`}
                  >
                    En {t}
                  </button>
                ))}
              </div>
            )}

            <div className={`grid gap-3 ${conCosto ? 'grid-cols-2' : 'grid-cols-1'}`}>
              <Campo
                etiqueta={`${etiquetaCantidad} (${medida})`}
                type="number"
                inputMode="decimal"
                step={usaPresentacion(l) ? 'any' : pasoDe(l.unidad)}
                min="0"
                value={l.cantidad}
                onChange={(e) => cambiar(l.insumoId, { cantidad: e.target.value })}
                ayuda={usaPresentacion(l) && base !== null ? `= ${numero(base)} ${l.unidad}` : undefined}
                required
              />
              {conCosto && (
                <Campo
                  etiqueta={`Costo de cada ${medida} (opcional)`}
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  value={l.costo ?? ''}
                  onChange={(e) => cambiar(l.insumoId, { costo: e.target.value })}
                />
              )}
            </div>

            {dif !== null && (
              <p className={`text-sm ${Math.abs(dif) < 1e-9 ? 'text-neutral-500' : dif > 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                {Math.abs(dif) < 1e-9 ? 'Sin diferencia' : `Diferencia: ${conSigno(dif)} ${l.unidad}`}
              </p>
            )}
            {falta && <p className="text-sm text-red-600">No alcanza: solo hay {formatearCantidad(l.existencia, l.unidad)}</p>}
          </li>
        );
      })}
    </ul>
  );
}