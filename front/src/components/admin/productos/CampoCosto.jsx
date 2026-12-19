import { costoDePresentacion, costoPorUnidadBase } from '@plataforma/calculos';
import Campo from '../../shared/Campo.jsx';
import Selector from '../../shared/Selector.jsx';
import { formatearMoneda } from '../../../utils/formato.js';

// Costo como viene en la factura: "$120 la caja de 12". El servidor lo vuelve a calcular y guarda el costo por unidad base.
// onCambiar(cambios, tocado): "tocado" indica que la persona cambió el monto (solo así se envía).
export default function CampoCosto({ presentaciones, presentacionK, monto, onCambiar, unidadNombre, moneda }) {
  const nombradas = presentaciones.filter((p) => p.nombre.trim());
  const elegida = nombradas.find((p) => String(p._k) === String(presentacionK)) ?? nombradas.find((p) => p.esBase);

  const porUnidad = (() => {
    if (monto === '' || !elegida) return null;
    try {
      return costoPorUnidadBase(Number(monto), Number(elegida.factor));
    } catch {
      return null;
    }
  })();

  // Al cambiar de presentación se conserva el mismo costo por unidad ($120 la caja de 12 -> $10 la pieza)
  const cambiarPresentacion = (k) => {
    const nueva = nombradas.find((p) => String(p._k) === String(k));
    let nuevoMonto = monto;
    if (porUnidad !== null && nueva) {
      try {
        nuevoMonto = String(costoDePresentacion(porUnidad, Number(nueva.factor)));
      } catch {
        nuevoMonto = monto;
      }
    }
    onCambiar({ costoPresentacionK: k, costoMonto: nuevoMonto }, false);
  };

  const nombreElegida = elegida ? elegida.nombre.trim().toLowerCase() : 'cada una';

  return (
    <div className="space-y-3">
      <Selector etiqueta="¿Cómo lo compras?" value={elegida?._k ?? ''} onChange={(e) => cambiarPresentacion(e.target.value)}>
        {nombradas.map((p) => (
          <option key={p._k} value={p._k}>
            {p.nombre.trim()}
          </option>
        ))}
      </Selector>
      <Campo
        etiqueta={`¿Cuánto te cuesta ${nombreElegida}?`}
        type="number"
        inputMode="decimal"
        step="0.01"
        min="0"
        value={monto}
        placeholder="Ejemplo: 120"
        onChange={(e) => onCambiar({ costoMonto: e.target.value }, true)}
        ayuda={
          porUnidad !== null && elegida && !elegida.esBase
            ? `Equivale a ${formatearMoneda(porUnidad, moneda)} por ${unidadNombre.toLowerCase()}`
            : 'Vacío = sin costo'
        }
      />
    </div>
  );
}