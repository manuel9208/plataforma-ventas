import { useEffect, useMemo, useState } from 'react';
import * as svc from '../../services/caja.service.js';

const POR_PAGINA = 24; // mismo tamaño que ya usa la Caja
const MAX_PAGINAS = 40; // tope de seguridad (960 servicios)

const normalizar = (t) =>
  (t ?? '').toString().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

// Carga TODOS los servicios de la sucursal y deja solo los que tienen precio para el tipo de artículo.
// La búsqueda se hace aquí mismo, sin volver a pedir al servidor.
export function useServiciosPorTipo(tipoArticuloId) {
  const [todos, setTodos] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [buscar, setBuscar] = useState('');

  useEffect(() => {
    let vivo = true;
    (async () => {
      setCargando(true);
      setError('');
      try {
        const porId = new Map();
        for (let pagina = 1; pagina <= MAX_PAGINAS; pagina++) {
          const r = await svc.servicios({ pagina, limite: POR_PAGINA });
          if (!vivo) return;
          r.datos.forEach((s) => porId.set(s.id, s));
          if (!r.datos.length || porId.size >= r.total) break;
        }
        if (vivo) setTodos([...porId.values()]);
      } catch (e) {
        if (vivo) setError(e.message);
      } finally {
        if (vivo) setCargando(false);
      }
    })();
    return () => {
      vivo = false;
    };
  }, []);

  const grupos = useMemo(() => {
    const q = normalizar(buscar);
    const opciones = todos
      .map((s) => ({ s, p: s.precios.find((x) => x.tipoArticuloId === tipoArticuloId) }))
      .filter((x) => x.p && (!q || normalizar(`${x.s.nombre} ${x.s.departamento ?? ''}`).includes(q)))
      .sort(
        (a, b) =>
          (a.s.departamento ?? '').localeCompare(b.s.departamento ?? '', 'es') || a.s.nombre.localeCompare(b.s.nombre, 'es')
      );
    const mapa = new Map();
    for (const o of opciones) {
      const dep = o.s.departamento || 'Otros';
      if (!mapa.has(dep)) mapa.set(dep, []);
      mapa.get(dep).push(o);
    }
    return [...mapa.entries()].map(([departamento, items]) => ({ departamento, items }));
  }, [todos, buscar, tipoArticuloId]);

  return { grupos, cargando, error, buscar, setBuscar };
}