import { useEffect, useState } from 'react';
import * as svc from '../../../services/inventario.service.js';

export const LIMITE = 25;
const INICIAL = { buscar: '', estado: 'todos', pagina: 1 };

// El componente se monta con key={sucursalId}: al cambiar de sucursal todo vuelve a empezar
export function useExistencias(sucursalId) {
  const [f, setF] = useState(INICIAL);
  const [datos, setDatos] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!sucursalId) return undefined;
    let vivo = true;
    setCargando(true);
    const t = setTimeout(
      async () => {
        try {
          const r = await svc.existencias({
            sucursalId,
            buscar: f.buscar.trim() || undefined,
            estado: f.estado,
            limite: LIMITE,
            pagina: f.pagina,
          });
          if (!vivo) return;
          setDatos(r);
          setError('');
        } catch (e) {
          if (vivo) setError(e.message);
        } finally {
          if (vivo) setCargando(false);
        }
      },
      f.buscar ? 300 : 0
    );
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [sucursalId, f, version]);

  return {
    f,
    cambiar: (parcial) => setF((x) => ({ ...x, pagina: 1, ...parcial })),
    irAPagina: (pagina) => setF((x) => ({ ...x, pagina })),
    datos,
    cargando,
    error,
    totalPaginas: Math.max(1, Math.ceil((datos?.total ?? 0) / LIMITE)),
    recargar: () => setVersion((n) => n + 1),
  };
}