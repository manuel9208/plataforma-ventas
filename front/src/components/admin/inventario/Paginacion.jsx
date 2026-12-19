import Boton from '../../shared/Boton.jsx';

export default function Paginacion({ pagina, totalPaginas, onPagina }) {
  if (totalPaginas <= 1) return null;
  return (
    <div className="flex items-center justify-between mt-5">
      <Boton compacto variante="secundario" disabled={pagina <= 1} onClick={() => onPagina(pagina - 1)}>
        Anterior
      </Boton>
      <span className="text-sm text-neutral-500">
        {pagina} de {totalPaginas}
      </span>
      <Boton compacto variante="secundario" disabled={pagina >= totalPaginas} onClick={() => onPagina(pagina + 1)}>
        Siguiente
      </Boton>
    </div>
  );
}