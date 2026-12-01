// HU-020 · Registro presencial: el personal crea cuentas normales o usuarios temporales
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { QueryTypes } from 'sequelize';
import db from '../config/db.js';
import User from '../models/User.js';
import UserToken from '../models/UserToken.js';
import { sendMail } from '../config/mailer.js';
import { sendTextMessage, canShowDemoSecrets } from './messagingService.js';
import { recordParkingPayment, PaymentError } from './paymentService.js';
import { maskEmail, maskPhone, CHANNEL_LABELS } from '../utils/contactRules.js';
import { STAFF_MESSAGES, temporaryExpiry } from '../utils/staffRegistrationRules.js';
import { formatCOP } from '../utils/paymentFormat.js';

const SETUP_LINK_TTL_MS = 48 * 60 * 60 * 1000; // el enlace para crear la contraseña dura 48 h
const hashToken = (raw) => crypto.createHash('sha256').update(raw).digest('hex');

export class StaffRegistrationError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// Contraseña aleatoria que nadie conoce: la cuenta solo se usa después de crear la propia
async function unusablePasswordHash() {
  return bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10);
}

async function findVehicleOwner(plate, transaction) {
  const [row] = await db.query(
    `SELECT v.id AS vehicle_id, u.id AS user_id, u.account_type, u.phone
       FROM vehicles v LEFT JOIN users u ON u.id = v.user_id
      WHERE v.plate = :plate LIMIT 1`,
    { replacements: { plate }, type: QueryTypes.SELECT, transaction }
  );
  return row || null;
}

// --- Cuenta normal ---------------------------------------------------------------------------
export async function registerAccount(data, actorId) {
  const { fullName, email, phone, vehicleType, plate, channel } = data;

  if (await User.findOne({ where: { email } })) throw new StaffRegistrationError(STAFF_MESSAGES.duplicateEmail, 409);
  if (await findVehicleOwner(plate)) throw new StaffRegistrationError(STAFF_MESSAGES.duplicatePlate, 409);

  const passwordHash = await unusablePasswordHash();
  let user;
  try {
    user = await db.transaction(async (transaction) => {
      const created = await User.create({
        fullName, email, phone, password: passwordHash, role: 'driver', createdBy: actorId
      }, { transaction });
      await db.query('INSERT INTO vehicles (user_id, plate, vehicle_type) VALUES (:userId, :plate, :vehicleType)', {
        replacements: { userId: created.id, plate, vehicleType }, transaction
      });
      return created;
    });
  } catch (err) {
    if (err.name === 'SequelizeUniqueConstraintError') {
      const isPlate = JSON.stringify(err.fields || {}).includes('plate') || String(err.message).includes('plate');
      throw new StaffRegistrationError(isPlate ? STAFF_MESSAGES.duplicatePlate : STAFF_MESSAGES.duplicateEmail, 409);
    }
    throw err;
  }

  // Enlace para que el usuario cree su contraseña; al usarlo la cuenta queda verificada
  const rawToken = crypto.randomBytes(32).toString('hex');
  await UserToken.create({
    userId: user.id,
    type: 'password_reset',
    channel,
    tokenHash: hashToken(rawToken),
    expiresAt: new Date(Date.now() + SETUP_LINK_TTL_MS)
  });
  const appUrl = process.env.APP_URL || 'http://localhost:3000';
  const link = `${appUrl}/reset-password?token=${rawToken}`;

  let delivery;
  try {
    if (channel === 'email') {
      await sendMail({
        to: email,
        subject: 'Your Tech Parking account is ready',
        html: `
          <div style="font-family: Arial, sans-serif; padding: 20px; background-color: #f4f4f4;">
            <div style="max-width: 500px; margin: 0 auto; background: white; padding: 30px; border-radius: 8px;">
              <h2 style="color: #2565AE;">Welcome to Tech Parking</h2>
              <p>Hi ${fullName.replace(/[<>&"]/g, '')}, our staff created your account at the parking lot.</p>
              <p>Create your password to activate it:</p>
              <p style="text-align: center; margin: 30px 0;">
                <a href="${link}" style="background-color: #2565AE; color: white; padding: 12px 24px; text-decoration: none; border-radius: 5px; font-weight: bold; display: inline-block;">Create my password</a>
              </p>
              <p>This link works for 48 hours and can be used only once.</p>
            </div>
          </div>`,
        text: `Our staff created your Tech Parking account. Create your password (valid 48 h): ${link}`
      });
      delivery = { channel, destination: maskEmail(email), simulated: false, demoLink: null };
    } else {
      const result = await sendTextMessage({
        channel,
        to: phone,
        body: `Tech Parking: your account is ready. Create your password here (valid 48 h): ${link}`
      });
      delivery = {
        channel,
        destination: maskPhone(phone),
        simulated: result.simulated,
        demoLink: result.simulated && canShowDemoSecrets() ? link : null
      };
    }
  } catch (err) {
    console.error(`Staff registration delivery error (${channel}):`, err.message);
    delivery = { channel, destination: null, failed: true };
  }

  return { userId: user.id, delivery, channelLabel: CHANNEL_LABELS[channel] };
}

// --- Usuario temporal ------------------------------------------------------------------------
// Si la placa ya fue de un temporal se reutiliza esa cuenta; si es de un usuario registrado, no.
export async function registerTemporary(data, actorId) {
  const { plate, vehicleType, phone, zone, rateType, quantity, notify } = data;

  const owner = await findVehicleOwner(plate);
  if (owner && owner.account_type !== 'temporary') {
    throw new StaffRegistrationError(STAFF_MESSAGES.plateOfRegistered, 409);
  }

  let userId = owner ? owner.user_id : null;
  const reused = Boolean(userId);
  const now = new Date();

  if (reused) {
    await db.query(
      `UPDATE users SET phone = :phone, status = 'active', expires_at = :expiresAt WHERE id = :id`,
      { replacements: { phone, expiresAt: temporaryExpiry(now), id: userId } }
    );
    await db.query('UPDATE vehicles SET vehicle_type = :vehicleType WHERE id = :id', {
      replacements: { vehicleType, id: owner.vehicle_id }
    });
  } else {
    const passwordHash = await unusablePasswordHash();
    userId = await db.transaction(async (transaction) => {
      const created = await User.create({
        fullName: `Temporary · ${plate}`,
        email: null,
        phone,
        password: passwordHash,
        role: 'driver',
        accountType: 'temporary',
        expiresAt: temporaryExpiry(now),
        createdBy: actorId
      }, { transaction });
      await db.query('INSERT INTO vehicles (user_id, plate, vehicle_type) VALUES (:userId, :plate, :vehicleType)', {
        replacements: { userId: created.id, plate, vehicleType }, transaction
      });
      return created.id;
    });
  }

  // Opcional: iniciar el parqueo de una vez (pago en el sitio, registrado como pago simulado)
  let parking = null;
  if (zone) {
    try {
      parking = await recordParkingPayment(userId, { plate, zone, rateType, quantity, vehicleType });
    } catch (err) {
      if (err instanceof PaymentError) {
        throw new StaffRegistrationError(`The temporary user was saved, but the parking could not start: ${err.message}`, err.status || 409);
      }
      throw err;
    }
    // La cuenta temporal vence cuando termina el parqueo
    await db.query('UPDATE users SET expires_at = :expiresAt WHERE id = :id', {
      replacements: { expiresAt: temporaryExpiry(now, parking.endTime), id: userId }
    });
  }

  // Recibo por SMS o WhatsApp (o simulado si no hay Twilio)
  let receipt = null;
  if (parking && notify !== 'none') {
    const end = new Date(parking.endTime).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    try {
      const result = await sendTextMessage({
        channel: notify,
        to: phone,
        body: `Tech Parking: ${plate} parked in space ${parking.spaceId} until ${end}. Paid ${formatCOP(parking.amount)}. Receipt ${parking.receiptNumber}.`
      });
      receipt = { channel: notify, destination: maskPhone(phone), simulated: result.simulated };
    } catch (err) {
      console.error('Temporary receipt delivery error:', err.message);
      receipt = { channel: notify, failed: true };
    }
  }

  return {
    userId,
    reused,
    plate,
    parking: parking && {
      receiptNumber: parking.receiptNumber,
      spaceId: parking.spaceId,
      amountText: formatCOP(parking.amount),
      endTime: parking.endTime
    },
    receipt
  };
}

// Para el formulario: si la placa ya fue de un temporal, se sugiere su celular
export async function findTemporaryByPlate(plate) {
  const owner = await findVehicleOwner(plate);
  if (!owner) return { status: 'new' };
  if (owner.account_type !== 'temporary') return { status: 'registered' };
  return { status: 'temporary', phone: owner.phone || '' };
}

// Tarea en segundo plano (src/index.js): los temporales vencidos quedan inactivos
export async function expireTemporaryUsers() {
  await db.query(
    `UPDATE users u SET u.status = 'suspended'
      WHERE u.account_type = 'temporary' AND u.status = 'active' AND u.expires_at IS NOT NULL AND u.expires_at < NOW()
        AND NOT EXISTS (SELECT 1 FROM parking_sessions s
                         WHERE s.user_id = u.id AND s.status = 'active' AND s.payment_status = 'paid' AND s.end_time > NOW())`
  );
}
