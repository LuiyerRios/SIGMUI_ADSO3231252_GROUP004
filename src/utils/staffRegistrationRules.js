// HU-020 · Registro presencial por el personal (empleado, supervisor o admin). Reglas puras para Jest.
//  - Cuenta normal: nombre, correo (único), celular, vehículo y canal para el enlace de activación.
//  - Usuario temporal: SOLO en el parqueadero, para quien llega una vez y con afán:
//    placa, tipo de vehículo y celular; opcionalmente inicia el parqueo de una vez.
import { normalizePlate } from './paymentRules.js';
import { normalizeVehicleType, isValidPlateForType, plateErrorMessage } from './vehicleTypes.js';
import { normalizePhone, CHANNELS } from './contactRules.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const TEMPORARY_TTL_HOURS = 24;
export const STAFF_DURATIONS = [1, 2, 3, 4, 12, 24]; // 24 = 1 día

export const STAFF_MESSAGES = {
  duplicateEmail: 'This email is already linked to an account.',
  duplicatePlate: 'This license plate is already registered.',
  plateOfRegistered: 'This plate belongs to a registered user. They can park from their own account.',
  phone: 'Please enter a valid mobile number (for example 300 123 4567).'
};

export function validateStaffAccount(body = {}) {
  const fullName = String(body.fullName ?? '').trim();
  const email = String(body.email ?? '').trim().toLowerCase();
  const phone = normalizePhone(body.phone);
  const vehicleType = normalizeVehicleType(body.vehicleType) || 'Car';
  const plate = normalizePlate(body.plate);
  const channel = String(body.channel ?? 'email').toLowerCase();

  if (fullName.length < 3 || fullName.length > 100) return { error: 'The full name must be between 3 and 100 characters.' };
  if (!EMAIL_REGEX.test(email) || email.length > 255) return { error: 'Please enter a valid email address.' };
  if (String(body.phone ?? '').trim() && !phone) return { error: STAFF_MESSAGES.phone };
  if (!isValidPlateForType(plate, vehicleType)) return { error: plateErrorMessage(vehicleType) };
  if (!CHANNELS.includes(channel)) return { error: 'Please choose how the user receives the activation link.' };
  if (channel !== 'email' && !phone) return { error: 'Enter the mobile number to send the link by SMS or WhatsApp.' };
  return { value: { fullName, email, phone, vehicleType, plate, channel } };
}

export function validateTemporaryUser(body = {}) {
  const vehicleType = normalizeVehicleType(body.vehicleType) || 'Car';
  const plate = normalizePlate(body.plate);
  const phone = normalizePhone(body.phone);
  const zone = String(body.zone ?? '').trim().toUpperCase();
  const hours = Number.parseInt(body.hours, 10);
  const notify = String(body.notify ?? 'none').toLowerCase();

  if (!plate) return { error: 'The license plate is mandatory.' };
  if (!isValidPlateForType(plate, vehicleType)) return { error: plateErrorMessage(vehicleType) };
  if (!phone) return { error: STAFF_MESSAGES.phone };
  if (zone && !/^[A-F]$/.test(zone)) return { error: 'Please select a valid zone.' };
  if (zone && !STAFF_DURATIONS.includes(hours)) return { error: 'Please choose how long the vehicle will stay.' };
  if (!['none', 'sms', 'whatsapp'].includes(notify)) return { error: 'Please choose how to send the receipt.' };
  return {
    value: {
      plate,
      vehicleType,
      phone,
      zone: zone || null,
      rateType: hours === 24 ? 'day' : 'hour',
      quantity: hours === 24 ? 1 : hours,
      hours: zone ? hours : null,
      notify
    }
  };
}

// Hasta cuándo sirve la cuenta temporal: al terminar su parqueo o 24 h después de crearla
export function temporaryExpiry(now = new Date(), parkingEnd = null) {
  return parkingEnd ? new Date(parkingEnd) : new Date(now.getTime() + TEMPORARY_TTL_HOURS * 60 * 60 * 1000);
}
