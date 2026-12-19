const CLASE = 'flex-1 min-h-11 px-3 rounded-2xl bg-white border border-neutral-300 text-sm outline-none focus:border-[var(--c-primario)]';

// sucursales: [{ id (número), nombre }]
export default function SelectorSucursal({ sucursales, valor, onCambiar, etiqueta = 'Sucursal', excluir }) {
  const lista = excluir ? sucursales.filter((s) => s.id !== excluir) : sucursales;
  if (lista.length === 1 && !excluir) return <p className="text-sm text-neutral-500">{lista[0].nombre}</p>;
  return (
    <label className="flex items-center gap-3 text-sm">
      <span className="text-neutral-500 shrink-0">{etiqueta}</span>
      <select value={valor ?? ''} onChange={(e) => onCambiar(Number(e.target.value))} className={CLASE}>
        {lista.map((s) => (
          <option key={s.id} value={s.id}>
            {s.nombre}
          </option>
        ))}
      </select>
    </label>
  );
}