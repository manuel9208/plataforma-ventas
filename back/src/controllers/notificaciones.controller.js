import { asyncHandler } from '../utils/asyncHandler.js';
import * as service from '../services/notificaciones.service.js';

export const listarLineas = asyncHandler(async (req, res) => {
  res.json({ datos: await service.listarLineas(req.usuario) });
});

export const listarSucursales = asyncHandler(async (req, res) => {
  res.json({ datos: await service.listarSucursales(req.usuario) });
});

export const listarLineasCaja = asyncHandler(async (req, res) => {
  res.json({ datos: await service.listarLineasCaja(req.usuario) });
});

export const crearLineaCaja = asyncHandler(async (req, res) => {
  res.status(201).json({ datos: await service.crearLineaCaja(req.usuario, req.datos.body) });
});

export const crearLinea = asyncHandler(async (req, res) => {
  res.status(201).json({ datos: await service.crearLinea(req.usuario, req.datos.body) });
});

export const desconectarLinea = asyncHandler(async (req, res) => {
  res.json(await service.desconectarLinea(req.usuario, req.datos.params.id));
});

export const eliminarLinea = asyncHandler(async (req, res) => {
  res.json(await service.eliminarLinea(req.usuario, req.datos.params.id));
});

export const listarEventos = asyncHandler(async (req, res) => {
  res.json({ datos: await service.listarEventos(req.usuario, req.datos.query.sucursalId ?? null) });
});

export const guardarEvento = asyncHandler(async (req, res) => {
  res.json(await service.guardarEvento(req.usuario, req.datos.body));
});

export const revincularLinea = asyncHandler(async (req, res) => {
  res.json({ datos: await service.revincularLinea(req.usuario, req.datos.params.id, req.datos.body) });
});

export const revincularLineaCaja = asyncHandler(async (req, res) => {
  res.json({ datos: await service.revincularLineaCaja(req.usuario, req.datos.params.id, req.datos.body) });
});