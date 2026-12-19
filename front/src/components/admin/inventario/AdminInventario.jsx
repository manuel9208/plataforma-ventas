import { useState } from 'react';
import { useAuth } from '../../../context/AuthContext.jsx';
import { esAdminGlobal, tienePermiso } from '../../../utils/permisos.js';
import EncabezadoApp from '../../shared/EncabezadoApp.jsx';
import MensajeError from '../../shared/MensajeError.jsx';
import SelectorSucursal from './SelectorSucursal.jsx';
import Insumos from './Insumos.jsx';
import Existencias from './Existencias.jsx';
import Movimientos from './Movimientos.jsx';
import Recetas from '../recetas/Recetas.jsx';
import { useOpcionesInventario } from './useOpcionesInventario.js';

// Para agregar una pestaña nueva: un archivo y una línea aquí
const SECCIONES = [
  { id: 'insumos', nombre: 'Insumos', sinSucursal: true },
  { id: 'existencias', nombre: 'Existencias' },
  { id: 'movimientos', nombre: 'Movimientos' },
  { id: 'recetas', nombre: 'Recetas', permiso: 'inventario.recetas' },
];

export default function AdminInventario() {
  const { usuario } = useAuth();
  const { opciones, error } = useOpcionesInventario();
  const [activa, setActiva] = useState(SECCIONES[0].id);
  const [sucursalId, setSucursalId] = useState(null);
  const [insumo, setInsumo] = useState(null); // filtro de Movimientos al venir de Existencias

  const visibles = SECCIONES.filter((s) => !s.permiso || esAdminGlobal(usuario) || tienePermiso(usuario.permisos, s.permiso));
  const seccion = visibles.find((s) => s.id === activa) ?? visibles[0];
  const sucursales = (opciones?.sucursales ?? []).map((s) => ({ ...s, id: Number(s.id) }));
  const sucursal = sucursalId ?? sucursales[0]?.id ?? null;
  const opcionesListas = opciones ? { ...opciones, sucursales } : null;

  const verMovimientos = (i) => {
    setInsumo({ id: i.insumoId, nombre: i.nombre });
    setActiva('movimientos');
  };
  const cambiarSucursal = (id) => {
    setSucursalId(id);
    setInsumo(null);
  };

  const contenido = () => {
    if (error) return <MensajeError error={error} />;
    if (!opcionesListas) return <p className="text-center text-neutral-400 py-10">Cargando…</p>;
    if (seccion.id === 'insumos') return <Insumos opciones={opcionesListas} />;
    if (!sucursales.length) return <p className="text-center text-neutral-400 py-10">No tienes sucursales asignadas.</p>;
    return (
      <>
        <div className="mb-4">
          <SelectorSucursal sucursales={sucursales} valor={sucursal} onCambiar={cambiarSucursal} />
        </div>
        {seccion.id === 'existencias' && <Existencias key={sucursal} opciones={opcionesListas} sucursalId={sucursal} onVerMovimientos={verMovimientos} />}
        {seccion.id === 'movimientos' && (
          <Movimientos
            key={`${sucursal}-${insumo?.id ?? 'todos'}`}
            sucursalId={sucursal}
            insumo={insumo}
            onQuitarInsumo={() => setInsumo(null)}
            puedeVerCostos={opcionesListas.puedeVerCostos}
          />
        )}
        {seccion.id === 'recetas' && (
          <Recetas key={sucursal} sucursalId={sucursal} sucursales={sucursales} puedeVerCostos={opcionesListas.puedeVerCostos} />
        )}
      </>
    );
  };

  return (
    <>
      <EncabezadoApp titulo="Inventario" atras="/panel" />
      <main className="max-w-4xl mx-auto px-4 py-5 pb-24">
        {visibles.length > 1 && (
          <div className="flex gap-2 mb-4 overflow-x-auto">
            {visibles.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setActiva(s.id)}
                className={`px-4 py-2 rounded-full text-sm font-medium whitespace-nowrap ${
                  s.id === seccion.id ? 'bg-[var(--c-primario)] text-white' : 'bg-white border border-neutral-200'
                }`}
              >
                {s.nombre}
              </button>
            ))}
          </div>
        )}
        {contenido()}
      </main>
    </>
  );
}