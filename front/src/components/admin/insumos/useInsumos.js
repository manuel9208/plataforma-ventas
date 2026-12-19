import { useEffect, useState } from 'react';
import * as svc from '../../../services/insumos.service.js';

export const LIMITE = 20;
const OPCIONES_VACIAS = { sucursales: [], unidades: [], puedeVerCostos: false, puedeEditar: false };

export function useInsumos() {
  const [opciones, setOpciones] = useState(OPCIONES_VACIAS);
  const [listo, setListo] = useState(false);
  const [sucursalId, setSucursalId] = useState('');
  const [datos, setDatos] = useState([]);
  const [total, setTotal] = useState(0);
  const [pagina, setPagina] = useState(1);
  const [buscar, setBuscar] = useState('');
  const [estado, setEstado] = useState('activos');
  const [alerta, setAlerta] = useState('todos');
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let vivo = true;
    svc
      .opciones()
      .then((o) => {
        if (!vivo) return;
        setOpciones({ ...OPCIONES_VACIAS, ...o });
        setSucursalId((s) => s || String(o.sucursales?.[0]?.id ?? ''));
        if (!o.sucursales?.length) setCargando(false);
      })
      .catch((e) => {
        if (!vivo) return;
        setError(e.message);
        setCargando(false);
      })
      .finally(() => vivo && setListo(true));
    return () => {
      vivo = false;
    };
  }, []);

  useEffect(() => {
    if (!sucursalId) return undefined;
    let vivo = true;
    setCargando(true);
    const t = setTimeout(
      async () => {
        try {
          const r = await svc.listar({ sucursalId, buscar: buscar || undefined, estado, alerta, pagina, limite: LIMITE });
          if (!vivo) return;
          setDatos(r.datos);
          setTotal(r.total);
          setError('');
        } catch (e) {
          if (vivo) setError(e.message);
        } finally {
          if (vivo) setCargando(false);
        }
      },
      buscar ? 300 : 0
    );
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [sucursalId, buscar, estado, alerta, pagina, version]);

  const recargar = () => setVersion((n) => n + 1);
  const conPagina1 = (fn) => (v) => {
    fn(v);
    setPagina(1);
  };

  return {
    opciones, listo, datos, total, pagina, setPagina,
    totalPaginas: Math.max(1, Math.ceil(total / LIMITE)),
    sucursalId, setSucursalId: conPagina1(setSucursalId),
    buscar, setBuscar: conPagina1(setBuscar),
    estado, setEstado: conPagina1(setEstado),
    alerta, setAlerta: conPagina1(setAlerta),
    cargando, error, recargar,
    actualizar: async (id, d) => {
      await svc.actualizar(id, d);
      recargar();
    },
  };
}