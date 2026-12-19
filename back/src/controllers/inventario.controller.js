import { asyncHandler } from '../utils/asyncHandler.js';
import * as svc from '../services/inventario.service.js';

export const opciones = asyncHandler(async (req, res) => res.json(await svc.opciones(req.usuario)));
export const insumos = asyncHandler(async (req, res) => res.json(await svc.listarInsumos(req.usuario, req.datos.query)));
export const crearInsumo = asyncHandler(async (req, res) => res.status(201).json(await svc.crearInsumo(req.usuario, req.datos.body, req.ip)));
export const actualizarInsumo = asyncHandler(async (req, res) =>
  res.json(await svc.actualizarInsumo(req.usuario, req.datos.params.id, req.datos.body, req.ip))
);
export const existencias = asyncHandler(async (req, res) => res.json(await svc.existencias(req.usuario, req.datos.query)));
export const guardarLimites = asyncHandler(async (req, res) =>
  res.json(await svc.guardarLimites(req.usuario, req.datos.params, req.datos.body, req.ip))
);
export const movimientos = asyncHandler(async (req, res) => res.json(await svc.movimientos(req.usuario, req.datos.query)));
export const registrar = asyncHandler(async (req, res) => res.status(201).json(await svc.registrar(req.usuario, req.datos.body, req.ip)));
export const contar = asyncHandler(async (req, res) => res.status(201).json(await svc.contar(req.usuario, req.datos.body, req.ip)));
export const traspasar = asyncHandler(async (req, res) => res.status(201).json(await svc.traspasar(req.usuario, req.datos.body, req.ip)));