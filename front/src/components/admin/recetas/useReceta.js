import { useEffect, useState } from 'react';
import * as svc from '../../../services/recetas.service.js';

// lugar: null o { origen, sucursalId, productoId | servicioId + tipoArticuloId | extraId (+ tipoArticuloId) }
export function useReceta(lugar) {
  const clave = lugar ? JSON.stringify(lugar) : '';
  const [datos, setDatos] = useState(null); // { clave, receta }
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const [recarga, setRecarga] = useState(0);

  useEffect(() => {
    if (!clave) return undefined;
    let vivo = true;
    setCargando(true);
    setError('');
    svc
      .ver(JSON.parse(clave))
      .then((receta) => {
        if (!vivo) return;
        setDatos({ clave, receta });
        setVersion((v) => v + 1);
      })
      .catch((e) => vivo && setError(e.message))
      .finally(() => vivo && setCargando(false));
    return () => {
      vivo = false;
    };
  }, [clave, recarga]);

  return {
    // Solo se entrega si corresponde a lo elegido ahora (evita ver un instante la receta anterior)
    receta: clave && datos?.clave === clave ? datos.receta : null,
    cargando,
    error: clave ? error : '',
    version,
    clave,
    recargar: () => setRecarga((n) => n + 1),
  };
}