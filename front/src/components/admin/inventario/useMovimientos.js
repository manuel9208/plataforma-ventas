import { useEffect, useState } from 'react';
import * as svc from '../../../services/inventario.service.js';

export const LIMITE = 25;

export function useMovimientos(sucursalId, insumoId) {
  const [f, setF] = useState({ tipo: '', desde: '', hasta: '', pagina: 1 });
  const [datos, setDatos] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const rangoMal = Boolean(f.desde && f.hasta && f.desde > f.hasta);

  useEffect(() => {
    if (!sucursalId || rangoMal) return undefined;
    let vivo = true;
    setCargando(true);
    svc
      .movimientos({
        sucursalId,
        insumoId: insumoId || undefined,
        tipo: f.tipo || undefined,
        desde: f.desde || undefined,
        hasta: f.hasta || undefined,
        limite: LIMITE,
        pagina: f.pagina,
      })
      .then((r) => {
        if (!vivo) return;
        setDatos(r);
        setError('');
      })
      .catch((e) => vivo && setError(e.message))
      .finally(() => vivo && setCargando(false));
    return () => {
      vivo = false;
    };
  }, [sucursalId, insumoId, f, rangoMal]);

  return {
    f,
    cambiar: (parcial) => setF((x) => ({ ...x, pagina: 1, ...parcial })),
    irAPagina: (pagina) => setF((x) => ({ ...x, pagina })),
    datos,
    cargando,
    error: rangoMal ? 'La fecha final es anterior a la inicial' : error,
    totalPaginas: Math.max(1, Math.ceil((datos?.total ?? 0) / LIMITE)),
  };
}