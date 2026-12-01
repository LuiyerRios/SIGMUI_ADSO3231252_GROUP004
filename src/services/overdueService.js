// Migración 009 · Espacios con el tiempo vencido: solo el empleado los libera.
// La tarea en segundo plano (src/index.js) pone la multa automática y la orden de retiro
// 24 h y 15 min después del vencimiento.
import { QueryTypes } from 'sequelize';
import db from '../config/db.js';
import Notification from '../models/Notification.js';
import { generateFineNumber, FINE_AMOUNT } from '../utils/agentRules.js';
import { AUTO_FINE_AFTER_MINUTES, classifySession, formatOverdue } from '../utils/overdueRules.js';
import { formatCOP } from '../utils/paymentFormat.js';

// Sesiones que todavía ocupan un espacio con el tiempo vencido (las más viejas primero)
export async function listOverdue(now = new Date()) {
  const rows = await db.query(
    `SELECT ps.id, ps.plate, ps.zone, ps.space_id, ps.end_time, ps.removal_required_at,
            f.fine_number, f.amount AS fine_amount
       FROM parking_sessions ps
       LEFT JOIN fines f ON f.session_id = ps.id
      WHERE ps.status = 'active' AND ps.payment_status = 'paid'
        AND ps.released_at IS NULL AND ps.end_time <= NOW()
      ORDER BY ps.end_time ASC`,
    { type: QueryTypes.SELECT }
  );
  return rows.map((r) => {
    const state = classifySession({ endTime: r.end_time, removalRequiredAt: r.removal_required_at }, now);
    return {
      id: r.id,
      plate: r.plate,
      zone: r.zone,
      space: r.space_id || r.zone,
      endedAt: new Date(r.end_time).toLocaleString('en-US', { month: 'short', day: '2-digit', hour: 'numeric', minute: '2-digit' }),
      overdue: formatOverdue(now - new Date(r.end_time)),
      state,
      fine: r.fine_number ? { number: r.fine_number, amountText: formatCOP(r.fine_amount) } : null
    };
  });
}

// Confirmar que el vehículo salió: el espacio queda libre.
// Empleado, supervisor o admin, y SOLO cuando el tiempo pagado ya pasó: mientras las horas
// sigan pagadas nadie puede liberar el espacio ni retirar el vehículo.
// Devuelve 'released' | 'already_released' | 'within_paid_time'
export async function releaseSession(sessionId, userId) {
  const [session] = await db.query(
    `SELECT id, released_at, end_time <= NOW() AS expired FROM parking_sessions
      WHERE id = :sessionId AND payment_status = 'paid' LIMIT 1`,
    { replacements: { sessionId }, type: QueryTypes.SELECT }
  );
  if (!session || session.released_at) return 'already_released';
  if (!Number(session.expired)) return 'within_paid_time';
  await db.query(
    `UPDATE parking_sessions
        SET released_at = NOW(), released_by = :userId,
            status = IF(end_time <= NOW(), 'expired', status)
      WHERE id = :sessionId AND released_at IS NULL`,
    { replacements: { sessionId, userId } }
  );
  return 'released';
}

// Tarea en segundo plano: multa automática + orden de retiro a las 24 h 15 min del vencimiento
export async function processOverdueSessions() {
  const due = await db.query(
    `SELECT ps.id, ps.user_id, ps.plate, ps.zone, ps.space_id,
            EXISTS (SELECT 1 FROM fines f WHERE f.session_id = ps.id) AS has_fine
       FROM parking_sessions ps
      WHERE ps.status = 'active' AND ps.payment_status = 'paid'
        AND ps.released_at IS NULL AND ps.removal_required_at IS NULL
        AND ps.end_time <= NOW() - INTERVAL :minutes MINUTE`,
    { replacements: { minutes: AUTO_FINE_AFTER_MINUTES }, type: QueryTypes.SELECT }
  );

  let fined = 0;
  for (const s of due) {
    const space = s.space_id || `Zone ${s.zone}`;
    await db.transaction(async (transaction) => {
      // Si un empleado ya la multó durante el tiempo vencido, no se cobra dos veces
      if (!Number(s.has_fine)) {
        for (let attempt = 0; attempt < 3; attempt += 1) {
          try {
            await db.query(
              `INSERT INTO fines (fine_number, session_id, plate, agent_id, location, comments, amount)
               VALUES (:fineNumber, :sessionId, :plate, NULL, :location, :comments, :amount)`,
              {
                replacements: {
                  fineNumber: generateFineNumber(),
                  sessionId: s.id,
                  plate: s.plate,
                  location: `Zone ${s.zone} · ${space}`,
                  comments: 'Automatic fine: the vehicle stayed 24 h 15 min after the paid time ended. Removal requested.',
                  amount: FINE_AMOUNT
                },
                transaction
              }
            );
            fined += 1;
            break;
          } catch (err) {
            if (err.name !== 'SequelizeUniqueConstraintError' || attempt === 2) throw err;
          }
        }
      }
      await db.query('UPDATE parking_sessions SET removal_required_at = NOW() WHERE id = :id', {
        replacements: { id: s.id }, transaction
      });
    });

    if (s.user_id) {
      await Notification.create({
        userId: s.user_id,
        type: 'info',
        title: 'Your vehicle will be removed',
        body: `${s.plate} stayed in ${space} more than 24 hours after your paid time ended. A fine was issued and the parking staff will remove the vehicle.`,
        link: '/payments',
        referenceId: s.id,
        readAt: null
      }).catch((err) => {
        if (err.name !== 'SequelizeUniqueConstraintError') console.error('Overdue notice error:', err.message);
      });
    }
  }
  return { flagged: due.length, fined };
}
