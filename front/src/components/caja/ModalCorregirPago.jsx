import { useState } from 'react';
import * as svc from '../../services/notas.service.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { ETIQUETA_FORMA } from '../../utils/formasPago.js';
import { formatearFechaHora, formatearMoneda } from '../../utils/formato.js';
import Modal from '../shared/Modal.jsx';
import Boton from '../shared/Boton.jsx';
import Campo from '../shared/Campo.jsx';
import MensajeError from '../shared/MensajeError.jsx';
import Segmentos from '../shared/Segmentos.jsx';

// Cambia la forma de un pago (ej. se cobró como efectivo y era tarjeta). El monto y el saldo no cambian.
// Queda registrado en TU turno: un renglón en negativo de la forma original y uno en positivo de la nueva.
export default function ModalCorregirPago({ nota, pago, onListo, onCerrar }) {
  const { empresa } = useAuth();
  const dinero = (v) => formatearMoneda(v, empresa.moneda);

  const opciones = Object.keys(ETIQUETA_FORMA)
    .filter((f) => f !== pago.forma)
    .map((f) => ({ id: f, nombre: ETIQUETA_FORMA[f] }));

  const [forma, setForma] = useState(opciones[0]?.id ?? '');
  const [referencia, setReferencia] = useState('');
  const [motivo, setMotivo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');

  const completo = Boolean(forma) && motivo.trim().length >= 3 && !enviando;

  const guardar = async (e) => {
    e.preventDefault();
    if (!completo) return;
    setEnviando(true);
    setError('');
    try {
      const r = await svc.corregirPago(nota.id, pago.id, {
        forma,
        motivo: motivo.trim(),
        ...(forma !== 'efectivo' && referencia.trim() ? { referencia: referencia.trim() } : {}),
      });
      onListo(r);
    } catch (err) {
      setError(err.message);
      setEnviando(false);
    }
  };

  return (
    <Modal
      abierto
      ancho="sm:max-w-md"
      titulo="Corregir forma de pago"
      onCerrar={enviando ? () => {} : onCerrar}
      pie={
        <>
          <Boton variante="secundario" className="flex-1" disabled={enviando} onClick={onCerrar}>
            Volver
          </Boton>
          <Boton type="submit" form="form-corregir-pago" className="flex-1" disabled={!completo} cargando={enviando}>
            Corregir
          </Boton>
        </>
      }
    >
      <form id="form-corregir-pago" onSubmit={guardar} className="space-y-5">
        <div className="rounded-2xl bg-[#faf8f3] border border-[var(--c-borde)] p-4 text-sm space-y-1">
          <div className="flex justify-between">
            <span className="text-neutral-600">Se registró como</span>
            <span className="font-semibold">{ETIQUETA_FORMA[pago.forma]}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-neutral-600">Monto</span>
            <span className="font-semibold">{dinero(pago.monto)}</span>
          </div>
          <p className="text-xs text-neutral-400 pt-1">
            {formatearFechaHora(pago.creadoEn, nota.zonaHoraria)} · {pago.cobro} · {pago.caja}
          </p>
        </div>

        <div>
          <p className="text-sm font-medium text-neutral-600 mb-2">¿Cómo se pagó en realidad?</p>
          <Segmentos opciones={opciones} valor={forma} onCambio={setForma} />
        </div>

        {forma !== 'efectivo' && (
          <Campo
            etiqueta="Referencia (opcional)"
            value={referencia}
            onChange={(e) => setReferencia(e.target.value)}
            maxLength={60}
            ayuda="Últimos dígitos de la tarjeta o folio de la transferencia."
          />
        )}

        <Campo
          etiqueta="Motivo"
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          maxLength={200}
          ayuda="Queda registrado con tu nombre. Este pago ya no se podrá volver a corregir."
        />

        <p className="text-xs text-neutral-500">
          El saldo de la nota no cambia. En tu corte se resta {dinero(pago.monto)} de {ETIQUETA_FORMA[pago.forma]} y se suma a{' '}
          {ETIQUETA_FORMA[forma] ?? '…'}.
        </p>

        <MensajeError error={error} />
      </form>
    </Modal>
  );
}