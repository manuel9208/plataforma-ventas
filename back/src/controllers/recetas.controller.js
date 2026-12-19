import { asyncHandler } from '../utils/asyncHandler.js';
import * as svc from '../services/recetas.service.js';

export const ver = asyncHandler(async (req, res) => res.json(await svc.ver(req.usuario, req.datos.query)));
export const guardar = asyncHandler(async (req, res) => res.json(await svc.guardar(req.usuario, req.datos.body, req.ip)));
export const replicar = asyncHandler(async (req, res) => res.json(await svc.replicar(req.usuario, req.datos.body, req.ip)));
export const opciones = asyncHandler(async (req, res) => res.json(await svc.opciones(req.usuario)));