import { useState } from 'react';

// Piezas compartidas entre Configuración (AdminNotificaciones) y Caja (LineasWhatsappCaja)
export const ESTADOS_LINEA = {
  desconectado: 'Desconectado',
  conectando: 'Conectando…',
  qr_listo: 'Esperando vinculación',
  conectado: 'Conectado',
};

const btn = 'px-4 min-h-10 rounded-xl text-sm font-medium';
const input =
  'w-full min-h-11 px-3 rounded-xl bg-white border border-[var(--c-borde)] outline-none focus:border-[var(--c-acento)]';
const PASOS = 'WhatsApp → Dispositivos vinculados → Vincular un dispositivo';

export const numeroValido = (n) => /^\d{10}$/.test(n);

// Nunca se muestra el error técnico: solo una indicación clara
export function avisoLinea(l) {
  if (!l.ultimo_error || l.estado !== 'desconectado') return null;
  if (l.ultimo_error.includes('no es el número registrado')) {
    return 'El WhatsApp que se vinculó no es el número registrado. Usa «Vincular de nuevo» con el teléfono correcto.';
  }
  return 'La línea se desconectó de WhatsApp. Usa «Vincular de nuevo».';
}

export function CampoNumero({ valor, onCambiar, className = '' }) {
  return (
    <input
      className={`${input} ${className}`}
      inputMode="numeric"
      maxLength={10}
      placeholder="WhatsApp (10 dígitos)"
      value={valor}
      onChange={(e) => onCambiar(e.target.value.replace(/\D/g, '').slice(0, 10))}
    />
  );
}

export function SelectorMetodo({ valor, onCambiar }) {
  const opciones = [
    { id: 'qr', nombre: 'Con QR' },
    { id: 'codigo', nombre: 'Con código' },
  ];
  return (
    <div className="flex gap-2">
      {opciones.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onCambiar(o.id)}
          className={`${btn} flex-1 ${valor === o.id ? 'bg-[var(--c-primario)] text-white' : 'bg-white border border-neutral-200'}`}
        >
          {o.nombre}
        </button>
      ))}
    </div>
  );
}

const formatearCodigo = (c) => (c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : c);

// Muestra el código de 8 caracteres o el QR, según cómo se esté vinculando
export function VistaVinculacion({ linea }) {
  if (linea.estado !== 'qr_listo') return null;
  if (linea.codigo_vinculacion) {
    return (
      <div className="mt-3 flex flex-col items-center text-center">
        <p className="text-3xl font-mono font-semibold tracking-widest select-all">{formatearCodigo(linea.codigo_vinculacion)}</p>
        <p className="text-xs text-neutral-500 mt-2">{PASOS} → Vincular con número de teléfono, y escribe este código.</p>
      </div>
    );
  }
  if (linea.ultimo_qr) {
    return (
      <div className="mt-3 flex flex-col items-center">
        <img src={linea.ultimo_qr} alt="Código QR de WhatsApp" className="w-56 h-56" />
        <p className="text-xs text-neutral-500 mt-2 text-center">{PASOS}.</p>
      </div>
    );
  }
  return null;
}

export function FormVincularDeNuevo({ linea, ocupado, onVincular, onCancelar }) {
  const [numero, setNumero] = useState(String(linea.numero || '').replace(/\D/g, '').slice(-10));
  const [metodo, setMetodo] = useState(linea.metodo_vinculacion || 'qr');
  const enviar = (ev) => {
    ev.preventDefault();
    onVincular({ numero, metodo });
  };
  return (
    <form onSubmit={enviar} className="mt-3 space-y-2 border-t border-neutral-100 pt-3">
      <CampoNumero valor={numero} onCambiar={setNumero} />
      <SelectorMetodo valor={metodo} onCambiar={setMetodo} />
      <div className="flex gap-2">
        <button type="submit" disabled={ocupado || !numeroValido(numero)} className={`${btn} bg-[var(--c-primario)] text-white disabled:opacity-50`}>
          Vincular
        </button>
        <button type="button" onClick={onCancelar} className={`${btn} bg-white border border-neutral-200`}>
          Cancelar
        </button>
      </div>
    </form>
  );
}