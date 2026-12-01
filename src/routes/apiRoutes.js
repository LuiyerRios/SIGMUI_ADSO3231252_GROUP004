import express from 'express';
import { QueryTypes } from 'sequelize';
import db from '../config/db.js';
import { requireRole, requirePermission } from '../middlewares/auth.js';
import { listZones, saveZone, saveVehicleRate } from '../controllers/zoneAdminController.js';
import { getAdminSpaces, getAdminStats, getConfig } from '../services/adminParkingService.js';
import {
  listUsers, saveUser, changeUserStatus, removeUser, saveVehicle, removeVehicle
} from '../controllers/userAdminController.js';

import { plateStatus, createFine } from '../controllers/agentController.js';
import {
  registerAccountByStaff, registerTemporaryByStaff, lookupTemporaryPlate
} from '../controllers/staffRegistrationController.js';
import { publicZones } from '../controllers/publicMapController.js';
import { releaseSpace } from '../controllers/overdueController.js';

const router = express.Router();

// HU-000: mapa público (solo conteos de espacios libres por zona, sin datos personales)
router.get('/public/zones', publicZones);
const adminOnly = requireRole('admin');   // Exclusivo del admin (super admin)
const allow = requirePermission;          // Permisos por rol (src/utils/roles.js)
const VALID_STATUS = ['available', 'occupied'];

// Sesión pagada que todavía ocupa un espacio: vigente o con el tiempo vencido sin liberar (migración 009)
const ACTIVE_SESSION_WHERE = `status = 'active' AND payment_status = 'paid' AND released_at IS NULL`;

// HU-010: espacios con su ocupación real + tarjetas de resumen
router.get('/parking-spaces', allow('parking.view'), async (req, res) => {
  try {
    const [spaces, stats] = await Promise.all([getAdminSpaces(), getAdminStats()]);
    res.json({ spaces, stats });
  } catch (error) {
    console.error('GET /api/parking-spaces:', error.message);
    res.status(500).json({ error: 'The system cannot retrieve parking data.' });
  }
});

// HU-010: configuración actual del mapa
router.get('/parking-config', allow('parking.view'), async (req, res) => {
  try {
    res.json(await getConfig());
  } catch (error) {
    console.error('GET /api/parking-config:', error.message);
    res.status(500).json({ error: 'The system cannot retrieve parking data.' });
  }
});

// HU-010: cambiar el estado manual de un espacio
router.put('/parking-spaces/:id', allow('parking.status'), async (req, res) => {
  const { id } = req.params;
  const status = req.body?.status;

  if (!/^[A-F]\d{1,2}$/.test(id) || !VALID_STATUS.includes(status)) {
    return res.status(400).json({ error: 'Invalid space or status.' });
  }

  try {
    // HU-023: mientras las horas sigan pagadas nadie puede liberar el espacio.
    // Si el tiempo pagado ya pasó, el supervisor o el admin lo pueden marcar como libre
    // (la sesión vencida queda liberada a su nombre, igual que cuando lo hace el empleado).
    if (status === 'available') {
      const [active] = await db.query(
        `SELECT id, end_time <= NOW() AS expired FROM parking_sessions
          WHERE space_id = :id AND ${ACTIVE_SESSION_WHERE} ORDER BY end_time DESC LIMIT 1`,
        { replacements: { id }, type: QueryTypes.SELECT }
      );
      if (active && !Number(active.expired)) {
        return res.status(409).json({ error: 'This space is within its paid time. It can be released only after the paid time ends.' });
      }
      if (active) {
        await db.query(
          `UPDATE parking_sessions SET released_at = NOW(), released_by = :userId, status = 'expired'
            WHERE space_id = :id AND ${ACTIVE_SESSION_WHERE} AND end_time <= NOW()`,
          { replacements: { id, userId: req.session.user.id } }
        );
      }
    }

    const [, affected] = await db.query(
      `UPDATE parking_spaces
       SET status = :status,
           description = :description,
           entry_time = IF(:status = 'occupied', COALESCE(entry_time, NOW()), NULL),
           vehicle_id = IF(:status = 'occupied', vehicle_id, NULL)
       WHERE id = :id`,
      { replacements: { id, status, description: status === 'occupied' ? 'Vehicle parked' : 'Space available' } }
    );

    // affectedRows es 0 también cuando el espacio ya tenía ese estado (por ejemplo, la ocupación
    // venía de una sesión vencida que se acaba de liberar): solo es error si el espacio no existe
    if (affected && affected.affectedRows === 0) {
      const [exists] = await db.query('SELECT id FROM parking_spaces WHERE id = :id', { replacements: { id }, type: QueryTypes.SELECT });
      if (!exists) return res.status(404).json({ error: 'Invalid space or status.' });
    }

    res.json({ message: `Space ${id} updated successfully.` });
  } catch (error) {
    console.error('PUT /api/parking-spaces:', error.message);
    res.status(500).json({ error: 'Changes cannot be saved due to system failure.' });
  }
});

// HU-010: redimensionar el mapa (borra y vuelve a crear los espacios)
router.post('/parking-config', allow('parking.configure'), async (req, res) => {
  const body = req.body ?? {};
  const spacesPerZone = Number.parseInt(body.spacesPerZone, 10);
  const rawZones = Array.isArray(body.zones) ? body.zones : String(body.zones || '').split(',');
  const zones = [...new Set(rawZones.map((z) => String(z).trim().toUpperCase()).filter((z) => /^[A-F]$/.test(z)))];

  // Mínimo 4 espacios por zona: los 3 primeros son preferenciales (migración 007) y queda al menos uno regular
  if (!Number.isInteger(spacesPerZone) || spacesPerZone < 4 || spacesPerZone > 50 || zones.length === 0) {
    return res.status(400).json({ error: 'Invalid configuration: 4-50 spaces and zones A-F.' });
  }

  const t = await db.transaction();
  try {
    // No se puede redimensionar con conductores parqueados (sus sesiones quedarían sin espacio)
    const [active] = await db.query(
      `SELECT COUNT(*) AS total FROM parking_sessions WHERE ${ACTIVE_SESSION_WHERE} FOR UPDATE`,
      { type: QueryTypes.SELECT, transaction: t }
    );
    if (Number(active.total) > 0) {
      await t.rollback();
      return res.status(409).json({ error: 'You cannot resize the map while there are parked vehicles (including vehicles with expired time).' });
    }

    // zones_list se guarda como texto separado por comas: 'A,B,C,D'
    await db.query(
      `INSERT INTO parking_config (id, spaces_per_zone, zones_list) VALUES (1, :spacesPerZone, :zonesList)
       ON DUPLICATE KEY UPDATE spaces_per_zone = :spacesPerZone, zones_list = :zonesList`,
      { replacements: { spacesPerZone, zonesList: zones.join(',') }, transaction: t }
    );
    await db.query('DELETE FROM parking_spaces', { transaction: t });

    const placeholders = [];
    const values = [];
    zones.forEach((zone) => {
      for (let n = 1; n <= spacesPerZone; n++) {
        placeholders.push('(?, ?, ?)');
        // Los espacios 1, 2 y 3 de cada zona son preferenciales (discapacidad, embarazo o trato especial)
        values.push(`${zone}${n}`, zone, n <= 3 ? 'preferential' : 'regular');
      }
    });
    await db.query(`INSERT INTO parking_spaces (id, zone, space_type) VALUES ${placeholders.join(', ')}`, { replacements: values, transaction: t });

    await t.commit();
    res.json({ message: 'Parking capacity and layout successfully reconfigured.' });
  } catch (error) {
    await t.rollback();
    console.error('POST /api/parking-config:', error.message);
    res.status(500).json({ error: 'Changes cannot be saved due to system failure.' });
  }
});

// HU-006 / HU-007: empleado (antes agente de tránsito)
router.get('/plates/:plate/status', allow('plates.verify'), plateStatus);
router.post('/fines', allow('fines.issue'), createFine);
// HU-023: solo el empleado libera el espacio cuando el vehículo sale
router.post('/employee/sessions/:id/release', allow('spaces.release'), releaseSpace);

// HU-020: registro presencial de usuarios y usuarios temporales
router.post('/staff/users', allow('users.register'), registerAccountByStaff);
router.post('/staff/temporary', allow('users.register'), registerTemporaryByStaff);
router.get('/staff/temporary/:plate', allow('users.register'), lookupTemporaryPlate);

// HU-016: gestión de usuarios y vehículos (admin)
// HU-019 (#35): tarifas y reglas por zona (admin)
router.get('/admin/zones', adminOnly, listZones);
router.put('/admin/zones/:code', adminOnly, saveZone);
// Migración 007: tarifa por tipo de vehículo (admin)
router.put('/admin/vehicle-rates/:type', adminOnly, saveVehicleRate);

router.get('/admin/users', allow('users.view'), listUsers);
router.put('/admin/users/:id', allow('users.edit'), saveUser);
router.patch('/admin/users/:id/status', allow('users.status'), changeUserStatus);
router.delete('/admin/users/:id', allow('users.delete'), removeUser);
router.post('/admin/vehicles', allow('users.edit'), saveVehicle);
router.put('/admin/vehicles/:id', allow('users.edit'), saveVehicle);
router.delete('/admin/vehicles/:id', allow('users.edit'), removeVehicle);

export default router;