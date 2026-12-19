import { apiFetch } from '../utils/apiFetch.js';

export const opciones = () => apiFetch('/insumos/opciones');
// query: { sucursalId, buscar?, estado: activos|inactivos|todos, alerta: todos|surtir|agotado, pagina, limite }
export const listar = (query) => apiFetch('/insumos', { query });
export const crear = (cuerpo) => apiFetch('/insumos', { metodo: 'POST', cuerpo });
export const actualizar = (id, cuerpo) => apiFetch(`/insumos/${id}`, { metodo: 'PATCH', cuerpo });
export const movimientos = (id, query) => apiFetch(`/insumos/${id}/movimientos`, { query });
// cuerpo: { id (uuid), sucursalId, tipo, cantidad, enPresentaciones, costo?, motivo? }
export const mover = (id, cuerpo) => apiFetch(`/insumos/${id}/movimientos`, { metodo: 'POST', cuerpo });