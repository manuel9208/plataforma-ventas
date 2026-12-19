import { useMemo, useState } from 'react';
import Boton from '../../shared/Boton.jsx';
import * as svc from '../../../services/inventario.service.js';
import { costoFino, esPieza, estadoVisual, nuevoId, numero } from './formatoInventario.js';

const NUM = 'w-full min-h-11 px-3 rounded-l-2xl bg-white border border-r-0 border-neutral-300 text-sm outline-none focus:border-[var(--c-primario)] disabled:bg-neutral-100';
const SEL = 'min-h-11 px-2 rounded-r-2xl bg-neutral-100 border border-neutral-300 text-xs font-medium outline-none cursor-pointer disabled:opacity-60';
const r4 = (v) => Math.round(Number(v) * 10000) / 10000;
const txt = (v) => (v == null ? '' : String(v));

export default function FilaExistencia({ insumo: i, sucursalId, unidades = [], puedeEditar, puedeVerCostos, moneda, onGuardado, onMovimientos }) {
  const insumoId = Number(i.insumoId ?? i.id);

  // Solo unidades de la misma familia (ml / g / pz) que la unidad base del insumo
  const permitidas = useMemo(() => {
    const propia = unidades.find((u) => u.clave === i.unidad);
    const base = propia?.base ?? i.unidad;
    const lista = unidades.filter((u) => (u.base ?? u.clave) === base);
    return lista.length ? lista : [{ clave: i.unidad, abreviatura: i.unidad, factor: 1 }];
  }, [unidades, i.unidad]);

  const factor = (clave) => Number(permitidas.find((u) => u.clave === clave)?.factor ?? 1) || 1;

  // Unidad inicial: la más grande que deje un número "limpio" (máx. 2 decimales). 500 ml se queda en ml; 2000 ml -> 2 lt
  const inicial = (valorBase) => {
    const v = Number(valorBase);
    if (!(v > 0)) return i.unidad;
    const limpio = (u) => {
      const q = v / Number(u.factor);
      return q >= 1 && Math.abs(q * 100 - Math.round(q * 100)) < 1e-6;
    };
    const mayor = [...permitidas].filter((u) => Number(u.factor) > 1 && limpio(u)).sort((a, b) => b.factor - a.factor)[0];
    return mayor?.clave ?? i.unidad;
  };
  const mostrar = (valorBase, clave) => (valorBase == null ? '' : String(r4(Number(valorBase) / factor(clave))));

  const [uEx, setUEx] = useState(() => inicial(i.existencia));
  const [uMin, setUMin] = useState(() => inicial(i.stockMinimo));
  const [uMax, setUMax] = useState(() => inicial(i.stockMaximo));
  const [ex, setEx] = useState(() => mostrar(i.existencia, inicial(i.existencia)));
  const [min, setMin] = useState(() => mostrar(i.stockMinimo ?? 0, inicial(i.stockMinimo)));
  const [max, setMax] = useState(() => mostrar(i.stockMaximo, inicial(i.stockMaximo)));
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  // Al cambiar la unidad, el número se convierte para no tener que calcular nada
  const cambiarUnidad = (nueva, actual, setU, valor, setValor) => {
    setU(nueva);
    if (valor !== '' && Number.isFinite(Number(valor))) setValor(String(r4((Number(valor) * factor(actual)) / factor(nueva))));
  };

  const aBase = (valor, clave) => (valor === '' ? null : r4(Number(valor) * factor(clave)));
  const exBase = aBase(ex, uEx);
  const minBase = aBase(min, uMin) ?? 0;
  const maxBase = aBase(max, uMax);

  const cambioEx = exBase !== r4(i.existencia ?? 0);
  const cambioLim = minBase !== r4(i.stockMinimo ?? 0) || maxBase !== (i.stockMaximo == null ? null : r4(i.stockMaximo));
  const sucio = cambioEx || cambioLim;

  const e = estadoVisual(i.estado);
  const contenido = Number(i.presentacion?.contenidoBase) || null;
  const equivalente = contenido && exBase != null ? `≈ ${numero(exBase / contenido)} × ${i.presentacion.nombre}` : '';

  const guardar = async () => {
    setError('');
    if (exBase == null || !(exBase >= 0)) return setError('Escribe el stock actual (0 o más)');
    if (!(minBase >= 0)) return setError('El stock mínimo no es válido');
    if (maxBase != null && maxBase < minBase) return setError('El máximo no puede ser menor al mínimo');
    if (esPieza(i.unidad) && ![exBase, minBase, maxBase ?? 0].every(Number.isInteger)) return setError('Este insumo solo acepta piezas enteras');

    setGuardando(true);
    try {
      if (cambioLim) {
        await svc.guardarLimites(insumoId, {
          sucursalId: Number(sucursalId),
          stockMinimo: minBase,
          stockMaximo: maxBase,
          enPresentaciones: false,
        });
      }
      if (cambioEx) {
        await svc.registrarConteo({
          id: nuevoId(),
          sucursalId: Number(sucursalId),
          motivo: 'Conteo físico',
          lineas: [{ insumoId, contado: exBase, enPresentaciones: false }],
        });
      }
      onGuardado(`"${i.nombre}" guardado`);
    } catch (err) {
      // detalles trae el campo exacto que rechazó el servidor
      const d = (err.detalles || []).map((x) => `${x.campo}: ${x.mensaje ?? x.message ?? ''}`).join(' · ');
      setError(d ? `${err.message} (${d})` : err.message);
      setGuardando(false);
    }
  };

  const campo = (etiqueta, valor, setValor, uSel, setU, ayuda, placeholder) => (
    <div>
      <span className="block text-xs text-neutral-500 mb-1">{etiqueta}</span>
      <div className="flex">
        <input
          type="number" inputMode="decimal" min="0" step="any" placeholder={placeholder}
          value={valor} disabled={!puedeEditar} onChange={(ev) => setValor(ev.target.value)} className={NUM}
        />
        {permitidas.length > 1 ? (
          <select value={uSel} disabled={!puedeEditar} className={SEL}
            onChange={(ev) => cambiarUnidad(ev.target.value, uSel, setU, valor, setValor)}>
            {permitidas.map((u) => <option key={u.clave} value={u.clave}>{u.abreviatura || u.clave}</option>)}
          </select>
        ) : (
          <span className="min-h-11 px-3 rounded-r-2xl bg-neutral-100 border border-neutral-300 text-xs flex items-center">
            {permitidas[0].abreviatura || i.unidad}
          </span>
        )}
      </div>
      {ayuda && <p className="text-xs text-neutral-500 mt-1">{ayuda}</p>}
    </div>
  );

  return (
    <li className="bg-white rounded-2xl p-4 shadow-sm border border-neutral-200/70 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold truncate">{i.nombre}</p>
          {i.codigo && <p className="text-sm text-neutral-500 truncate">{i.codigo}</p>}
        </div>
        <span className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap ${e.clase}`}>{e.texto}</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {campo('Stock actual', ex, setEx, uEx, setUEx, equivalente)}
        {campo('Stock mínimo', min, setMin, uMin, setUMin)}
        {campo('Stock máximo', max, setMax, uMax, setUMax, '', 'Sin límite')}
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-4 text-sm font-medium text-[var(--c-primario)]">
          <button type="button" onClick={() => onMovimientos(i)}>Movimientos</button>
          {puedeVerCostos && i.costo != null && (
            <span className="text-xs font-normal text-neutral-500">{costoFino(i.costo, moneda)} / {i.unidad}</span>
          )}
        </div>
        {puedeEditar && <Boton compacto disabled={!sucio} cargando={guardando} onClick={guardar}>Guardar</Boton>}
      </div>
    </li>
  );
}