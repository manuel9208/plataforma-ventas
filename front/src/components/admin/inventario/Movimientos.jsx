import { NOMBRES_MOVIMIENTO, TIPOS_MOVIMIENTO } from '@plataforma/calculos';
import { useAuth } from '../../../context/AuthContext.jsx';
import MensajeError from '../../shared/MensajeError.jsx';
import Paginacion from './Paginacion.jsx';
import { formatearMoneda } from '../../../utils/formato.js';
import { conSigno, formatearCantidad, formatearFecha } from './formatoInventario.js';
import { useMovimientos } from './useMovimientos.js';

const CAMPO = 'flex-1 min-w-0 min-h-11 px-3 rounded-2xl bg-white border border-neutral-300 text-sm outline-none focus:border-[var(--c-primario)]';

// Kardex de la sucursal. "insumo" llega cuando se entra desde Existencias.
export default function Movimientos({ sucursalId, insumo, onQuitarInsumo, puedeVerCostos }) {
  const { empresa } = useAuth();
  const h = useMovimientos(sucursalId, insumo?.id);
  const d = h.datos;

  return (
    <>
      {insumo && (
        <div className="flex items-center gap-2 mb-3">
          <span className="text-sm px-3 py-1.5 rounded-full bg-neutral-200 flex items-center gap-2">
            {insumo.nombre}
            <button type="button" aria-label="Ver todos los insumos" onClick={onQuitarInsumo} className="text-neutral-500">
              ✕
            </button>
          </span>
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-2 mb-4">
        <select aria-label="Tipo" value={h.f.tipo} onChange={(e) => h.cambiar({ tipo: e.target.value })} className={CAMPO}>
          <option value="">Todos los movimientos</option>
          {TIPOS_MOVIMIENTO.map((t) => (
            <option key={t} value={t}>
              {NOMBRES_MOVIMIENTO[t] ?? t}
            </option>
          ))}
        </select>
        <div className="flex gap-2 flex-1">
          <input type="date" aria-label="Desde" value={h.f.desde} onChange={(e) => h.cambiar({ desde: e.target.value })} className={CAMPO} />
          <input type="date" aria-label="Hasta" value={h.f.hasta} onChange={(e) => h.cambiar({ hasta: e.target.value })} className={CAMPO} />
        </div>
      </div>

      {h.error && (
        <div className="mb-4">
          <MensajeError error={h.error} />
        </div>
      )}

      {!d && h.cargando ? (
        <p className="text-center text-neutral-400 py-10">Cargando…</p>
      ) : !d?.datos.length ? (
        <p className="text-center text-neutral-400 py-10">No hay movimientos con estos filtros.</p>
      ) : (
        <ul className={`space-y-3 transition ${h.cargando ? 'opacity-60' : ''}`}>
          {d.datos.map((m) => (
            <li key={m.id} className="bg-white rounded-2xl p-4 shadow-sm border border-neutral-200/70">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold truncate">{m.insumo}</p>
                  <p className="text-sm text-neutral-500">
                    {m.nombreTipo}
                    {m.folio ? ` · Folio ${m.folio}` : ''}
                  </p>
                </div>
                <p className={`text-lg font-semibold shrink-0 ${m.cantidad < 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                  {conSigno(m.cantidad)} <span className="text-xs font-normal text-neutral-500">{m.unidad}</span>
                </p>
              </div>
              <p className="text-sm text-neutral-600 mt-2">
                Había {formatearCantidad(m.anterior)} → quedó {formatearCantidad(m.nueva)}
              </p>
              {m.motivo && <p className="text-sm text-neutral-500 mt-1">“{m.motivo}”</p>}
              <p className="text-xs text-neutral-400 mt-2">
                {formatearFecha(m.creadoEn, m.zonaHoraria)}
                {m.quien ? ` · ${m.quien}` : ''}
                {puedeVerCostos && m.costoUnitario != null ? ` · Costo ${formatearMoneda(m.costoUnitario, empresa.moneda)} / ${m.unidad}` : ''}
              </p>
            </li>
          ))}
        </ul>
      )}

      <Paginacion pagina={h.f.pagina} totalPaginas={h.totalPaginas} onPagina={h.irAPagina} />
    </>
  );
}