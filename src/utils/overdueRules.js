// Vehículos con el tiempo vencido (migración 009). Reglas puras para Jest.
//  - Mientras el tiempo pagado está vigente (incluido quien reservó 12 h o 1 día) no aplica nada.
//  - Al vencerse, el espacio sigue ocupado ("overdue") hasta que un EMPLEADO confirma que el vehículo salió.
//  - 24 h y 15 min después del vencimiento, si nadie lo liberó: multa automática y "removal" (retirar el vehículo).

export const AUTO_FINE_AFTER_MINUTES = 24 * 60 + 15;

const MINUTE = 60 * 1000;

// session: { endTime, releasedAt, removalRequiredAt } → 'released' | 'active' | 'overdue' | 'removal'
export function classifySession(session, now = new Date()) {
  if (!session || session.releasedAt) return 'released';
  const end = new Date(session.endTime).getTime();
  if (end > now.getTime()) return 'active';
  if (session.removalRequiredAt || now.getTime() - end >= AUTO_FINE_AFTER_MINUTES * MINUTE) return 'removal';
  return 'overdue';
}

// ¿Ya toca la multa automática y la orden de retiro?
export function isAutoFineDue(session, now = new Date()) {
  if (!session || session.releasedAt || session.removalRequiredAt) return false;
  return now.getTime() - new Date(session.endTime).getTime() >= AUTO_FINE_AFTER_MINUTES * MINUTE;
}

// Tiempo para mostrar: "2 h 05 min"
export function formatOverdue(ms) {
  const total = Math.max(0, Math.floor(ms / MINUTE));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min`;
}
