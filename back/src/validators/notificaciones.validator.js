import { z } from 'zod';

export const crearLineaBody = z.object({
  sucursalId: z.coerce.number().int().positive().nullable().optional(),
  alias: z.string().trim().min(2).max(60),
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