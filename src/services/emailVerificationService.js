import crypto from 'crypto';
import { Op } from 'sequelize';
import db from '../config/db.js';
import User from '../models/User.js';
import UserToken from '../models/UserToken.js';
import { sendMail } from '../config/mailer.js';
import { sendTextMessage, canShowDemoSecrets, isVerifyConfigured, startVerifyCode, checkVerifyCode } from './messagingService.js';
import {
  CHANNEL_LABELS, maskEmail, maskPhone, formatCode, isValidCodeFormat, MAX_CODE_ATTEMPTS
} from '../utils/contactRules.js';

const RESEND_LIMIT_PER_HOUR = 3;

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

// Migración 008: la verificación sale por el canal que elige el usuario (correo, SMS o WhatsApp).
// Cada envío lleva un enlace (24 h) y un código de 6 dígitos para escribirlo en la página,
// útil cuando el enlace se abre en otro dispositivo.
export async function sendVerification(user, { channel = 'email', phone = null } = {}) {
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const recentCount = await UserToken.count({
    where: {
      userId: user.id,
      type: 'email_verification',
      createdAt: { [Op.gte]: oneHourAgo }
    }
  });

  if (recentCount >= RESEND_LIMIT_PER_HOUR) {
    const error = new Error('Too many requests. Please try again in one hour.');
    error.code = 'TOO_MANY_REQUESTS';
    throw error;
  }

  // Solo el último enlace / código sirve
  await UserToken.update(
    { usedAt: new Date() },
    {
      where: {
        userId: user.id,
        type: 'email_verification',
        usedAt: null
      }
    }
  );

  const rawToken = crypto.randomBytes(32).toString('hex');
  const code = formatCode(crypto.randomInt(0, 1000000));
  // SMS con Twilio Verify: el código lo genera Twilio (vence en 10 min); aquí no se guarda código
  const useTwilioVerify = isVerifyConfigured(channel);
  const expiresAt = new Date(Date.now() + (useTwilioVerify ? 10 * 60 * 1000 : 24 * 60 * 60 * 1000));

  const token = await UserToken.create({
    userId: user.id,
    type: 'email_verification',
    channel,
    tokenHash: hashToken(rawToken),
    codeHash: useTwilioVerify ? null : hashToken(code),
    expiresAt
  });

  const appUrl = process.env.APP_URL || 'http://localhost:3000';
  const verificationUrl = `${appUrl}/verify-email?token=${rawToken}`;

  try {
    if (channel === 'email') {
      await sendMail({
        to: user.email,
        subject: 'Verify your account - Tech Parking',
        html: verificationEmailHtml(verificationUrl, code),
        text: `Your Tech Parking verification code is ${code}. You can also open this link (valid for 24 hours): ${verificationUrl}`
      });
      return { channel, destination: maskEmail(user.email), simulated: false, demo: null };
    }

    if (useTwilioVerify) {
      await startVerifyCode({ to: phone, channel });
      return { channel, destination: maskPhone(phone), simulated: false, demo: null, codeOnly: true };
    }

    const result = await sendTextMessage({
      channel,
      to: phone,
      body: `Tech Parking: your verification code is ${code}. Or open ${verificationUrl} (valid 24 h).`
    });
    return {
      channel,
      destination: maskPhone(phone),
      simulated: result.simulated,
      demo: result.simulated && canShowDemoSecrets() ? { link: verificationUrl, code } : null
    };
  } catch (err) {
    console.error(`Verification delivery error (${channel}):`, err);
    await token.destroy(); // lo que no llegó no cuenta para el límite por hora
    const error = new Error(channel === 'email'
      ? 'We could not send the verification email. Please try again later.'
      : `We could not send the ${CHANNEL_LABELS[channel]} message. Please try again later or choose another option.`);
    error.code = 'MAIL_FAILURE';
    throw error;
  }
}

// Se mantiene para el reenvío por correo de HU-012
export async function sendVerificationEmail(user) {
  return sendVerification(user, { channel: 'email' });
}

function verificationEmailHtml(verificationUrl, code) {
  return `
    <div style="font-family: Arial, sans-serif; padding: 20px; background-color: #f4f4f4;">
      <div style="max-width: 500px; margin: 0 auto; background: white; padding: 30px; border-radius: 8px;">
        <h2 style="color: #2565AE;">Verify your account</h2>
        <p>Thank you for registering with Tech Parking. Please confirm your account by clicking the button below:</p>
        <p style="text-align: center; margin: 30px 0;">
          <a href="${verificationUrl}" style="background-color: #2565AE; color: white; padding: 12px 24px; text-decoration: none; border-radius: 5px; font-weight: bold; display: inline-block;">Verify account</a>
        </p>
        <p>Or type this code on the verification page:</p>
        <p style="text-align: center; font-size: 28px; letter-spacing: 6px; font-weight: bold; color: #0f2a5c;">${code}</p>
        <p>The link and the code expire in 24 hours. If you do not verify your account in that time, your registration is deleted and you can sign up again.</p>
        <p style="color: #888; font-size: 12px;">If you did not create an account, you can ignore this email.</p>
      </div>
    </div>
  `;
}

// Verificación con el código de 6 dígitos: 'verified' | 'already_verified' | 'wrong' | 'expired' | 'locked' | 'invalid'
export async function verifyCode(userId, rawCode) {
  const user = await User.findByPk(userId);
  if (!user) return { status: 'invalid' };
  if (user.emailVerifiedAt) return { status: 'already_verified' };
  if (!isValidCodeFormat(rawCode)) return { status: 'wrong', remaining: null };

  const token = await UserToken.findOne({
    where: { userId, type: 'email_verification', usedAt: null },
    order: [['createdAt', 'DESC'], ['id', 'DESC']]
  });
  if (!token) return { status: 'invalid' };
  if (token.expiresAt < new Date()) return { status: 'expired' };
  if (token.attempts >= MAX_CODE_ATTEMPTS) return { status: 'locked' };

  // Código enviado con Twilio Verify (SMS): lo comprueba Twilio con el celular de la cuenta
  const viaTwilioVerify = !token.codeHash && token.channel === 'sms';
  if (!token.codeHash && !viaTwilioVerify) return { status: 'invalid' };
  const matches = viaTwilioVerify
    ? await checkVerifyCode({ to: user.phone, code: String(rawCode).trim() })
    : token.codeHash === hashToken(String(rawCode).trim());

  if (!matches) {
    await token.increment('attempts');
    const remaining = MAX_CODE_ATTEMPTS - (token.attempts + 1);
    return remaining <= 0 ? { status: 'locked' } : { status: 'wrong', remaining };
  }

  await markVerified(user, token);
  return { status: 'verified' };
}

async function markVerified(user, tokenRecord) {
  const t = await db.transaction();
  try {
    const now = new Date();
    await tokenRecord.update({ usedAt: now }, { transaction: t });
    await user.update({ emailVerifiedAt: now, verificationChannel: tokenRecord.channel || 'email' }, { transaction: t });
    await t.commit();
  } catch (err) {
    await t.rollback();
    console.error('Database transaction error during verification:', err);
    throw new Error('We were unable to verify your account at this time. Please try again in a few minutes.');
  }
}

export async function verifyToken(rawToken) {
  if (!rawToken || typeof rawToken !== 'string') {
    return 'invalid';
  }

  const tokenHash = hashToken(rawToken);

  const tokenRecord = await UserToken.findOne({
    where: {
      tokenHash,
      type: 'email_verification'
    }
  });

 if (!tokenRecord) {
    return 'invalid';
  }

  const user = await User.findByPk(tokenRecord.userId);
  if (!user) {
    return 'invalid';
  }

  if (user.emailVerifiedAt) {
    return 'already_verified';
  }

  // Usado sin que el correo esté verificado = un enlace reemplazado por uno más nuevo
  if (tokenRecord.usedAt) {
    return 'invalid';
  }

  if (tokenRecord.expiresAt < new Date()) {
    return 'expired';
  }
  
  await markVerified(user, tokenRecord);
  return 'verified';
}