import { useState } from 'react';
import { useAuth } from '../../../context/AuthContext.jsx';
import Boton from '../../shared/Boton.jsx';
import Insignia from '../../shared/Insignia.jsx';
import ConfirmModal from '../../shared/ConfirmModal.jsx';
import ModalMotivo from '../../shared/ModalMotivo.jsx';
import MensajeError from '../../shared/MensajeError.jsx';
import Paginacion from './Paginacion.jsx';
import FormularioInsumo from './FormularioInsumo.jsx';
import * as svc from '../../../services/inventario.service.js';
import { formatearMoneda } from '../../../utils/formato.js';
import { costoFino, textoPresentacion } from './formatoInventario.js';
import { useInsumos } from './useInsumos.js';

const SELECT = 'flex-1 min-h-11 px-3 rounded-2xl bg-white border border-neutral-300 text-sm outline-none focus:border-[var(--c-primario)]';

// Catálogo de insumos de la empresa (igual para todas las sucursales)
export default function Insumos({ opciones }) {
  const { empresa } = useAuth();
  const h = useInsumos();
  const [formulario, setFormulario] = useState(null); // null cerrado, {} nuevo, objeto = editar
  const [baja, setBaja] = useState(null);
  const [errorBaja, setErrorBaja] = useState('');
  const [reactivar, setReactivar] = useState(null);
  const [procesando, setProcesando] = useState(false);
  const [errorAccion, setErrorAccion] = useState('');
  const [aviso, setAviso] = useState('');
  const { unidades, puedeVerCostos, puedeMover } = opciones;
  const d = h.datos;

  const limpiar = () => {
    setErrorAccion('');
    setAviso('');
  };

  const guardar = async (datos) => {
    limpiar();
    if (formulario.id) {
      await svc.actualizarInsumo(formulario.id, datos);
      setAviso('Insumo actualizado');
    } else {
      await svc.crearInsumo(datos);
      setAviso('Insumo creado. Captura su existencia en la pestaña Existencias.');
    }
    h.recargar();
  };

  const darDeBaja = async (motivo) => {
    setProcesando(true);
    setErrorBaja('');
    try {
      await svc.actualizarInsumo(baja.id, { activo: false, motivoBaja: motivo });
      setBaja(null);
      setAviso('Insumo dado de baja');
      h.recargar();
    } catch (e) {
      setErrorBaja(e.message);
    } finally {
      setProcesando(false);
    }
  };

  const reactivarInsumo = async () => {
    setProcesando(true);
    try {
      await svc.actualizarInsumo(reactivar.id, { activo: true });
      setAviso('Insumo reactivado');
      h.recargar();
    } catch (e) {
      setErrorAccion(e.message);
    } finally {
      setReactivar(null);
      setProcesando(false);
    }
  };

  return (
    <>
      <div className="flex gap-3 mb-3">
        <input
          value={h.f.buscar}
          onChange={(e) => h.cambiar({ buscar: e.target.value })}
          placeholder="Buscar insumo o código"
          className="flex-1 min-h-12 px-4 rounded-2xl bg-white border border-neutral-300 outline-none focus:border-[var(--c-primario)]"
        />
        {puedeMover && (
          <Boton
            onClick={() => {
              limpiar();
              setFormulario({});
            }}
          >
            Nuevo
          </Boton>
        )}
      </div>
      <div className="flex gap-3 mb-4">
        <select aria-label="Estado" value={h.f.estado} onChange={(e) => h.cambiar({ estado: e.target.value })} className={SELECT}>
          <option value="activos">Activos</option>
          <option value="inactivos">Dados de baja</option>
          <option value="todos">Todos</option>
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

      {!d && h.cargando ? (
        <p className="text-center text-neutral-400 py-10">Cargando…</p>
      ) : !d?.datos.length ? (
        <p className="text-center text-neutral-400 py-10">No hay insumos.</p>
      ) : (
        <ul className={`space-y-3 transition ${h.cargando ? 'opacity-60' : ''}`}>
          {d.datos.map((i) => (
            <li key={i.id} className="bg-white rounded-2xl p-4 shadow-sm border border-neutral-200/70">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold truncate">{i.nombre}</p>
                  <p className="text-sm text-neutral-500 truncate">{[i.codigo, textoPresentacion(i, unidades)].filter(Boolean).join(' · ') || '—'}</p>
                  {i.descripcion && <p className="text-xs text-neutral-400 truncate mt-0.5">{i.descripcion}</p>}
                </div>
                <div className="flex flex-col items-end gap-1 shrink-0">
                  {i.activo ? <Insignia activo /> : <Insignia activo={false} textoInactivo="De baja" />}
                  <span className="text-xs uppercase px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-600">{i.unidad}</span>
                </div>
              </div>

              {puedeVerCostos && (i.presentacion?.precio != null || i.costo != null) && (
                <p className="text-sm text-neutral-500 mt-2">
                  {i.presentacion?.precio != null && `${formatearMoneda(i.presentacion.precio, empresa.moneda)} / ${i.presentacion.nombre.toLowerCase()}`}
                  {i.presentacion?.precio != null && i.costo != null && ' · '}
                  {i.costo != null && `Costo promedio ${costoFino(i.costo, empresa.moneda)} / ${i.unidad}`}
                </p>
              )}

              {puedeMover && (
                <div className="grid grid-cols-2 gap-2 mt-3">
                  <Boton
                    compacto
                    variante="secundario"
                    onClick={() => {
                      limpiar();
                      setFormulario(i);
                    }}
                  >
                    Editar
                  </Boton>
                  {i.activo ? (
                    <Boton
                      compacto
                      variante="secundario"
                      onClick={() => {
                        setErrorBaja('');
                        setBaja(i);
                      }}
                    >
                      Dar de baja
                    </Boton>
                  ) : (
                    <Boton compacto variante="secundario" onClick={() => setReactivar(i)}>
                      Reactivar
                    </Boton>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <Paginacion pagina={h.f.pagina} totalPaginas={h.totalPaginas} onPagina={h.irAPagina} />

      {formulario && (
        <FormularioInsumo
          key={formulario.id ?? 'nuevo'}
          insumo={formulario.id ? formulario : null}
          opciones={opciones}
          onGuardar={guardar}
          onCerrar={() => setFormulario(null)}
        />
      )}

      {baja && (
        <ModalMotivo
          titulo="Dar de baja"
          mensaje={`"${baja.nombre}" ya no se podrá usar en recetas ni en movimientos. No se borra nada y podrás reactivarlo.`}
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