import { exigirEmpresa } from '../utils/tenant.js';

// Cambia el PIN de una nota recién creada cuando el ticket no llegó a la caja (señal caída).
// Solo quien la creó, dentro de la ventana de minutos, si la nota tenía PIN y aún no se entrega nada.
export async function reemitirPinNota(db, empresaId, { ventaId, usuarioId, pinHash, minutos }) {
  exigirEmpresa(empresaId);
  const r = await db.query(
    `UPDATE ventas v SET pin_entrega_hash = $3
     WHERE v.empresa_id = $1 AND v.id = $2 AND v.usuario_id = $4
       AND v.tiene_servicios AND v.pin_entrega_hash IS NOT NULL
       AND v.creado_en > now() - make_interval(mins => $5::int)
       AND NOT EXISTS (
         SELECT 1 FROM venta_partidas vp
         JOIN partida_servicio ps ON ps.partida_id = vp.id AND ps.empresa_id = vp.empresa_id
         WHERE vp.empresa_id = v.empresa_id AND vp.venta_id = v.id AND ps.estado_trabajo = 'entregado')
     RETURNING v.cliente_id, v.sucursal_id`,
    [empresaId, ventaId, pinHash, usuarioId, minutos]
  );
  return r.rows[0] || null;
}