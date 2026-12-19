import { useEffect, useState } from 'react';
import * as svc from '../../../services/inventario.service.js';
import { formatearCantidad } from './formatoInventario.js';

// Busca insumos activos del catálogo; muestra cuánto hay en esa sucursal
export default function BuscadorInsumo({ sucursalId, excluir = [], onElegir, etiqueta = 'Agregar insumo' }) {
  const [texto, setTexto] = useState('');
  const [resultados, setResultados] = useState([]);
  const [buscando, setBuscando] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const t = texto.trim();
    if (t.length < 2 || !sucursalId) {
      setResultados([]);
      return undefined;
    }
    let vivo = true;
    setBuscando(true);
    const reloj = setTimeout(async () => {
      try {
        const r = await svc.existencias({ sucursalId, buscar: t, limite: 8, pagina: 1 });
        if (!vivo) return;
        setResultados(r.datos);
        setError('');
      } catch (e) {
        if (vivo) setError(e.message);
      } finally {
        if (vivo) setBuscando(false);
      }
    }, 300);
    return () => {
      vivo = false;
      clearTimeout(reloj);
    };
  }, [texto, sucursalId]);

  const visibles = resultados.filter((i) => !excluir.includes(i.insumoId));
  const elegir = (i) => {
    onElegir(i);
    setTexto('');
    setResultados([]);
  };

  return (
    <div>
      <span className="block text-sm font-medium text-neutral-600 mb-1.5">{etiqueta}</span>
      <input
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            if (visibles.length === 1) elegir(visibles[0]);
          }
        }}
        placeholder="Escribe nombre o código del insumo"
        className="w-full min-h-12 px-4 rounded-2xl bg-white border border-neutral-300 outline-none focus:border-[var(--c-primario)]"
      />
      {texto.trim().length >= 2 && (
        <ul className="mt-2 rounded-2xl border border-neutral-200 bg-white divide-y divide-neutral-100 overflow-hidden">
          {visibles.length === 0 && <li className="px-4 py-3 text-sm text-neutral-400">{buscando ? 'Buscando…' : error || 'Sin resultados'}</li>}
          {visibles.map((i) => (
            <li key={i.insumoId}>
              <button
                type="button"
                onClick={() => elegir(i)}
                className="w-full min-h-12 px-4 py-2 flex items-center justify-between gap-3 text-left hover:bg-neutral-50"
              >
                <span className="min-w-0">
                  <span className="block font-medium truncate">{i.nombre}</span>
                  {i.codigo && <span className="block text-xs text-neutral-500">{i.codigo}</span>}
                </span>
                <span className="text-sm text-neutral-500 shrink-0">Hay {formatearCantidad(i.existencia, i.unidad)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}