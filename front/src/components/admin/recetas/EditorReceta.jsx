import { useMemo, useState } from 'react';
import Boton from '../../shared/Boton.jsx';
import Campo from '../../shared/Campo.jsx';
import Selector from '../../shared/Selector.jsx';
import MensajeError from '../../shared/MensajeError.jsx';
import { formatearMoneda } from '../../../utils/formato.js';
import { armarRenglones, costoEnPantalla, desdeReceta, firma, renglonNuevo, revisar } from './recetaForm.js';

const MAX_RENGLONES = 50;

// Se monta con una key por receta: al guardar o cambiar de receta empieza limpio
export default function EditorReceta({ receta, insumos, puedeVerCostos, moneda, onGuardar, onReplicar }) {
  const [lista, setLista] = useState(() => desdeReceta(receta));
  const [original] = useState(() => firma(desdeReceta(receta)));
  const [error, setError] = useState('');
  const [detalles, setDetalles] = useState([]);
  const [guardando, setGuardando] = useState(false);

  // Insumos activos del catálogo + los de la receta (que pueden estar dados de baja)
  const insumosPorId = useMemo(() => {
    const m = new Map();
    for (const r of receta?.renglones ?? []) {
      m.set(Number(r.insumoId), { id: Number(r.insumoId), nombre: r.insumo, unidad: r.unidad, costo: r.sinCosto ? null : r.costoUnitario, activo: r.activo });
    }
    for (const i of insumos) {
      m.set(Number(i.id), { id: Number(i.id), nombre: i.nombre, unidad: i.unidad, costo: i.costo == null ? null : Number(i.costo), activo: true });
    }
    return m;
  }, [receta, insumos]);

  const costo = costoEnPantalla(lista, insumosPorId);
  const sucio = firma(lista) !== original;
  const usados = new Set(lista.map((r) => r.insumoId));
  const disponibles = insumos.filter((i) => !usados.has(Number(i.id)));

  const cambiar = (k, cambios) => setLista((l) => l.map((r) => (r._k === k ? { ...r, ...cambios } : r)));

  const guardar = async () => {
    setError('');
    setDetalles([]);
    const aviso = revisar(lista, insumosPorId);
    if (aviso) {
      setError(aviso);
      return;
    }
    setGuardando(true);
    try {
      await onGuardar(armarRenglones(lista));
    } catch (e) {
      setError(e.message);
      setDetalles(e.detalles || []);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <p className="font-semibold">{receta.nombre}</p>
        {receta.tipo && <p className="text-sm text-neutral-500">{receta.tipo}</p>}
      </div>

      {lista.length === 0 ? (
        <p className="text-center text-neutral-400 py-6">Esta receta no tiene insumos en esta sucursal.</p>
      ) : (
        <ul className="space-y-3">
          {lista.map((r) => {
            const ins = insumosPorId.get(r.insumoId);
            const linea = costo.porClave.get(r._k);
            return (
              <li key={r._k} className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-3 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold truncate">{ins?.nombre ?? `Insumo ${r.insumoId}`}</p>
                    {puedeVerCostos && (
                      <p className="text-xs text-neutral-500">
                        {ins?.costo == null ? 'Sin costo capturado' : `${formatearMoneda(ins.costo, moneda)} por ${ins.unidad}`}
                      </p>
                    )}
                    {ins?.activo === false && <p className="text-xs text-red-600 mt-1">Dado de baja: quítalo para poder guardar</p>}
                  </div>
                  <button
                    type="button"
                    aria-label={`Quitar ${ins?.nombre ?? 'insumo'}`}
                    onClick={() => setLista((l) => l.filter((x) => x._k !== r._k))}
                    className="size-10 shrink-0 rounded-2xl bg-neutral-200/70 text-neutral-600"
                  >
                    ✕
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Campo
                    etiqueta={`Cantidad${ins?.unidad ? ` (${ins.unidad})` : ''}`}
                    type="number"
                    inputMode="decimal"
                    step="any"
                    min="0"
                    value={r.cantidad}
                    onChange={(e) => cambiar(r._k, { cantidad: e.target.value })}
                  />
                  <Campo
                    etiqueta="Merma %"
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    max="100"
                    value={r.mermaPct}
                    onChange={(e) => cambiar(r._k, { mermaPct: e.target.value })}
                  />
                </div>
                {puedeVerCostos && linea && <p className="text-sm text-neutral-600">Cuesta {formatearMoneda(linea.costoConMerma, moneda)} por unidad</p>}
              </li>
            );
          })}
        </ul>
      )}

      {disponibles.length > 0 && lista.length < MAX_RENGLONES && (
        <Selector etiqueta="Agregar insumo" value="" onChange={(e) => e.target.value && setLista((l) => [...l, renglonNuevo(e.target.value)])}>
          <option value="">Elige un insumo…</option>
          {disponibles.map((i) => (
            <option key={i.id} value={i.id}>
              {i.nombre} ({i.unidad})
            </option>
          ))}
        </Selector>
      )}
      {insumos.length === 0 && <p className="text-sm text-neutral-500">Todavía no hay insumos dados de alta (pestaña Insumos).</p>}

      {puedeVerCostos && (
        <>
          <div className="rounded-2xl bg-neutral-50 border border-neutral-200 p-4 flex items-center justify-between">
            <span className="text-sm text-neutral-600">Costo por unidad vendida</span>
            <span className="text-xl font-semibold">{formatearMoneda(costo.total, moneda)}</span>
          </div>
          {costo.incompleta && <p className="text-xs text-amber-700">Uno o más insumos no tienen costo: el total está incompleto.</p>}
        </>
      )}

      <MensajeError error={error} detalles={detalles} />

      <div className="flex gap-2">
        <Boton variante="secundario" className="flex-1" disabled={!sucio || guardando} onClick={() => setLista(desdeReceta(receta))}>
          Deshacer
        </Boton>
        <Boton className="flex-1" disabled={!sucio} cargando={guardando} onClick={guardar}>
          Guardar receta
        </Boton>
      </div>

      {onReplicar && (
        <Boton variante="secundario" className="w-full" disabled={sucio || receta.renglones.length === 0} onClick={onReplicar}>
          Replicar a otras sucursales
        </Boton>
      )}
      {onReplicar && sucio && <p className="text-xs text-neutral-500 text-center -mt-2">Guarda los cambios antes de replicar.</p>}
    </div>
  );
}