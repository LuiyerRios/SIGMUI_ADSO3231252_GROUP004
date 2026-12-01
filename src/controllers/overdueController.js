// HU-023 · Vehículos con el tiempo vencido: lista para el empleado y liberación del espacio
import { listOverdue, releaseSession } from '../services/overdueService.js';

// GET /employee/overdue
export async function renderOverdue(req, res) {
  let sessions = [];
  let errorMessage = null;
  try {
    sessions = await listOverdue();
  } catch (err) {
    console.error('HU-023 overdue list:', err.message);
    errorMessage = 'The list of vehicles with expired time could not be loaded. Please try again.';
  }
  res.render('HU-023', {
    title: 'Expired vehicles | SIGMUI',
    activeMenu: 'overdue',
    pageTitle: 'Expired vehicles',
    pageSubtitle: 'Vehicles still parked after their paid time · release the space when they leave',
    sessions,
    errorMessage
  });
}

// POST /api/employee/sessions/:id/release
export async function releaseSpace(req, res) {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id <= 0) return res.status(404).json({ error: 'Parking session not found.' });
  try {
    // Nadie libera un espacio mientras las horas sigan pagadas (HU-023)
    const result = await releaseSession(id, req.session.user.id);
    if (result === 'already_released') return res.status(409).json({ error: 'This space was already released.' });
    if (result === 'within_paid_time') {
      return res.status(409).json({ error: 'This space is within its paid time. It can be released only after the paid time ends.' });
    }
    res.json({ message: 'The space is free now.' });
  } catch (err) {
    console.error('HU-023 release:', err.message);
    res.status(503).json({ error: 'The space could not be released. Please try again.' });
  }
}
