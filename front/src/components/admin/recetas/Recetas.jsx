import { useState } from 'react';
import { useAuth } from '../../../context/AuthContext.jsx';
import Selector from '../../shared/Selector.jsx';
import MensajeError from '../../shared/MensajeError.jsx';
import EditorReceta from './EditorReceta.jsx';
import ModalReplicarReceta from './ModalReplicarReceta.jsx';
import { useOpcionesRecetas } from './useOpcionesRecetas.js';
import { useReceta } from './useReceta.js';
import * as svc from '../../../services/recetas.service.js';

const ORIGENES = [
  { id: 'producto', nombre: 'Productos' },
  { id: 'servicio', nombre: 'Servicios' },
  { id: 'extra', nombre: 'Extras' },
];
const mismoId = (a, b) => String(a) === String(b);

// Filtra la lista por texto, sin perder lo que ya estaba elegido
function filtrar(lista, texto, elegidoId) {
  const t = texto.trim().toLowerCase();
  if (!t) return lista;
  const coincide = lista.filter((x) => x.nombre.toLowerCase().includes(t) || mismoId(x.id, elegidoId));
  return coincide;
}

// La receta es de UNA sucursal. La sucursal la elige AdminInventario.
export default function Recetas({ sucursalId, sucursales, puedeVerCostos }) {
  const { empresa } = useAuth();
  const { opciones, error: errorOpciones } = useOpcionesRecetas();
  const [origen, setOrigen] = useState('producto');
  const [filtro, setFiltro] = useState('');
  const [productoId, setProductoId] = useState('');
  const [servicioId, setServicioId] = useState('');
  const [tipoServicioId, setTipoServicioId] = useState('');
  const [extraId, setExtraId] = useState('');
  const [tipoExtraId, setTipoExtraId] = useState('');
  const [replicando, setReplicando] = useState(false);
  const [aviso, setAviso] = useState('');

  const servicio = opciones?.servicios.find((s) => mismoId(s.id, servicioId)) ?? null;
  const tipoServicio = servicio?.tipos.find((t) => mismoId(t.id, tipoServicioId)) ?? servicio?.tipos[0] ?? null;

  // Qué receta se está viendo (null = todavía no eligen)
  let lugar = null;
  if (sucursalId) {
    if (origen === 'producto' && productoId) lugar = { origen, sucursalId, productoId: Number(productoId) };
    else if (origen === 'servicio' && servicio && tipoServicio) {
      lugar = { origen, sucursalId, servicioId: Number(servicio.id), tipoArticuloId: Number(tipoServicio.id) };
    } else if (origen === 'extra' && extraId) {
      lugar = { origen, sucursalId, extraId: Number(extraId), ...(tipoExtraId ? { tipoArticuloId: Number(tipoExtraId) } : {}) };
    }
  }
  const r = useReceta(lugar);

  if (errorOpciones) return <MensajeError error={errorOpciones} />;
  if (!opciones) return <p className="text-center text-neutral-400 py-10">Cargando…</p>;

  const sucursal = sucursales.find((s) => s.id === sucursalId)?.nombre ?? '';

  const cambiarOrigen = (id) => {
    setOrigen(id);
    setFiltro('');
    setAviso('');
  };

  const guardar = async (renglones) => {
    setAviso('');
    await svc.guardar({ ...lugar, renglones });
    setAviso('Receta guardada');
    r.recargar();
  };

  return (
    <section className="space-y-4">
      <p className="text-sm text-neutral-500">
        Las recetas son por sucursal. Estás en <span className="font-medium text-neutral-700">{sucursal}</span>. Los insumos se descuentan al cobrar (productos) o al
        marcar Listo (servicios y extras).
      </p>

      <div className="bg-white rounded-2xl p-4 border border-neutral-200/70 shadow-sm space-y-4">
        <div className="grid grid-cols-3 gap-2 p-1 rounded-2xl bg-neutral-100">
          {ORIGENES.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => cambiarOrigen(o.id)}
              className={`min-h-10 rounded-xl text-sm font-medium ${origen === o.id ? 'bg-white shadow-sm' : 'text-neutral-500'}`}
            >
              {o.nombre}
            </button>
          ))}
        </div>

        {origen === 'producto' && (
          <>
            <input
              value={filtro}
              onChange={(e) => setFiltro(e.target.value)}
              placeholder="Buscar producto"
              className="w-full min-h-11 px-4 rounded-2xl bg-white border border-neutral-300 text-sm outline-none focus:border-[var(--c-primario)]"
            />
            <Selector etiqueta="Producto" value={productoId} onChange={(e) => setProductoId(e.target.value)}>
              <option value="">Elige un producto…</option>
              {filtrar(opciones.productos, filtro, productoId).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </Selector>
          </>
        )}

        {origen === 'servicio' &&
          (opciones.servicios.length === 0 ? (
            <p className="text-sm text-neutral-500">No hay servicios con precio. Créalos primero en Servicios.</p>
          ) : (
            <>
              <Selector
                etiqueta="Servicio"
                value={servicioId}
                onChange={(e) => {
                  setServicioId(e.target.value);
                  setTipoServicioId('');
                }}
              >
                <option value="">Elige un servicio…</option>
                {opciones.servicios.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nombre}
                  </option>
                ))}
              </Selector>
              {servicio && (
                <Selector etiqueta="Tipo de artículo" value={tipoServicio?.id ?? ''} onChange={(e) => setTipoServicioId(e.target.value)}>
                  {servicio.tipos.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.nombre}
                    </option>
                  ))}
                </Selector>
              )}
            </>
          ))}

        {origen === 'extra' &&
          (opciones.extras.length === 0 ? (
            <p className="text-sm text-neutral-500">No hay extras dados de alta.</p>
          ) : (
            <>
              <Selector etiqueta="Extra" value={extraId} onChange={(e) => setExtraId(e.target.value)}>
                <option value="">Elige un extra…</option>
                {opciones.extras.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.nombre}
                  </option>
                ))}
              </Selector>
              <Selector etiqueta="Aplica a" value={tipoExtraId} onChange={(e) => setTipoExtraId(e.target.value)}>
                <option value="">Todos los tipos de artículo (receta general)</option>
                {opciones.tiposArticulo.map((t) => (
                  <option key={t.id} value={t.id}>
                    Solo {t.nombre}
                  </option>
                ))}
              </Selector>
            </>
          ))}
      </div>

      {aviso && (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-800">
          <span>{aviso}</span>
          <button type="button" aria-label="Cerrar aviso" onClick={() => setAviso('')}>
            ✕
          </button>
        </div>
      )}
      {r.error && <MensajeError error={r.error} />}

      {!lugar ? (
        <p className="text-center text-neutral-400 py-8">Elige qué receta quieres ver.</p>
      ) : !r.receta || r.cargando ? (
        <p className="text-center text-neutral-400 py-10">Cargando…</p>
      ) : (
        <EditorReceta
          key={`${r.clave}-${r.version}`}
          receta={r.receta}
          insumos={opciones.insumos ?? []}
          puedeVerCostos={puedeVerCostos}
          moneda={empresa.moneda}
          onGuardar={guardar}
          onReplicar={sucursales.length > 1 ? () => setReplicando(true) : null}
        />
      )}

      {replicando && lugar && (
        <ModalReplicarReceta lugar={lugar} nombre={r.receta?.nombre ?? ''} sucursales={sucursales} onCerrar={() => setReplicando(false)} />
      )}
    </section>
  );
}