// Rutas del empleado (antes "agente de tránsito"; migración 008)
import express from 'express';
import { requirePermission } from '../middlewares/auth.js';
import { renderVerify, renderNewFine } from '../controllers/agentController.js';
import { renderStaffRegister } from '../controllers/staffRegistrationController.js';
import { renderOverdue } from '../controllers/overdueController.js';

const router = express.Router();

router.get('/', (req, res) => res.redirect('/employee/verify'));
router.get('/verify', requirePermission('plates.verify'), renderVerify);     // HU-006
router.get('/fines/new', requirePermission('fines.issue'), renderNewFine);   // HU-007
router.get('/overdue', requirePermission('spaces.release'), renderOverdue);   // HU-023

export default router;

// Registro presencial de usuarios (HU-020): empleado, supervisor y admin
export const staffRouter = express.Router();
staffRouter.get('/register', requirePermission('users.register'), renderStaffRegister);
