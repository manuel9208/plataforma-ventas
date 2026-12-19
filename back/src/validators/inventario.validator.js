import { z } from 'zod';
import { TIPOS_MANUALES, TIPOS_MOVIMIENTO, CLAVES_UNIDAD_INSUMO } from '@plataforma/calculos';
import { fecha } from './comunes.validator.js';

const idUrl = z.coerce.number().int().positive();
const id = z.number().int().positive();
const maxDecimales = (n) => (v) => Math.abs(v * 10 ** n - Math.round(v * 10 ** n)) < 1e-6;
const cantidad = z.number().positive('Debe ser mayor a 0').max(99999999).refine(maxDecimales(4), 'Máximo 4 decimales');
const cantidadOCero = z.number().min(0, 'No puede ser negativa').max(99999999).refine(maxDecimales(4), 'Máximo 4 decimales');
const operacion = z.string().uuid('Operación inválida');
const motivo = z.string().trim().min(3, 'Escribe el motivo').max(200);
const sinRepetidos = (l) => new Set(l.map((x) => x.insumoId)).size === l.length;
const paginas = {
  limite: z.coerce.number().int().min(1).max(100).default(25),
  pagina: z.coerce.number().int().min(1).default(1),
};

// ---------- Catálogo de insumos ----------
const presentacion = z
  .object({
    nombre: z.string().trim().min(1, 'Escribe cómo lo compras').max(60),
    unidad: z.enum(CLAVES_UNIDAD_INSUMO),
    cantidad: z.number().positive('Debe ser mayor a 0').max(99999999).refine(maxDecimales(4), 'Máximo 4 decimales'),
    precio: z.number().min(0).max(9999999.99).refine(maxDecimales(2), 'Máximo 2 decimales').nullable().optional(),
  })
  .strict();

export const insumosQuery = z.object({
  buscar: z.string().trim().max(60).optional(),
  estado: z.enum(['activos', 'inactivos', 'todos']).default('activos'),
  ...paginas,
});

export const insumoParams = z.object({ id: idUrl });

export const insumoBody = z
  .object({
    nombre: z.string().trim().min(2, 'Mínimo 2 letras').max(100),
    codigo: z.string().trim().min(1).max(30).optional(),
    descripcion: z.string().trim().min(1).max(300).optional(),
    presentacion,
  })
  .strict();

export const insumoPatch = z
  .object({
    nombre: z.string().trim().min(2).max(100).optional(),
    codigo: z.string().trim().min(1).max(30).nullable().optional(),
    descripcion: z.string().trim().min(1).max(300).nullable().optional(),
    presentacion: presentacion.optional(),
    activo: z.boolean().optional(),
    motivoBaja: motivo.optional(),
  })
  .strict()
  .refine((b) => Object.keys(b).length > 0, 'No hay nada que cambiar');

// ---------- Existencias por sucursal ----------
export const existenciasQuery = z.object({
  sucursalId: idUrl,
  buscar: z.string().trim().max(60).optional(),
  estado: z.enum(['todos', 'surtir', 'agotado']).default('todos'),
  ...paginas,
});

export const limitesParams = z.object({ insumoId: idUrl });

export const limitesBody = z
  .object({
    sucursalId: id,
    stockMinimo: cantidadOCero,
    stockMaximo: cantidadOCero.nullable().default(null),
    enPresentaciones: z.boolean().default(false),
  })
  .strict()
  .refine((b) => b.stockMaximo === null || b.stockMaximo >= b.stockMinimo, {
    message: 'El máximo no puede ser menor al mínimo',
    path: ['stockMaximo'],
  });

// ---------- Kardex y movimientos ----------
export const movimientosQuery = z
  .object({
    sucursalId: idUrl,
    insumoId: idUrl.optional(),
    tipo: z.enum(TIPOS_MOVIMIENTO).optional(),
    desde: fecha.optional(),
    hasta: fecha.optional(),
    ...paginas,
  })
  .refine((q) => !q.desde || !q.hasta || q.desde <= q.hasta, { message: 'La fecha final es anterior a la inicial', path: ['hasta'] });

export const movimientoBody = z
  .object({
    id: operacion,
    sucursalId: id,
    tipo: z.enum(TIPOS_MANUALES),
    motivo: motivo.optional(),
    lineas: z
      .array(
        z
          .object({
            insumoId: id,
            cantidad,
            enPresentaciones: z.boolean().default(false), // "3 garrafas" en lugar de "12000 ml"
            costo: z.number().min(0).max(9999999.99).refine(maxDecimales(2), 'Máximo 2 decimales').optional(), // por la unidad elegida
          })
          .strict()
      )
      .min(1, 'Agrega al menos un insumo')
      .max(100)
      .refine(sinRepetidos, 'Hay insumos repetidos'),
  })
  .strict();

export const conteoBody = z
  .object({
    id: operacion,
    sucursalId: id,
    motivo: motivo.optional(),
    lineas: z
      .array(z.object({ insumoId: id, contado: cantidadOCero, enPresentaciones: z.boolean().default(false) }).strict())
      .min(1)
      .max(200)
      .refine(sinRepetidos, 'Hay insumos repetidos'),
  })
  .strict();

export const traspasoBody = z
  .object({
    id: operacion,
    origenId: id,
    destinoId: id,
    motivo: motivo.optional(),
    lineas: z
      .array(z.object({ insumoId: id, cantidad, enPresentaciones: z.boolean().default(false) }).strict())
      .min(1)
      .max(100)
      .refine(sinRepetidos, 'Hay insumos repetidos'),
  })
  .strict()
  .refine((b) => b.origenId !== b.destinoId, { message: 'Elige dos sucursales distintas', path: ['destinoId'] });