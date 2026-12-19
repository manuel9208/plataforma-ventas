import { apiFetch } from '../utils/apiFetch.js';

export const opciones = () => apiFetch('/inventario/opciones');

// Catálogo de insumos (de la empresa)
export const insumos = (query) => apiFetch('/inventario/insumos', { query });
export const crearInsumo = (cuerpo) => apiFetch('/inventario/insumos', { metodo: 'POST', cuerpo });
export const actualizarInsumo = (id, cuerpo) => apiFetch(`/inventario/insumos/${id}`, { metodo: 'PATCH', cuerpo });

// Existencias y límites por sucursal
export const existencias = (query) => apiFetch('/inventario/existencias', { query });
export const guardarLimites = (insumoId, cuerpo) => apiFetch(`/inventario/existencias/${insumoId}`, { metodo: 'PATCH', cuerpo });

// Kardex y movimientos
export const movimientos = (query) => apiFetch('/inventario/movimientos', { query });
export const registrarMovimiento = (datos) => apiFetch('/inventario/movimientos', { metodo: 'POST', cuerpo: datos });
export const registrarConteo = (datos) => apiFetch('/inventario/conteos', { metodo: 'POST', cuerpo: datos });
export const registrarTraspaso = (datos) => apiFetch('/inventario/traspasos', { metodo: 'POST', cuerpo: datos });