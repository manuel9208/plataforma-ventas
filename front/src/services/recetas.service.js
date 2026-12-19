import { apiFetch } from '../utils/apiFetch.js';

export const opciones = () => apiFetch('/recetas/opciones');
// query: { origen, sucursalId, productoId? | servicioId + tipoArticuloId | extraId + tipoArticuloId? }
export const ver = (query) => apiFetch('/recetas', { query });
export const guardar = (cuerpo) => apiFetch('/recetas', { metodo: 'PUT', cuerpo });
export const replicar = (cuerpo) => apiFetch('/recetas/replicar', { metodo: 'POST', cuerpo });