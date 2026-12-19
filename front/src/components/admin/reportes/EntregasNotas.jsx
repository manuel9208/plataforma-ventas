import { useEffect, useRef, useState } from 'react';
import MensajeError from '../../shared/MensajeError.jsx';
import * as svc from '../../../services/reportes.service.js';

const TIPOS = [
  { id: 'pin_cliente', nombre: 'PIN del cliente', ayuda: 'Su PIN personal', color: 'bg-emerald-50 text-emerald-700' },
  { id: 'pin_ticket', nombre: 'PIN del ticket', ayuda: 'El PIN impreso en la nota', color: 'bg-sky-50 text-sky-700' },
  { id: 'encargado', nombre: 'Con encargado', ayuda: 'Sin PIN, lo autorizó alguien', color: 'bg-amber-50 text-amber-700' },
  { id: 'sin_pin', nombre: 'Sin PIN', ayuda: 'La sucursal no pide PIN', color: 'bg-rose-50 text-rose-700' },
  { id: 'pin_sin_detalle', nombre: 'PIN (sin detalle)', ayuda: 'Entregas antiguas', color: 'bg-neutral-100 text-neutral-600' },
];
const TIPO = Object.fromEntries(TIPOS.map((t) => [t.id, t]));
const LIMITE = 25;
const INICIAL = { tipo: 'todas', autorizadoPor: null, pagina: 1 };

const fechaHora = (iso, zona) =>
  new Intl.DateTimeFormat('es-MX', { timeZone: zona || undefined, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));

// Entregas de notas del periodo. Solo el administrador la ve: si el servidor la niega, la sección no aparece.
export default function EntregasNotas({ consulta, onAbrir }) {
  const { giro, ...base } = consulta; // aquí no aplica el giro
  const clave = JSON.stringify(base);

  const [resumen, setResumen] = useState(null);
  const [sinAcceso, setSinAcceso] = useState(false);
  const [error, setError] = useState('');
  const [abierta, setAbierta] = useState(false);
  const [filtroGuardado, setFiltro] = useState({ ...INICIAL, clave });
  const [lista, setLista] = useState(null);
  const [cargandoLista, setCargandoLista] = useState(false);
  const yaCargo = useRef(false);

  // Si cambian los filtros del reporte, la lista vuelve a "Todas" y a la página 1
  const filtro = filtroGuardado.clave === clave ? filtroGuardado : { ...INICIAL, clave };
  const cambiar = (parcial) => setFiltro({ ...filtro, pagina: 1, ...parcial, clave });

  useEffect(() => {
    if (sinAcceso) return undefined;
    let vivo = true;
    svc
      .entregasResumen(base)
      .then((r) => {
        if (!vivo) return;
        yaCargo.current = true;
        setResumen(r);
        setError('');
      })
      .catch((e) => {
        if (!vivo) return;
        if (yaCargo.current) setError(e.message);
        else setSinAcceso(true);
      });
    return () => {
      vivo = false;
    };
  }, [clave, sinAcceso]);

  useEffect(() => {
    if (!abierta || sinAcceso) return undefined;
    let vivo = true;
    setCargandoLista(true);
    svc
      .entregasLista({ ...base, tipo: filtro.tipo, autorizadoPor: filtro.autorizadoPor ?? undefined, limite: LIMITE, pagina: filtro.pagina })
      .then((r) => vivo && setLista(r))
      .catch((e) => vivo && setError(e.message))
      .finally(() => vivo && setCargandoLista(false));
    return () => {
      vivo = false;
    };
  }, [clave, abierta, filtro.tipo, filtro.autorizadoPor, filtro.pagina, sinAcceso]);

  if (sinAcceso || !resumen) return null;

  const tarjetas = TIPOS.filter((t) => t.id !== 'pin_sin_detalle' || resumen.tipos[t.id]?.entregas > 0);
  const paginas = lista ? Math.max(1, Math.ceil(lista.total / LIMITE)) : 1;
  const encargadoActivo = resumen.encargados.find((x) => x.id === filtro.autorizadoPor);

  return (
    <section className="w-full rounded-3xl bg-white p-4 shadow-sm ring-1 ring-black/5 sm:p-6 space-y-4">
      <header className="flex items-baseline justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-neutral-900">Entregas de notas</h2>
          <p className="text-sm text-neutral-500">Cómo se entregó cada nota. El filtro de empleado muestra quién entregó.</p>
        </div>
        <span className="text-3xl font-semibold tabular-nums text-neutral-900">{resumen.total}</span>
      </header>

      {error && <MensajeError error={error} />}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {tarjetas.map((t) => {
          const d = resumen.tipos[t.id];
          const activa = filtro.tipo === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                cambiar({ tipo: activa ? 'todas' : t.id, autorizadoPor: null });
                setAbierta(true);
              }}
              className={`rounded-2xl p-4 text-left transition active:scale-[0.98] ${activa ? 'ring-2 ring-neutral-900' : 'ring-1 ring-black/5'} ${t.color}`}
            >
              <p className="text-sm font-medium">{t.nombre}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">{d.entregas}</p>
              <p className="text-xs opacity-80">{d.articulos} artículos · {t.ayuda}</p>
            </button>
          );
        })}
      </div>

      {resumen.encargados.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium text-neutral-700">Autorizaciones por encargado</p>
          <div className="flex flex-wrap gap-2">
            {resumen.encargados.map((x) => {
              const activo = filtro.autorizadoPor === x.id;
              return (
                <button
                  key={x.id}
                  type="button"
                  onClick={() => {
                    cambiar({ tipo: 'encargado', autorizadoPor: activo ? null : x.id });
                    setAbierta(true);
                  }}
                  className={`rounded-full px-3 py-1.5 text-sm transition ${activo ? 'bg-neutral-900 text-white' : 'bg-neutral-100 text-neutral-700'}`}
                >
                  {x.nombre} · {x.entregas}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setAbierta((v) => !v)}
        className="flex w-full items-center justify-between rounded-2xl bg-neutral-50 px-4 py-3 text-sm font-medium text-neutral-800"
      >
        <span>
          {abierta ? 'Ocultar lista' : 'Ver lista de entregas'}
          {filtro.tipo !== 'todas' && ` · ${TIPO[filtro.tipo]?.nombre}`}
          {encargadoActivo && ` · ${encargadoActivo.nombre}`}
        </span>
        <span className={`transition ${abierta ? 'rotate-180' : ''}`}>⌄</span>
      </button>

      {abierta && (
        <div className={`space-y-2 transition ${cargandoLista ? 'opacity-60' : ''}`}>
          {filtro.tipo !== 'todas' && (
            <button type="button" onClick={() => cambiar({ tipo: 'todas', autorizadoPor: null })} className="text-sm text-sky-600">
              Quitar filtro
            </button>
          )}

          {!lista && <p className="text-neutral-400">Cargando…</p>}
          {lista && lista.datos.length === 0 && <p className="py-6 text-center text-neutral-400">No hay entregas con estos filtros.</p>}

          <ul className="divide-y divide-neutral-100">
            {lista?.datos.map((e) => {
              const t = TIPO[e.tipo];
              return (
                <li key={e.id}>
                  <button type="button" onClick={() => onAbrir(e.ventaId)} className="w-full py-3 text-left">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-neutral-900">{e.folio}</span>
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${t?.color ?? ''}`}>{t?.nombre ?? e.tipo}</span>
                    </div>
                    <p className="text-sm text-neutral-600">
                      {fechaHora(e.entregadaEn, e.zonaHoraria)} · {e.cliente ?? 'Sin cliente'} · {e.articulos} art. · {e.sucursal}
                    </p>
                    <p className="text-xs text-neutral-500">
                      Entregó {e.entrego}
                      {e.autorizo && ` · Autorizó ${e.autorizo}`}
                      {e.recoge && ` · Recogió ${e.recoge}`}
                      {e.motivo && ` · ${e.motivo}`}
                    </p>
                  </button>
                </li>
              );
            })}
          </ul>

          {lista && paginas > 1 && (
            <div className="flex items-center justify-between pt-2 text-sm">
              <button type="button" disabled={filtro.pagina <= 1} onClick={() => cambiar({ pagina: filtro.pagina - 1, tipo: filtro.tipo, autorizadoPor: filtro.autorizadoPor })} className="rounded-full bg-neutral-100 px-4 py-2 disabled:opacity-40">
                Anterior
              </button>
              <span className="text-neutral-500">
                Página {filtro.pagina} de {paginas}
              </span>
              <button type="button" disabled={filtro.pagina >= paginas} onClick={() => cambiar({ pagina: filtro.pagina + 1, tipo: filtro.tipo, autorizadoPor: filtro.autorizadoPor })} className="rounded-full bg-neutral-100 px-4 py-2 disabled:opacity-40">
                Siguiente
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}