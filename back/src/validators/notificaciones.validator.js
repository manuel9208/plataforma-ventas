import { z } from 'zod';

const numeroWhatsapp = z.string().trim().regex(/^\d{10}$/, 'El número debe tener 10 dígitos');
const metodoVinculacion = z.enum(['qr', 'codigo']).default('qr');

export const crearLineaBody = z.object({
  sucursalId: z.coerce.number().int().positive().nullable().optional(),
  alias: z.string().trim().min(2).max(60),
  numero: numeroWhatsapp,
  metodo: metodoVinculacion,
});

export const revincularLineaBody = z.object({
  numero: numeroWhatsapp.optional(),
  metodo: metodoVinculacion,
});

export const lineaIdParam = z.object({
  id: z.coerce.number().int().positive(),
});

export const eventosQuery = z.object({
  sucursalId: z.coerce.number().int().positive().optional(),
});

export const configurarEventoBody = z.object({
  evento: z.string().trim().min(2).max(80),
  sucursalId: z.coerce.number().int().positive().nullable().optional(),
  activo: z.boolean(),
  plantilla: z.string().max(2000),
  minutosAgrupacion: z.coerce.number().int().min(1).max(120).default(15),
});