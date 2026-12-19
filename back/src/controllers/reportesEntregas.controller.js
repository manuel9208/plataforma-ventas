import { asyncHandler } from '../utils/asyncHandler.js';
import * as entregas from '../services/reportesEntregas.service.js';

export const verResumen = asyncHandler(async (req, res) => {
  res.json(await entregas.resumen(req.usuario, req.datos.query));
});

export const verLista = asyncHandler(async (req, res) => {
  res.json(await entregas.lista(req.usuario, req.datos.query));
});