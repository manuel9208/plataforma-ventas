import { PESTANAS_MOVIMIENTO } from '@plataforma/calculos';

const n = (v) => Number(v ?? 0);

export function filaMovimiento(f) {
  const cancelada = Boolean(f.cancelada);
  const entregada = Boolean(f.entregada);
  return {
    id: f.id,
    folio: f.folio,
    sucursal: f.sucursal,
    zonaHoraria: f.zona,
    cliente: f.cliente_nombre ?? null,
    telefono: f.cliente_telefono ?? null,
    cajero: f.cajero,
    creadaEn: f.creado_en,
    entregadaEn: f.entregada_en ?? null,
    entrego: f.entrego ?? null,
    recogio: f.recogio ?? null,
    articulosEntregados: n(f.articulos_entregados),
    prometidaVencida: f.prometida_vencida ?? null,
    total: n(f.valor),
    cobradoPeriodo: n(f.cobrado_periodo),
    cobradoAlRecoger: n(f.cobrado_al_recoger),
    pendiente: cancelada ? 0 : n(f.saldo),
    nueva: Boolean(f.nueva),
    entregada,
    parcial: entregada && n(f.en_espera) + n(f.listos) > 0,
    vencida: Boolean(f.vencida),
    cancelada,
  };
}

export function respuestaMovimiento({ contadores, filas, pestana, pagina, limite }) {
  const resumen = Object.fromEntries(
    PESTANAS_MOVIMIENTO.map((p) => [
      p.id,
      {
        notas: n(contadores[`${p.id}_n`]),
        total: n(contadores[`${p.id}_total`]),
        cobrado: n(contadores[`${p.id}_cobrado`]),
        pendiente: n(contadores[`${p.id}_pendiente`]),
      },
    ])
  );
  return { pestana, resumen, datos: filas.map(filaMovimiento), total: resumen[pestana].notas, pagina, limite };
}