import { useEffect, useState } from 'react';
import * as svc from '../../../services/inventario.service.js';

export function useOpcionesInventario() {
  const [opciones, setOpciones] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let vivo = true;
    svc
      .opciones()
      .then((o) => vivo && setOpciones(o))
      .catch((e) => vivo && setError(e.message));
    return () => {
      vivo = false;
    };
  }, []);

  return { opciones, error };
}