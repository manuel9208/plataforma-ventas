import { useEffect, useState } from 'react';
import * as svc from '../../../services/inventario.service.js';

export const LIMITE = 25;
const INICIAL = { buscar: '', estado: 'activos', pagina: 1 };

export function useInsumos() {
  const [f, setF] = useState(INICIAL);
  const [datos, setDatos] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let vivo = true;
    setCargando(true);
    const t = setTimeout(
      async () => {
        try {
          const r = await svc.insumos({ buscar: f.buscar.trim() || undefined, estado: f.estado, limite: LIMITE, pagina: f.pagina });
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
  }, [f, version]);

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