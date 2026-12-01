import { body, validationResult } from 'express-validator';
import User from '../models/User.js';
import { verifyToken, sendVerificationEmail, sendVerification, verifyCode } from '../services/emailVerificationService.js';
import { CHANNEL_LABELS, maskEmail, validateChannelChoice } from '../utils/contactRules.js';

export const handleVerifyEmail = async (req, res) => {
  const token = req.query.token;

  if (!token) {
    return res.status(400).render('HU-012', {
      title: 'Email Verification | SIGMUI',
      status: 'invalid',
      message: 'Invalid verification link.'
    });
  }

  try {
    const result = await verifyToken(token);

    let message = '';
    let status = result;

    switch (result) {
      case 'verified':
        message = 'Your account has been verified. You can now sign in.';
        break;
      case 'already_verified':
        message = 'This account has already been verified. You can sign in.';
        break;
      case 'expired':
        message = 'This verification link has expired.';
        break;
      case 'invalid':
      default:
        status = 'invalid';
        message = 'Invalid verification link.';
        break;
    }

    return res.render('HU-012', {
      title: 'Email Verification | SIGMUI',
      status,
      message
    });
  } catch (error) {
    console.error('Error during email verification:', error);
    return res.status(500).render('HU-012', {
      title: 'Email Verification | SIGMUI',
      status: 'error',
      message: 'We were unable to verify your email at this time. Please try again in a few minutes.'
    });
  }
};

export const validateResendRules = [
  body('email')
    .trim()
    .notEmpty()
    .withMessage('Email address is required.')
    .isEmail()
    .withMessage('Please enter a valid email address.')
    .toLowerCase()
];

export const handleResendEmail = async (req, res) => {
  const errors = validationResult(req);
  const genericSuccessMessage = 'If an account exists with that email address, a new verification link has been sent.';

  if (!errors.isEmpty()) {
    return res.status(400).render('HU-012', {
      title: 'Email Verification | SIGMUI',
      status: 'error',
      message: errors.array()[0].msg,
      showResendForm: true
    });
  }

  const { email } = req.body;

  try {
    const user = await User.findOne({ where: { email } });

    // Si el usuario no existe o ya está verificado, responde con el mensaje genérico (sin revelar cuentas)
    if (!user || user.emailVerifiedAt) {
      return res.render('HU-012', {
        title: 'Email Verification | SIGMUI',
        status: 'info',
        message: genericSuccessMessage
      });
    }

    await sendVerificationEmail(user);

    return res.render('HU-012', {
      title: 'Email Verification | SIGMUI',
      status: 'info',
      message: genericSuccessMessage
    });
  } catch (error) {
    console.error('Error in handleResendEmail:', error);

    let displayMessage = 'We could not send the verification email. Please try again later.';

    if (error.code === 'TOO_MANY_REQUESTS') {
      displayMessage = 'Too many requests. Please try again in one hour.';
    } else if (error.code === 'MAIL_FAILURE') {
      displayMessage = 'We could not send the verification email. Please try again later.';
    }

    return res.status(error.code === 'TOO_MANY_REQUESTS' ? 429 : 503).render('HU-012', {
      title: 'Email Verification | SIGMUI',
      status: 'error',
      message: displayMessage,
      showResendForm: true,
      resendEmail: email
    });
  }
};
// ---------------------------------------------------------------------
// Migración 008 · Verificación por correo, SMS o WhatsApp (elige el usuario)
// Al registrarse (o al intentar entrar sin verificar) el usuario llega directo aquí;
// la sesión guarda solo el id de la cuenta pendiente, nunca la deja entrar al sistema.
// ---------------------------------------------------------------------
const ACCOUNT_VIEW = 'HU-012-account';

async function pendingUser(req) {
  const userId = req.session?.pendingVerification?.userId;
  if (!userId) return null;
  return User.findByPk(userId);
}

function accountLocals(user, extra = {}) {
  return {
    title: 'Verify your account | SIGMUI',
    name: user.fullName,
    hasEmail: Boolean(user.email),
    maskedEmail: user.email ? maskEmail(user.email) : null,
    phone: user.phone || '',
    channel: extra.channel || (user.email ? 'email' : 'whatsapp'),
    channelLabels: CHANNEL_LABELS,
    ...extra
  };
}

// GET /verify-account
export const renderVerifyAccount = async (req, res) => {
  const user = await pendingUser(req).catch(() => null);
  if (!user) return res.redirect('/login');
  if (user.emailVerifiedAt) {
    delete req.session.pendingVerification;
    return res.render(ACCOUNT_VIEW, accountLocals(user, { state: 'verified' }));
  }
  res.render(ACCOUNT_VIEW, accountLocals(user, { state: req.session.pendingVerification.sent ? 'sent' : 'choose', ...req.session.pendingVerification.sent }));
};

// POST /verify-account/send  { channel, phone }
export const handleSendVerification = async (req, res) => {
  const user = await pendingUser(req).catch(() => null);
  if (!user) return res.redirect('/login');
  if (user.emailVerifiedAt) return res.redirect('/verify-account');

  const { value, error } = validateChannelChoice({ channel: req.body.channel, phone: req.body.phone, email: user.email });
  if (error) {
    return res.status(400).render(ACCOUNT_VIEW, accountLocals(user, {
      state: 'choose', error, channel: req.body.channel, phone: req.body.phone || user.phone || ''
    }));
  }

  try {
    // El celular que escribe el usuario queda en su cuenta (todavía no está verificada)
    if (value.phone && value.phone !== user.phone) await user.update({ phone: value.phone });
    const result = await sendVerification(user, value);
    const sent = {
      channel: result.channel,
      destination: result.destination,
      simulated: result.simulated,
      demo: result.demo,
      codeOnly: Boolean(result.codeOnly)
    };
    req.session.pendingVerification.sent = sent;
    return res.render(ACCOUNT_VIEW, accountLocals(user, { state: 'sent', ...sent }));
  } catch (err) {
    const tooMany = err.code === 'TOO_MANY_REQUESTS';
    return res.status(tooMany ? 429 : 503).render(ACCOUNT_VIEW, accountLocals(user, {
      state: 'choose',
      error: tooMany ? 'Too many requests. Please try again in one hour.' : err.message,
      channel: value.channel,
      phone: value.phone || ''
    }));
  }
};

// POST /verify-account/code  { code }
export const handleVerifyCode = async (req, res) => {
  const user = await pendingUser(req).catch(() => null);
  if (!user) return res.redirect('/login');
  const sent = req.session.pendingVerification.sent || {};

  try {
    const result = await verifyCode(user.id, req.body.code);
    if (result.status === 'verified' || result.status === 'already_verified') {
      delete req.session.pendingVerification;
      return res.render(ACCOUNT_VIEW, accountLocals(user, { state: 'verified' }));
    }
    const messages = {
      wrong: result.remaining
        ? `The code is not correct. You have ${result.remaining} attempt${result.remaining === 1 ? '' : 's'} left.`
        : 'Please enter the 6-digit code.',
      expired: 'This code has expired. Send a new one.',
      locked: 'Too many wrong attempts. Send a new code.',
      invalid: 'There is no active code. Send a new one.'
    };
    const mustResend = ['expired', 'locked', 'invalid'].includes(result.status);
    if (mustResend) delete req.session.pendingVerification.sent;
    return res.status(400).render(ACCOUNT_VIEW, accountLocals(user, {
      state: mustResend ? 'choose' : 'sent', ...sent, error: messages[result.status]
    }));
  } catch (err) {
    console.error('Error verifying code:', err);
    return res.status(503).render(ACCOUNT_VIEW, accountLocals(user, {
      state: 'sent', ...sent, error: 'We were unable to verify your account at this time. Please try again in a few minutes.'
    }));
  }
};

// GET /verify-account/change → volver a elegir canal
export const handleChangeChannel = (req, res) => {
  if (req.session?.pendingVerification) delete req.session.pendingVerification.sent;
  res.redirect('/verify-account');
};
