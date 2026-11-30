import { useEffect, useState } from 'react';
import { PESTANAS_MOVIMIENTO } from '@plataforma/calculos';
import { useAuth } from '../../../context/AuthContext.jsx';
import { formatearFechaHora, formatearFechaLarga, formatearMoneda, formatearTelefono } from '../../../utils/formato.js';
import * as svc from '../../../services/reportes.service.js';
import Boton from '../../shared/Boton.jsx';
import MensajeError from '../../shared/MensajeError.jsx';

const LIMITE = 25;
const SIN_DATO = '—';

function Etiquetas({ f }) {
  const lista = [];
  if (f.cancelada) lista.push(['Cancelada', 'bg-neutral-100 text-neutral-500']);
  if (f.nueva) lista.push(['Nueva', 'bg-sky-50 text-sky-700']);
  if (f.entregada) lista.push([f.parcial ? 'Entrega parcial' : 'Entregada', 'bg-emerald-50 text-emerald-700']);
  if (f.cobradoAlRecoger > 0) lista.push(['Cobrada al recoger', 'bg-amber-50 text-amber-800']);
  if (f.vencida) lista.push(['No se entregó a tiempo', 'bg-red-50 text-red-700']);
  return (
    <div className="flex flex-wrap gap-1">
      {lista.map(([t, c]) => (
        <span key={t} className={`px-2 py-0.5 rounded-full text-xs font-medium whitespace-nowrap ${c}`}>
          {t}
        </span>
      ))}
    </div>
  );
}

const Cifra = ({ titulo, valor, clase = '' }) => (
  <div className="rounded-2xl bg-[#faf8f3] px-4 py-3">
    <p className="text-xs text-neutral-500">{titulo}</p>
    <p className={`text-lg font-semibold tracking-tight ${clase}`}>{valor}</p>
  </div>
);

// consulta: los mismos filtros del reporte (sin orden ni páginas)
export default function MovimientoPeriodo({ consulta, onAbrir }) {
  const { empresa } = useAuth();
  const dinero = (v) => formatearMoneda(v, empresa.moneda);
  const [pestana, setPestana] = useState('todas');
  // La página vuelve a 1 sola cuando cambian los filtros
  const [pag, setPag] = useState({ consulta, n: 1 });
  const pagina = pag.consulta === consulta ? pag.n : 1;
  const irA = (n) => setPag({ consulta, n });
  const [datos, setDatos] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!consulta) return undefined;
    let vivo = true;
    setCargando(true);
    svc
      .movimiento({ ...consulta, pestana, pagina, limite: LIMITE })
      .then((r) => {
        if (!vivo) return;
        setDatos(r);
        setError('');
      })
      .catch((e) => vivo && setError(e.message))
      .finally(() => vivo && setCargando(false));
    return () => {
      vivo = false;
    };
  }, [consulta, pestana, pagina]);

  const resumen = datos?.resumen;
  const actual = resumen?.[pestana];
  const info = PESTANAS_MOVIMIENTO.find((p) => p.id === pestana);
  const totalPaginas = datos ? Math.max(1, Math.ceil(datos.total / LIMITE)) : 1;

  return (
    <section className={`rounded-3xl bg-white border border-[var(--c-borde)] overflow-hidden transition ${cargando ? 'opacity-60' : ''}`}>
      <div className="p-4 sm:p-5 border-b border-[var(--c-borde)] space-y-4">
        <div>
          <h3 className="font-semibold tracking-tight">Movimiento del periodo</h3>
          <p className="text-xs text-neutral-500">Lo que se levantó, se entregó o debía entregarse, sin importar cuándo se hizo la nota.</p>
        </div>

        <div className="-mx-4 px-4 sm:mx-0 sm:px-0 flex gap-2 overflow-x-auto pb-1">
          {PESTANAS_MOVIMIENTO.map((p) => {
            const activo = p.id === pestana;
            const cuenta = resumen?.[p.id]?.notas ?? 0;
            const alerta = p.id === 'vencidas' && cuenta > 0;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={activo}
                onClick={() => {
                  setPestana(p.id);
                  irA(1);
                }}
                className={`shrink-0 min-h-10 pl-4 pr-2 rounded-full text-sm font-medium inline-flex items-center gap-2 transition ${
                  activo ? 'bg-[var(--c-primario)] text-white' : 'bg-white border border-[var(--c-borde)] text-neutral-600 hover:border-[var(--c-acento)]'
                }`}
              >
                {p.etiqueta}
                <span
                  className={`min-w-6 h-6 px-1.5 grid place-items-center rounded-full text-xs ${
                    activo ? 'bg-white/20' : alerta ? 'bg-red-100 text-red-700' : 'bg-neutral-100'
                  }`}
                >
                  {cuenta}
                </span>
              </button>
            );
          })}
        </div>

        {actual && (
          <>
            <p className="text-sm text-neutral-500">{info?.ayuda}</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <Cifra titulo="Valor de las notas" valor={dinero(actual.total)} />
              <Cifra titulo="Cobrado en el periodo" valor={dinero(actual.cobrado)} />
              <Cifra titulo="Pendiente hoy" valor={dinero(actual.pendiente)} clase={actual.pendiente > 0 ? 'text-amber-700' : ''} />
            </div>
          </>
        )}
      </div>

      {error && (
        <div className="p-4">
          <MensajeError error={error} />
        </div>
      )}

      {datos && datos.datos.length === 0 ? (
        <p className="p-8 text-center text-neutral-500">No hay notas en esta pestaña.</p>
      ) : (
        datos && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-neutral-500 bg-[#faf8f3]">
                  {['Folio', 'Cliente', 'Qué pasó', 'Levantada', 'Entregada', 'Entregó', 'Recogió', 'Debía entregarse'].map((t) => (
                    <th key={t} className="px-4 py-3 font-medium whitespace-nowrap">{t}</th>
                  ))}
                  {['Total', 'Cobrado en el periodo', 'Pendiente'].map((t) => (
                    <th key={t} className="px-4 py-3 font-medium whitespace-nowrap text-right">{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {datos.datos.map((f) => (
                  <tr
                    key={f.id}
                    onClick={() => onAbrir(f.id)}
                    className={`border-t border-[var(--c-borde)] cursor-pointer hover:bg-[#fbfaf6] ${f.cancelada ? 'text-neutral-400' : ''}`}
                  >
                    <td className="px-4 py-3 whitespace-nowrap font-medium">{f.folio}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <p>{f.cliente ?? 'Sin cliente'}</p>
                      {f.telefono && <p className="text-xs text-neutral-400">{formatearTelefono(f.telefono)}</p>}
                    </td>
                    <td className="px-4 py-3 min-w-[12rem]"><Etiquetas f={f} /></td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <p>{formatearFechaHora(f.creadaEn, f.zonaHoraria)}</p>
                      <p className="text-xs text-neutral-400">{f.cajero}</p>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {f.entregadaEn ? formatearFechaHora(f.entregadaEn, f.zonaHoraria) : SIN_DATO}
                      {f.parcial && <p className="text-xs text-amber-700">Parcial · {f.articulosEntregados} art.</p>}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{f.entrego ?? SIN_DATO}</td>
                    <td className="px-4 py-3 whitespace-nowrap">{f.recogio ?? SIN_DATO}</td>
                    <td className={`px-4 py-3 whitespace-nowrap ${f.vencida ? 'text-red-700 font-medium' : ''}`}>
                      {f.prometidaVencida ? formatearFechaLarga(f.prometidaVencida) : SIN_DATO}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-right">{dinero(f.total)}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-right">{dinero(f.cobradoPeriodo)}</td>
                    <td className={`px-4 py-3 whitespace-nowrap text-right ${f.pendiente > 0 ? 'text-amber-700 font-medium' : ''}`}>
                      {dinero(f.pendiente)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

      {totalPaginas > 1 && (
        <div className="flex items-center justify-between p-4 border-t border-[var(--c-borde)]">
          <Boton compacto variante="secundario" disabled={pagina <= 1} onClick={() => irA(pagina - 1)}>Anterior</Boton>
          <span className="text-sm text-neutral-500">{pagina} de {totalPaginas}</span>
          <Boton compacto variante="secundario" disabled={pagina >= totalPaginas} onClick={() => irA(pagina + 1)}>Siguiente</Boton>
        </div>
      )}
    </section>
  );
}