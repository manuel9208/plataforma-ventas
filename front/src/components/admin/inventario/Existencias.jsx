import { useState } from 'react';
import { useAuth } from '../../../context/AuthContext.jsx';
import Boton from '../../shared/Boton.jsx';
import MensajeError from '../../shared/MensajeError.jsx';
import Paginacion from './Paginacion.jsx';
import ModalTraspaso from './ModalTraspaso.jsx';
import FilaExistencia from './FilaExistencia.jsx';
import AvisoListo from './AvisoListo.jsx';
import { formatearMoneda } from '../../../utils/formato.js';
import { numero } from './formatoInventario.js';
import { useExistencias } from './useExistencias.js';

const SELECT = 'flex-1 min-w-0 min-h-11 px-3 rounded-2xl bg-white border border-neutral-300 text-sm outline-none focus:border-[var(--c-primario)]';

function Resumen({ resumen, moneda }) {
  const tarjetas = [
    { texto: 'Insumos', valor: resumen.insumos },
    { texto: 'Por surtir', valor: resumen.porSurtir, clase: resumen.porSurtir ? 'text-amber-700' : '' },
    { texto: 'Agotados', valor: resumen.agotados, clase: resumen.agotados ? 'text-red-600' : '' },
    ...(resumen.valor !== undefined ? [{ texto: 'Valor a costo', valor: formatearMoneda(resumen.valor, moneda) }] : []),
  ];
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
      {tarjetas.map((t) => (
        <div key={t.texto} className="bg-white rounded-2xl p-4 border border-neutral-200/70 shadow-sm">
          <p className="text-xs text-neutral-500">{t.texto}</p>
          <p className={`text-xl font-semibold mt-1 ${t.clase ?? ''}`}>{t.valor}</p>
        </div>
      ))}
    </div>
  );
}

export default function Existencias({ opciones, sucursalId, onVerMovimientos }) {
  const { empresa } = useAuth();
  const h = useExistencias(sucursalId);
  const unidades = opciones.unidades ?? [];
  const [traspasando, setTraspasando] = useState(false);
  const [aviso, setAviso] = useState(null); // resultado del traspaso
  const [guardado, setGuardado] = useState(''); // mensaje al guardar una fila
  const d = h.datos;
  const sucursal = opciones.sucursales.find((s) => s.id === sucursalId)?.nombre ?? '';

  const traspasoListo = (r) => {
    setTraspasando(false);
    setAviso(r);
    h.recargar();
  };

  const filaGuardada = (mensaje) => {
    setGuardado(mensaje);
    h.recargar();
  };

  return (
    <>
      {opciones.puedeTraspasar && opciones.sucursales.length > 1 && (
        <div className="flex gap-2 mb-4">
          <Boton onClick={() => setTraspasando(true)}>Traspaso</Boton>
        </div>
      )}

      {d?.resumen && <Resumen resumen={d.resumen} moneda={empresa.moneda} />}

      <input
        value={h.f.buscar}
        onChange={(e) => h.cambiar({ buscar: e.target.value })}
        placeholder="Buscar por nombre o código"
        className="w-full min-h-12 px-4 mb-3 rounded-2xl bg-white border border-neutral-300 outline-none focus:border-[var(--c-primario)]"
      />
      <div className="flex gap-2 mb-4">
        <select aria-label="Estado" value={h.f.estado} onChange={(e) => h.cambiar({ estado: e.target.value })} className={SELECT}>
          <option value="todos">Todos</option>
          <option value="surtir">Por surtir</option>
          <option value="agotado">Agotados</option>
        </select>
      </div>

      {guardado && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-800">
          <span>{guardado}</span>
          <button type="button" aria-label="Cerrar aviso" onClick={() => setGuardado('')}>
            ✕
          </button>
        </div>
      )}
      {h.error && (
        <div className="mb-4">
          <MensajeError error={h.error} />
        </div>
      )}

      {!d && h.cargando ? (
        <p className="text-center text-neutral-400 py-10">Cargando…</p>
      ) : !d?.datos.length ? (
        <p className="text-center text-neutral-400 py-10">No hay insumos para mostrar. Da de alta insumos en la pestaña Insumos.</p>
      ) : (
        <ul className={`space-y-3 transition ${h.cargando ? 'opacity-60' : ''}`}>
          {d.datos.map((i) => (
            <FilaExistencia
              key={`${i.insumoId}-${i.existencia}-${i.stockMinimo}-${i.stockMaximo}`}
              insumo={i}
              unidades={unidades}
              sucursalId={sucursalId}
              puedeEditar={opciones.puedeMover}
              puedeVerCostos={opciones.puedeVerCostos}
              moneda={empresa.moneda}
              onGuardado={filaGuardada}
              onMovimientos={onVerMovimientos}
            />
          ))}
        </ul>
      )}

      <Paginacion pagina={h.f.pagina} totalPaginas={h.totalPaginas} onPagina={h.irAPagina} />
      {d && (
        <p className="text-center text-xs text-neutral-400 mt-3">
          {numero(d.total)} insumos en {sucursal}
        </p>
      )}

      {traspasando && <ModalTraspaso opciones={opciones} sucursalId={sucursalId} onListo={traspasoListo} onCerrar={() => setTraspasando(false)} />}
      <AvisoListo aviso={aviso} onCerrar={() => setAviso(null)} />
    </>
  );
}