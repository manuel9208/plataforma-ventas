import { useMemo, useRef, useState } from 'react';
import { planCancelacion } from '@plataforma/calculos';
import * as svc from '../../services/notas.service.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { tienePermiso } from '../../utils/permisos.js';
import { nuevoUuid } from '../../utils/uuid.js';
import { autorizacionLista, cuerpoAutorizacion } from '../../utils/autorizacion.js';
import { formatearMoneda } from '../../utils/formato.js';
import Modal from '../shared/Modal.jsx';
import Boton from '../shared/Boton.jsx';
import Campo from '../shared/Campo.jsx';
import Segmentos from '../shared/Segmentos.jsx';
import MensajeError from '../shared/MensajeError.jsx';
import CamposAutorizacion from './CamposAutorizacion.jsx';
import CamposDevolucion from './CamposDevolucion.jsx';
import { PENDIENTE, dosDecimales, sumar } from './ajustes.js';

// Cuánto se le regresa al cliente. Lo que no se devuelve queda como cargo por cancelación.
const OPCIONES_DEVOLVER = [
  { id: 'todo', nombre: 'Todo lo pagado' },
  { id: 'otra', nombre: 'Otra cantidad' },
  { id: 'nada', nombre: 'Nada' },
];

// Cancela servicios En espera (con sus extras) y/o devuelve productos. El servidor recalcula todo.
export default function ModalCancelar({ nota, onListo, onCerrar }) {
  const { usuario, empresa } = useAuth();
  const dinero = (v) => formatearMoneda(v, empresa.moneda);
  const puedeAutorizar = tienePermiso(usuario.permisos, 'notas.cancelar');

  const servicios = nota.servicios.filter((s) => PENDIENTE.includes(s.estado));
  const productos = nota.productos.filter((p) => !p.devuelto);

  const [elegidos, setElegidos] = useState([]);
  const [modo, setModo] = useState('todo'); // todo | otra | nada
  const [montoTexto, setMontoTexto] = useState('');
  const [forma, setForma] = useState('efectivo');
  const [referencia, setReferencia] = useState('');
  const [motivo, setMotivo] = useState('');
  const [auth, setAuth] = useState({ pin: '', telefono: '' });
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  // El id se reutiliza si hay que reintentar: así nunca se cancela dos veces
  const idOperacion = useRef(nuevoUuid());

  // Al cambiar lo elegido, el monto vuelve a "todo lo pagado"
  const alternar = (id) => {
    setModo('todo');
    setMontoTexto('');
    setElegidos((e) => (e.includes(id) ? e.filter((x) => x !== id) : [...e, id]));
  };

  // maximo: lo que se cancela y el tope (lo que el cliente pagó por eso). plan: con el monto elegido.
  // El campo de monto NUNCA desaparece por un monto inválido: el error se muestra debajo del campo.
  const { maximo, plan, problema, errorMonto } = useMemo(() => {
    const vacio = { maximo: null, plan: null, problema: '', errorMonto: '' };
    if (!elegidos.length) return vacio;
    const valores = {
      servicios: sumar(servicios.filter((s) => elegidos.includes(s.partidaId)).flatMap((s) => [s.total, ...s.extras.map((x) => x.total)])),
      productos: sumar(productos.filter((p) => elegidos.includes(p.partidaId)).map((p) => p.total)),
    };

    let base;
    try {
      base = planCancelacion(nota.valores, valores, 0);
    } catch (e) {
      return { ...vacio, problema: e.message };
    }

    let quiere = 0;
    if (base.tope > 0 && modo === 'todo') quiere = base.tope;
    if (base.tope > 0 && modo === 'otra') {
      const texto = montoTexto.trim().replace(',', '.');
      if (!texto) return { ...vacio, maximo: base, errorMonto: 'Escribe cuánto se le devuelve' };
      const n = Number(texto);
      if (!Number.isFinite(n) || n < 0) return { ...vacio, maximo: base, errorMonto: 'Escribe una cantidad válida' };
      quiere = dosDecimales(n);
      if (quiere > base.tope) {
        return { ...vacio, maximo: base, errorMonto: `No puede ser más de ${dinero(base.tope)}: es lo que el cliente pagó por esto` };
      }
    }

    try {
      return { ...vacio, maximo: base, plan: planCancelacion(nota.valores, valores, quiere) };
    } catch (e) {
      return { ...vacio, maximo: base, errorMonto: e.message };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elegidos, modo, montoTexto, nota]);

  const conDinero = !!plan && plan.devuelto > 0;
  const completo = !!plan && !errorMonto && motivo.trim().length >= 3 && autorizacionLista(auth, puedeAutorizar) && !enviando;

  const cancelar = async (e) => {
    e.preventDefault();
    if (!completo) return;
    setEnviando(true);
    setError('');
    try {
      const r = await svc.cancelar(nota.id, {
        id: idOperacion.current,
        partidaIds: elegidos,
        devolver: plan.devuelto,
        ...(plan.devuelto > 0 ? { forma, ...(referencia.trim() ? { referencia: referencia.trim() } : {}) } : {}),
        motivo: motivo.trim(),
        autorizacion: cuerpoAutorizacion(auth, puedeAutorizar),
      });
      onListo(r);
    } catch (err) {
      setError(err.message);
      setEnviando(false);
    }
  };

  const nadaQueCancelar = !servicios.length && !productos.length;

  return (
    <Modal
      abierto
      ancho="sm:max-w-xl"
      titulo="Cancelar artículos"
      onCerrar={enviando ? () => {} : onCerrar}
      pie={
        <>
          <Boton variante="secundario" className="flex-1" disabled={enviando} onClick={onCerrar}>
            Volver
          </Boton>
          <Boton type="submit" form="form-cancelar" variante="peligro" className="flex-1" disabled={!completo} cargando={enviando}>
            Cancelar
          </Boton>
        </>
      }
    >
      <form id="form-cancelar" onSubmit={cancelar} className="space-y-5">
        {nadaQueCancelar ? (
          <p className="text-neutral-500">No hay nada que cancelar. Un trabajo Listo o Entregado solo admite reembolso.</p>
        ) : (
          <>
            <fieldset>
              <legend className="text-sm font-medium text-neutral-600 mb-2">¿Qué se cancela?</legend>
              <div className="space-y-2">
                {servicios.map((s) => {
                  const datos = Object.values(s.articulo).join(' · ');
                  return (
                    <label key={s.partidaId} className="flex items-start gap-3 rounded-2xl border border-[var(--c-borde)] bg-[#faf8f3] p-3 min-h-14">
                      <input type="checkbox" className="size-5 mt-0.5 accent-[var(--c-primario)]" checked={elegidos.includes(s.partidaId)} onChange={() => alternar(s.partidaId)} />
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{s.nombre}</span>
                        {datos && <span className="block text-xs text-neutral-500">{datos}</span>}
                        {s.extras.length > 0 && <span className="block text-xs text-neutral-500">+ {s.extras.map((x) => x.nombre).join(', ')}</span>}
                      </span>
                      <span className="font-medium shrink-0">{dinero(sumar([s.total, ...s.extras.map((x) => x.total)]))}</span>
                    </label>
                  );
                })}
                {productos.map((p) => (
                  <label key={p.partidaId} className="flex items-start gap-3 rounded-2xl border border-[var(--c-borde)] bg-[#faf8f3] p-3 min-h-14">
                    <input type="checkbox" className="size-5 mt-0.5 accent-[var(--c-primario)]" checked={elegidos.includes(p.partidaId)} onChange={() => alternar(p.partidaId)} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">{p.nombre}</span>
                      <span className="block text-xs text-neutral-500">Producto · se devuelve</span>
                    </span>
                    <span className="font-medium shrink-0">{dinero(p.total)}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            {maximo && (
              <div className="rounded-2xl bg-[#faf8f3] border border-[var(--c-borde)] p-4 space-y-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-neutral-600">Se cancela</span>
                  <span className="font-semibold">{dinero(maximo.cancelado)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-neutral-600">El cliente pagó por esto</span>
                  <span className="font-semibold">{dinero(maximo.tope)}</span>
                </div>

                {maximo.tope > 0 ? (
                  <>
                    <div className="space-y-2">
                      <p className="font-medium text-neutral-700">¿Cuánto se le devuelve?</p>
                      <Segmentos opciones={OPCIONES_DEVOLVER} valor={modo} onCambio={setModo} />
                    </div>

                    {modo === 'otra' && (
                      <Campo
                        etiqueta="Cantidad a devolver"
                        type="text"
                        inputMode="decimal"
                        autoFocus
                        placeholder={`De $0 a ${dinero(maximo.tope)}`}
                        value={montoTexto}
                        onChange={(e) => setMontoTexto(e.target.value)}
                      />
                    )}
                    {errorMonto && <p className="text-sm text-red-600">{errorMonto}</p>}

                    {plan && (
                      <div className="rounded-xl bg-white border border-[var(--c-borde)] p-3 space-y-1">
                        <div className="flex justify-between">
                          <span className="text-neutral-600">Se le devuelve al cliente</span>
                          <span className="font-semibold">{dinero(plan.devuelto)}</span>
                        </div>
                        {plan.retenido > 0 && (
                          <div className="flex justify-between text-neutral-500">
                            <span>Se queda el negocio (cargo por cancelación)</span>
                            <span>{dinero(plan.retenido)}</span>
                          </div>
                        )}
                      </div>
                    )}
                    <p className="text-xs text-neutral-400">
                      Solo se devuelve lo que el cliente pagó. Lo que faltaba por pagar ya no se le cobra.
                    </p>
                  </>
                ) : (
                  <p className="text-neutral-500">El cliente no ha pagado nada de esto: no hay dinero que devolver.</p>
                )}
              </div>
            )}
            {problema && <p className="text-sm text-red-600">{problema}</p>}

            {elegidos.length > 0 && (
              <>
                <CamposDevolucion
                  conDinero={conDinero}
                  forma={forma}
                  onForma={setForma}
                  referencia={referencia}
                  onReferencia={setReferencia}
                  motivo={motivo}
                  onMotivo={setMotivo}
                />
                <CamposAutorizacion valor={auth} onCambio={setAuth} puedeAutorizar={puedeAutorizar} />
              </>
            )}
          </>
        )}
        <MensajeError error={error} />
      </form>
    </Modal>
  );
}