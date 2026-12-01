import { Router } from 'express';
import { renderZoneSettings } from '../controllers/zoneAdminController.js';
import { renderAdminHome } from '../controllers/adminHomeController.js';
import { renderDashboard, exportDashboardCsv } from '../controllers/dashboardController.js';
import { renderManageUsers } from '../controllers/userAdminController.js';
import { body } from 'express-validator';
import { requirePermission } from '../middlewares/auth.js';

import { 
  listHelpReports, 
  renderHelpReport, 
  replyHelpReport 
} from '../controllers/helpReportAdminController.js';
import { 
  renderPaymentHistory, 
  exportPayments 
} from '../controllers/paymentHistoryController.js';
import {
  renderAdminSettings,
  updateAdminProfile,
  updateAdminPassword,
  updateAdminNotifications
} from '../controllers/adminSettingsController.js';

// Área de gestión: la usan el supervisor y el admin (super admin).
// Cada ruta pide su permiso (src/utils/roles.js); lo exclusivo del admin queda marcado.
const router = Router();

// HU-010 Admin Parking Zones
router.get('/', requirePermission('parking.view'), renderAdminHome);

// HU-008 Admin Dashboard
router.get('/dashboard', requirePermission('dashboard.view'), renderDashboard);
router.get('/dashboard/export', requirePermission('dashboard.view'), exportDashboardCsv);

// HU-016 Manage users (los datos se cargan desde /api/admin/users)
router.get('/users', requirePermission('users.view'), renderManageUsers);

// HU-017 Admin Payment History Routes
router.get('/payments', requirePermission('payments.view'), renderPaymentHistory);
router.get('/payments/export', requirePermission('payments.view'), exportPayments);

// HU-015 Admin Help Reports Routes
const validateReplyRules = [
  body('response')
    .trim()
    .isLength({ min: 5, max: 1000 })
    .withMessage('Response must be between 5 and 1000 characters.'),
  body('status')
    .isIn(['In_Review', 'Resolved'])
    .withMessage('Invalid status selected.')
];

const canReply = requirePermission('help.reply');
router.get('/help-reports', canReply, listHelpReports);
router.get('/help-reports/:id', canReply, renderHelpReport);
router.post('/help-reports/:id/reply', canReply, validateReplyRules, replyHelpReport);
// HU-018 Admin Settings Routes
// HU-019 (#35): tarifas, horario y regla de extensión por zona
router.get('/zones', requirePermission('zones.rates'), renderZoneSettings); // solo admin

// HU-018: cada uno (supervisor o admin) cambia SU propia cuenta
const ownAccount = requirePermission('account.settings');
router.get('/settings', ownAccount, renderAdminSettings);
router.put('/settings/profile', ownAccount, updateAdminProfile);
router.put('/settings/password', ownAccount, updateAdminPassword);
router.put('/settings/notifications', ownAccount, updateAdminNotifications);

export default router;