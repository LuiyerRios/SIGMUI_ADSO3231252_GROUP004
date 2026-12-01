import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import { HOME_BY_ROLE } from '../middlewares/auth.js';

const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 15;
const GENERIC_ERROR = 'Invalid credentials or user does not exist.';

export const renderLogin = (req, res) => {
  res.render('HU-001', {
    title: 'Sign in | SIGMUI',
    error: req.query.expired ? 'Your session has expired. Please log in again.' : null,
    notice: req.query.reset ? 'Your password was changed successfully. You can now sign in.' : null // HU-009
  });
};

export const login = async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const fail = (error, status = 401, extraParams = {}) => 
    res.status(status).render('HU-001', { title: 'Sign in | SIGMUI', error, email, ...extraParams });

  if (!email || !password) return fail(GENERIC_ERROR, 400);

  try {
    const user = await User.findOne({ where: { email } });
    if (!user) return fail(GENERIC_ERROR);

    if (user.lockoutUntil && user.lockoutUntil > new Date()) {
      return fail(`Your account is locked for ${LOCK_MINUTES} minutes due to too many failed attempts.`, 423);
    }

    const isValid = await bcrypt.compare(password, user.password);
    if (!isValid) {
      const attempts = user.failedAttempts + 1;
      if (attempts >= MAX_ATTEMPTS) {
        await user.update({ failedAttempts: 0, lockoutUntil: new Date(Date.now() + LOCK_MINUTES * 60 * 1000) });
        return fail(`Your account is locked for ${LOCK_MINUTES} minutes due to too many failed attempts.`, 423);
      }
      await user.update({ failedAttempts: attempts });
      return fail(GENERIC_ERROR);
    }

    // HU-016: el admin puede suspender cuentas (la contraseña ya fue validada)
    if (user.status === 'suspended') {
      return fail('Your account is suspended. Please contact the administrator.', 403);
    }

    // Cuenta sin verificar (HU-012 / migración 008): va directo a verificar por correo, SMS o WhatsApp
    if (!user.emailVerifiedAt) {
      await user.update({ failedAttempts: 0 });
      req.session.pendingVerification = { userId: user.id };
      return req.session.save(() => res.redirect('/verify-account'));
    }

    await user.update({ failedAttempts: 0, lockoutUntil: null });

    // HU-000: parqueo elegido en el mapa del inicio (solo para conductores)
    const afterLogin = user.role === 'driver' ? req.session.afterLogin : null;
    req.session.regenerate((err) => {
      if (err) return fail('Error connecting to the security server. Please try again later.', 503);
      req.session.user = { id: user.id, name: user.fullName, email: user.email, role: user.role };
      req.session.save(() => res.redirect(afterLogin || HOME_BY_ROLE[user.role] || '/login'));
    });
  } catch (error) {
    console.error('Login error:', error.message);
    return fail('Error connecting to the security server. Please try again later.', 503);
  }
};

export const logout = (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('connect.sid');
    res.redirect('/login');
  });
};