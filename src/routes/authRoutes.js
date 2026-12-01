import express from 'express';
import { login, logout, renderLogin } from '../controllers/authController.js';
import {
  handleVerifyEmail, handleResendEmail, validateResendRules,
  renderVerifyAccount, handleSendVerification, handleVerifyCode, handleChangeChannel
} from '../controllers/verifyEmailController.js';
import { handleSignup, validateSignupRules } from '../controllers/signupController.js';
import { HOME_BY_ROLE } from '../middlewares/auth.js';
import {
  renderForgotPassword, handleForgotPassword, renderResetPassword, handleResetPassword
} from '../controllers/passwordResetController.js';

const router = express.Router();

router.get('/', (req, res) => {
  const user = req.session?.user;
  res.redirect(user ? HOME_BY_ROLE[user.role] : '/home');
});
// HU-000 Home / landing page pública (tarifa y tiempo máximo de demo); con sesión, va al panel de su rol
router.get('/home', (req, res) => {
  const user = req.session?.user;
  if (user) return res.redirect(HOME_BY_ROLE[user.role]);
  res.render('HU-000', { title: 'Tech Parking | SIGMUI', rate: 2400, maxStay: '24 h' });
});
// HU-000: si llega desde el mapa del inicio (?zone=A&hours=2), se recuerda el parqueo elegido
// para abrir "Start parking" con esa zona y ese tiempo después de verificar e iniciar sesión.
function rememberParkingIntent(req, res, next) {
  const zone = String(req.query.zone || '').toUpperCase();
  const hours = Number.parseInt(req.query.hours, 10);
  if (/^[A-F]$/.test(zone) && [1, 2, 3, 4, 12, 24].includes(hours)) { // 24 = 1 día
    req.session.afterLogin = `/parking/start?zone=${zone}&hours=${hours}`;
  }
  next();
}

router.get('/login', rememberParkingIntent, renderLogin);
router.post('/login', login);
router.get('/logout', logout);
router.get('/signup', rememberParkingIntent, (req, res) => res.render('HU-002', {
  title: 'Sign up | SIGMUI',
  parkingIntent: req.session.afterLogin || null
}));
router.post('/signup', validateSignupRules, handleSignup);
// HU-009 Forgot your password
router.get('/forgot-password', renderForgotPassword);
router.post('/forgot-password', handleForgotPassword);
router.get('/reset-password', renderResetPassword);
router.post('/reset-password', handleResetPassword);

// HU-012 Email Verification Routes
router.get('/verify-email', handleVerifyEmail);
router.post('/verify-email/resend', validateResendRules, handleResendEmail);
// Migración 008: verificación por correo, SMS o WhatsApp (justo después de registrarse)
router.get('/verify-account', renderVerifyAccount);
router.post('/verify-account/send', handleSendVerification);
router.post('/verify-account/code', handleVerifyCode);
router.get('/verify-account/change', handleChangeChannel);

export default router;