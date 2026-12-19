import { useState } from 'react';
import { estadoExistencia } from '@plataforma/calculos';
import { useAuth } from '../../../context/AuthContext.jsx';
import * as svc from '../../../services/insumos.service.js';
import { formatearMoneda } from '../../../utils/formato.js';
import { useInsumos } from './useInsumos.js';
import { costoFino, existenciaTexto, nuevaOperacion, presentacionTexto } from './insumoForm.js';
import FormularioInsumo from './FormularioInsumo.jsx';
import ModalMovimientoInsumo from './ModalMovimientoInsumo.jsx';
import HistorialInsumo from './HistorialInsumo.jsx';
import Boton from '../../shared/Boton.jsx';
import Insignia from '../../shared/Insignia.jsx';
import ConfirmModal from '../../shared/ConfirmModal.jsx';
import ModalMotivo from '../../shared/ModalMotivo.jsx';
import MensajeError from '../../shared/MensajeError.jsx';

const SELECT = 'flex-1 min-h-11 px-3 rounded-2xl bg-white border border-neutral-300 text-sm outline-none focus:border-[var(--c-primario)]';
const ESTADOS = {
  ok: { texto: 'Bien', clase: 'bg-emerald-100 text-emerald-700' },
  surtir: { texto: 'Por surtir', clase: 'bg-amber-100 text-amber-800' },
  agotado: { texto: 'Agotado', clase: 'bg-red-100 text-red-700' },
};

export default function GestorInsumos() {
  const { empresa } = useAuth();
  const h = useInsumos();
  const [formulario, setFormulario] = useState(null); // null cerrado, {} nuevo, objeto = editar
  const [moviendo, setMoviendo] = useState(null);
  const [historial, setHistorial] = useState(null);
  const [baja, setBaja] = useState(null);
  const [errorBaja, setErrorBaja] = useState('');
  const [reactivar, setReactivar] = useState(null);
  const [procesando, setProcesando] = useState(false);
  const [errorAccion, setErrorAccion] = useState('');
  const [aviso, setAviso] = useState('');

  const { sucursales, unidades, puedeVerCostos } = h.opciones;
  const puedeEditar = h.opciones.puedeEditar !== false; // el servidor valida de nuevo
  const sucursal = sucursales.find((s) => String(s.id) === String(h.sucursalId));

  const limpiar = () => {
    setErrorAccion('');
    setAviso('');
  };

  const guardar = async (datos, existenciaInicial) => {
    limpiar();
    if (formulario.id) {
      await h.actualizar(formulario.id, datos);
      setAviso('Insumo actualizado');
      return;
    }
    const creado = await svc.crear(datos);
    const id = creado?.id ?? creado?.insumo?.id;
    if (existenciaInicial > 0 && id) {
      try {
        await svc.mover(id, {
          id: nuevaOperacion(), sucursalId: Number(h.sucursalId), tipo: 'inventario_inicial',
          cantidad: existenciaInicial, enPresentaciones: true,
        });
      } catch (e) {
        setErrorAccion(`Se creó "${datos.nombre}", pero no se registró la existencia: ${e.message}`);
      }
    }
    setAviso('Insumo creado');
    h.recargar();
  };

  const darDeBaja = async (motivo) => {
    setProcesando(true);
    setErrorBaja('');
    try {
      await h.actualizar(baja.id, { activo: false, motivoBaja: motivo });
      setBaja(null);
    } catch (e) {
      setErrorBaja(e.message);
    } finally {
      setProcesando(false);
    }
  };

  const reactivarInsumo = async () => {
    setProcesando(true);
    try {
      await h.actualizar(reactivar.id, { activo: true });
    } catch (e) {
      setErrorAccion(e.message);
    } finally {
      setReactivar(null);
      setProcesando(false);
    }
  };

  if (h.listo && !sucursales.length && !h.error) {
    return <p className="text-center text-neutral-400 py-10">No tienes sucursales asignadas.</p>;
  }

  return (
    <>
      {sucursales.length > 1 && (
        <select aria-label="Sucursal" value={h.sucursalId} onChange={(e) => h.setSucursalId(e.target.value)} className={`${SELECT} w-full mb-3`}>
          {sucursales.map((s) => (
            <option key={s.id} value={s.id}>
              {s.nombre}
            </option>
          ))}
        </select>
      )}

      <div className="flex gap-3 mb-3">
        <input
          value={h.buscar}
          onChange={(e) => h.setBuscar(e.target.value)}
          placeholder="Buscar insumo o código"
          className="flex-1 min-h-12 px-4 rounded-2xl bg-white border border-neutral-300 outline-none focus:border-[var(--c-primario)]"
        />
        {puedeEditar && (
          <Boton onClick={() => { limpiar(); setFormulario({}); }} disabled={!unidades.length}>
            Nuevo
          </Boton>
        )}
      </div>

      <div className="flex gap-3 mb-4">
        <select aria-label="Estado" value={h.estado} onChange={(e) => h.setEstado(e.target.value)} className={SELECT}>
          <option value="activos">Activos</option>
          <option value="inactivos">Dados de baja</option>
          <option value="todos">Todos</option>
        </select>
        <select aria-label="Existencia" value={h.alerta} onChange={(e) => h.setAlerta(e.target.value)} className={SELECT}>
          <option value="todos">Toda existencia</option>
          <option value="surtir">Por surtir</option>
          <option value="agotado">Agotados</option>
        </select>
      </div>

      {aviso && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-800">
          <span>{aviso}</span>
          <button type="button" aria-label="Cerrar aviso" onClick={() => setAviso('')}>
            ✕
          </button>
        </div>
      )}
      {(h.error || errorAccion) && (
        <div className="mb-4">
          <MensajeError error={h.error || errorAccion} />
        </div>
      )}

      {h.cargando && !h.datos.length ? (
        <p className="text-center text-neutral-400 py-10">Cargando…</p>
      ) : !h.datos.length ? (
        <p className="text-center text-neutral-400 py-10">No hay insumos.</p>
      ) : (
        <ul className="space-y-3">
          {h.datos.map((i) => {
            const est = ESTADOS[i.estado ?? estadoExistencia(i.existencia, i.stockMinimo)] ?? ESTADOS.ok;
            const ex = existenciaTexto(i, unidades);
            return (
              <li key={i.id} className="bg-white rounded-2xl p-4 shadow-sm border border-neutral-200/70">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold truncate">{i.nombre}</p>
                    <p className="text-sm text-neutral-500 truncate">
                      {[i.codigo, presentacionTexto(i, unidades)].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  {i.activo ? (
                    <span className={`text-xs font-medium px-3 py-1 rounded-full whitespace-nowrap ${est.clase}`}>{est.texto}</span>
                  ) : (
                    <Insignia activo={false} textoInactivo="De baja" />
                  )}
                </div>

                <div className="mt-3 flex items-end justify-between gap-3">
                  <div>
                    <p className="text-xs text-neutral-500">Hay en {sucursal?.nombre}</p>
                    <p className="text-2xl font-semibold leading-tight">{ex.principal}</p>
                    {ex.equivalente && <p className="text-sm text-neutral-500">{ex.equivalente}</p>}
                  </div>
                  {puedeVerCostos && (
                    <div className="text-right text-sm text-neutral-500">
                      {i.presentacion?.precio != null && (
                        <p>
                          {formatearMoneda(i.presentacion.precio, empresa.moneda)} / {i.presentacion.nombre.toLowerCase()}
                        </p>
                      )}
                      {i.costo != null && <p>{costoFino(i.costo, empresa.moneda)} / {i.unidad}</p>}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 mt-3">
                  {i.activo && puedeEditar && (
                    <Boton compacto className="col-span-2" onClick={() => { limpiar(); setMoviendo(i); }}>
                      Registrar entrada / salida
                    </Boton>
                  )}
                  <Boton compacto variante="secundario" onClick={() => setHistorial(i)}>
                    Historial
                  </Boton>
                  {puedeEditar && (
                    <Boton compacto variante="secundario" onClick={() => { limpiar(); setFormulario(i); }}>
                      Editar
                    </Boton>
                  )}
                  {puedeEditar &&
                    (i.activo ? (
                      <Boton compacto variante="secundario" className="col-span-2" onClick={() => { setErrorBaja(''); setBaja(i); }}>
                        Dar de baja
                      </Boton>
                    ) : (
                      <Boton compacto variante="secundario" className="col-span-2" onClick={() => setReactivar(i)}>
                        Reactivar
                      </Boton>
                    ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {h.totalPaginas > 1 && (
        <div className="flex items-center justify-between mt-5">
          <Boton compacto variante="secundario" disabled={h.pagina <= 1} onClick={() => h.setPagina(h.pagina - 1)}>
            Anterior
          </Boton>
          <span className="text-sm text-neutral-500">
            {h.pagina} de {h.totalPaginas}
          </span>
          <Boton compacto variante="secundario" disabled={h.pagina >= h.totalPaginas} onClick={() => h.setPagina(h.pagina + 1)}>
            Siguiente
          </Boton>
        </div>
      )}

      {formulario && (
        <FormularioInsumo
          key={formulario.id ?? 'nuevo'}
          insumo={formulario.id ? formulario : null}
          opciones={h.opciones}
          sucursal={sucursal}
          onGuardar={guardar}
          onCerrar={() => setFormulario(null)}
        />
      )}

      {moviendo && sucursal && (
        <ModalMovimientoInsumo
          insumo={moviendo}
          unidades={unidades}
          sucursal={sucursal}
          puedeVerCostos={puedeVerCostos}
          moneda={empresa.moneda}
          onHecho={() => {
            setMoviendo(null);
            setAviso('Movimiento registrado');
            h.recargar();
          }}
          onCerrar={() => setMoviendo(null)}
        />
      )}

      {historial && sucursal && <HistorialInsumo insumo={historial} sucursal={sucursal} onCerrar={() => setHistorial(null)} />}

      {baja && (
        <ModalMotivo
          titulo="Dar de baja"
          mensaje={`"${baja.nombre}" ya no se podrá agregar a recetas. No se borra nada y podrás reactivarlo.`}
          textoConfirmar="Dar de baja"
          cargando={procesando}
          error={errorBaja}
          onConfirmar={darDeBaja}
          onCancelar={() => setBaja(null)}
        />
      )}

      <ConfirmModal
        abierto={!!reactivar}
        titulo="Reactivar insumo"
        mensaje={`"${reactivar?.nombre}" volverá a estar disponible.`}
        textoConfirmar="Reactivar"
        cargando={procesando}
        onConfirmar={reactivarInsumo}
        onCancelar={() => setReactivar(null)}
      />
    </>
  );
}