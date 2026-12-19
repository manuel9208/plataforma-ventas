import { useState } from 'react';
import { useAuth } from '../../../context/AuthContext.jsx';
import Modal from '../../shared/Modal.jsx';
import Boton from '../../shared/Boton.jsx';
import Campo from '../../shared/Campo.jsx';
import Selector from '../../shared/Selector.jsx';
import MensajeError from '../../shared/MensajeError.jsx';
import { formatearMoneda } from '../../../utils/formato.js';
import { contenidoEnBase, costoFino, costoPorBase, numero, unidadDe } from './formatoInventario.js';
import { armarDatos, estadoInicial, revisar } from './insumoForm.js';

const ETIQUETAS = { nombre: 'Nombre', codigo: 'Código', descripcion: 'Descripción', presentacion: 'Presentación' };

const Seccion = ({ titulo, children }) => (
  <div className="space-y-4">
    <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-400 pt-2">{titulo}</h3>
    {children}
  </div>
);

export default function FormularioInsumo({ insumo, opciones, onGuardar, onCerrar }) {
  const { empresa } = useAuth();
  const editando = !!insumo;
  const { unidades, puedeVerCostos } = opciones;
  const [f, setF] = useState(() => estadoInicial(insumo, unidades));
  const [error, setError] = useState('');
  const [detalles, setDetalles] = useState([]);
  const [guardando, setGuardando] = useState(false);

  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));
  const unidad = unidadDe(unidades, f.presUnidad);
  const base = unidad?.base ?? '';
  const contenido = contenidoEnBase(unidades, f.presUnidad, f.presCantidad);
  const porBase = costoPorBase(f.presPrecio, contenido);
  const pres = f.presNombre.trim() || 'presentación';

  // Al editar no se cambia de familia (ml ↔ g ↔ pz): las existencias y recetas ya están en esa unidad
  const permitidas = editando ? unidades.filter((u) => u.base === insumo.unidad) : unidades;

  const enviar = async (e) => {
    e.preventDefault();
    setError('');
    setDetalles([]);
    const aviso = revisar(f);
    if (aviso) {
      setError(aviso);
      return;
    }
    setGuardando(true);
    try {
      await onGuardar(armarDatos(f, { editando, puedeVerCostos }));
      onCerrar();
    } catch (err) {
      setError(err.message);
      setDetalles((err.detalles || []).map((d) => ({ ...d, campo: String(d.campo).split('.')[0] })));
      setGuardando(false);
    }
  };

  return (
    <Modal
      abierto
      ancho="sm:max-w-xl"
      titulo={editando ? 'Editar insumo' : 'Nuevo insumo'}
      onCerrar={onCerrar}
      pie={
        <>
          <Boton variante="secundario" className="flex-1" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" form="form-insumo" className="flex-1" cargando={guardando}>
            Guardar
          </Boton>
        </>
      }
    >
      <form id="form-insumo" onSubmit={enviar} className="space-y-6">
        <Seccion titulo="Insumo">
          <Campo etiqueta="Nombre *" value={f.nombre} onChange={(e) => set('nombre', e.target.value)} placeholder="Ejemplo: Jabón líquido" required />
          <Campo etiqueta="Código (opcional)" value={f.codigo} onChange={(e) => set('codigo', e.target.value)} />
          <Campo etiqueta="Descripción (opcional)" value={f.descripcion} onChange={(e) => set('descripcion', e.target.value)} />
        </Seccion>

        <Seccion titulo="¿Cómo lo compras?">
          <Campo
            etiqueta="Presentación *"
            value={f.presNombre}
            onChange={(e) => set('presNombre', e.target.value)}
            placeholder="Galón, bolsa, caja, cubeta…"
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <Campo
              etiqueta={`¿Cuánto trae cada ${pres.toLowerCase()}? *`}
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              value={f.presCantidad}
              onChange={(e) => set('presCantidad', e.target.value)}
              placeholder="Ejemplo: 3.785"
              required
            />
            <Selector etiqueta="Unidad" value={f.presUnidad} onChange={(e) => set('presUnidad', e.target.value)}>
              {permitidas.map((u) => (
                <option key={u.clave} value={u.clave}>
                  {u.nombre}
                </option>
              ))}
            </Selector>
          </div>
          {contenido && (
            <p className="text-sm text-neutral-600 bg-neutral-50 border border-neutral-200 rounded-2xl px-4 py-3">
              1 {pres.toLowerCase()} = <span className="font-semibold">{numero(contenido)} {base}</span>. Las existencias y las recetas se manejan en {base}.
            </p>
          )}
          {puedeVerCostos && (
            <Campo
              etiqueta={`¿Cuánto te cuesta 1 ${pres.toLowerCase()}?`}
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              value={f.presPrecio}
              onChange={(e) => setF((p) => ({ ...p, presPrecio: e.target.value, precioTocado: true }))}
              placeholder="Ejemplo: 250"
              ayuda={
                porBase !== null
                  ? `${formatearMoneda(Number(f.presPrecio), empresa.moneda)} ÷ ${numero(contenido)} ${base} = ${costoFino(porBase, empresa.moneda)} por ${base}`
                  : 'Vacío = sin costo'
              }
            />
          )}
        </Seccion>

        <p className="text-xs text-neutral-500">
          El mínimo, el máximo y la existencia se capturan por sucursal en la pestaña Existencias.
        </p>

        <MensajeError error={error} detalles={detalles} etiquetas={ETIQUETAS} />
      </form>
    </Modal>
  );
}