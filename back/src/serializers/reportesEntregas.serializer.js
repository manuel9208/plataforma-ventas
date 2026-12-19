import { TIPOS_ENTREGA } from '../utils/tiposEntrega.js';

const vacio = () => ({ entregas: 0, notas: 0, articulos: 0 });

export function resumenEntregas({ porTipo, porEncargado }) {
  const tipos = Object.fromEntries(TIPOS_ENTREGA.map((t) => [t, vacio()]));
  for (const f of porTipo) {
    tipos[f.tipo] = { entregas: Number(f.entregas), notas: Number(f.notas), articulos: Number(f.articulos) };
  }
  return {
    total: porTipo.reduce((s, f) => s + Number(f.entregas), 0),
    tipos,
    encargados: porEncargado.map((f) => ({
      id: Number(f.id),
      nombre: f.nombre,
      entregas: Number(f.entregas),
      articulos: Number(f.articulos),
    })),
  };
}

export function filaEntrega(f) {
  return {
    id: f.id,
    ventaId: f.venta_id,
    folio: f.folio,
    entregadaEn: f.creado_en,
    zonaHoraria: f.zona,
    sucursal: f.sucursal,
    cliente: f.cliente_nombre ?? null,
    articulos: Number(f.articulos),
    tipo: f.tipo,
    entrego: f.entrego,
    autorizo: f.autorizo ?? null,
    recoge: f.recoge_nombre ?? null,
    motivo: f.motivo ?? null,
  };
}