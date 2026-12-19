import { z } from 'zod';

const idUrl = z.coerce.number().int().positive();
const id = z.number().int().positive();
const max4Decimales = (v) => Math.abs(v * 10000 - Math.round(v * 10000)) < 1e-6;
const max2Decimales = (v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6;

const ORIGENES = ['producto', 'servicio', 'extra'];
const MENSAJE = 'Faltan datos de la receta (producto, servicio + tipo de artículo, o extra)';
// Producto: productoId · Servicio: servicioId + tipoArticuloId · Extra: extraId (tipoArticuloId vacío = receta de respaldo)
const completo = (d) =>
  d.origen === 'producto' ? Boolean(d.productoId) : d.origen === 'servicio' ? Boolean(d.servicioId && d.tipoArticuloId) : Boolean(d.extraId);

export const verQuery = z
  .object({
    origen: z.enum(ORIGENES),
    sucursalId: idUrl,
    productoId: idUrl.optional(),
    servicioId: idUrl.optional(),
    extraId: idUrl.optional(),
    tipoArticuloId: idUrl.optional(),
  })
  .refine(completo, MENSAJE);

const renglon = z
  .object({
    insumoId: id,
    cantidad: z.number().positive().max(1000000).refine(max4Decimales, 'La cantidad admite máximo 4 decimales'),
    mermaPct: z.number().min(0).max(100).refine(max2Decimales, 'La merma admite máximo 2 decimales').default(0),
  })
  .strict();

export const guardarBody = z
  .object({
    origen: z.enum(ORIGENES),
    sucursalId: id,
    productoId: id.optional(),
    servicioId: id.optional(),
    extraId: id.optional(),
    tipoArticuloId: id.nullable().optional(),
    renglones: z
      .array(renglon)
      .max(50, 'Máximo 50 insumos por receta')
      .refine((l) => new Set(l.map((r) => r.insumoId)).size === l.length, 'Hay insumos repetidos'),
  })
  .strict()
  .refine(completo, MENSAJE);

// alcance 'una' = solo la receta indicada · 'todas' = todas las recetas de ese origen (productos, servicios o extras)
export const replicarBody = z
  .object({
    origen: z.enum(ORIGENES),
    origenSucursalId: id,
    destinoIds: z.array(id).min(1, 'Elige al menos una sucursal').max(50).refine((l) => new Set(l).size === l.length, 'Hay sucursales repetidas'),
    alcance: z.enum(['una', 'todas']),
    modo: z.enum(['reemplazar', 'omitir']).default('reemplazar'),
    productoId: id.optional(),
    servicioId: id.optional(),
    extraId: id.optional(),
    tipoArticuloId: id.nullable().optional(),
  })
  .strict()
  .refine((d) => !d.destinoIds.includes(d.origenSucursalId), { message: 'La sucursal de origen no puede ser destino', path: ['destinoIds'] })
  .refine((d) => d.alcance === 'todas' || completo(d), MENSAJE);