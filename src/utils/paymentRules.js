import crypto from 'crypto';
import { normalizeVehicleType, isValidPlateForType, plateErrorMessage } from './vehicleTypes.js';

export function normalizePlate(plate) {
  const str = String(plate ?? '');
  return str.toUpperCase().replace(/[\s-]/g, '');
}

export function isValidPlate(plate) {
  const normalized = normalizePlate(plate);
  // Formato colombia: AAA123 (carro) o AAA12A (moto)
  const plateRegex = /^[A-Z]{3}\d{2}[A-Z0-9]$/;
  return plateRegex.test(normalized);
}

export function validateParkingPayment(body = {}) {
  const plate = normalizePlate(body.plate);
  // HU-004 (#38): placa vacía
  if (!plate) {
    return { error: { message: 'The license plate is mandatory.', status: 400 } };
  }
  // Tipo de vehículo (opcional): las bicicletas usan número de serie en vez de placa
  const vehicleType = normalizeVehicleType(body.vehicleType);
  if (!isValidPlateForType(plate, vehicleType)) {
    // Sin tipo se conserva el mensaje original de HU-004
    return { error: { message: vehicleType ? plateErrorMessage(vehicleType) : 'Please enter a valid plate.', status: 400 } };
  }

  const zone = String(body.zone ?? '').trim().toUpperCase();
  if (!zone) {
    return { error: { message: 'You must select a parking zone', status: 400 } };
  }
  if (!/^[A-F]$/.test(zone)) {
    return { error: { message: 'Please select a valid zone.', status: 400 } };
  }

  const rawSpaceId = String(body.spaceId ?? '').trim().toUpperCase();
  const spaceId = rawSpaceId.length > 0 ? rawSpaceId : null;

  if (spaceId) {
    if (!/^[A-F]\d{1,2}$/.test(spaceId) || !spaceId.startsWith(zone)) {
      return { error: { message: 'Please select a valid zone.', status: 400 } };
    }
  }

  const rateType = String(body.rateType ?? '').trim();
  if (!['hour', 'day'].includes(rateType)) {
    return { error: { message: 'Please enter a valid quantity.', status: 400 } };
  }

  const quantity = Number(body.quantity);
  if (!Number.isInteger(quantity) || quantity <= 0) {
    return { error: { message: 'Please enter a valid quantity.', status: 400 } };
  }

  if (rateType === 'hour' && (quantity < 1 || quantity > 12)) {
    return { error: { message: 'Please enter a valid quantity.', status: 400 } };
  }

  if (rateType === 'day' && (quantity < 1 || quantity > 7)) {
    return { error: { message: 'Please enter a valid quantity.', status: 400 } };
  }

  return {
    data: {
      plate,
      zone,
      spaceId,
      rateType,
      quantity,
      vehicleType,
      // Guardar la placa en "Mis vehículos" al pagar (checkbox de HU-004)
      saveVehicle: body.saveVehicle === true || ['true', '1', 'on'].includes(String(body.saveVehicle).toLowerCase()),
      // Confirmación para usar un espacio preferencial (discapacidad, embarazo o trato especial)
      preferentialConfirmed: body.preferentialConfirmed === true || ['true', '1', 'on'].includes(String(body.preferentialConfirmed).toLowerCase())
    },
    error: null
  };
}

export function validateExtensionPayment(body = {}) {
  const sessionId = Number(body.sessionId);
  if (!Number.isInteger(sessionId) || sessionId <= 0) {
    return { error: { message: 'Parking session not found.', status: 404 } };
  }

  const hours = Number(body.hours);
  if (!Number.isInteger(hours) || hours < 1 || hours > 12) {
    return { error: { message: 'Please enter a valid quantity.', status: 400 } };
  }

  return {
    data: { sessionId, hours },
    error: null
  };
}

// 12 horas cuestan el 75 % de las 24 horas, para todos los tipos de vehículo
// (por horas daría más que el día: carro 12 × 2.400 = 28.800 > 24.000)
export const TWELVE_HOURS_FACTOR = 0.75;

export function calculateAmount(rateType, quantity, { ratePerHour, ratePerDay }) {
  if (rateType === 'hour') {
    if (quantity === 12 && ratePerDay > 0) return Math.round((ratePerDay * TWELVE_HOURS_FACTOR) / 100) * 100;
    // Por horas nunca se cobra más que un día completo
    const byHours = quantity * ratePerHour;
    return ratePerDay > 0 ? Math.min(byHours, ratePerDay) : byHours;
  }
  if (rateType === 'day') {
    return quantity * ratePerDay;
  }
  return 0;
}

export function calculateEndTime(start, rateType, quantity) {
  const startTime = new Date(start);
  const endTime = new Date(startTime);

  if (rateType === 'hour') {
    endTime.setHours(endTime.getHours() + quantity);
  } else if (rateType === 'day') {
    endTime.setDate(endTime.getDate() + quantity);
  }

  return endTime;
}

export function buildReceiptNumber(date = new Date(), randomFn) {
  const year = String(date.getFullYear()).slice(-2);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  let randomChars = '';
  const charset = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

  for (let i = 0; i < 6; i++) {
    const randomIndex = randomFn ? randomFn() % charset.length : crypto.randomInt(0, charset.length);
    randomChars += charset[randomIndex];
  }

  return `TP-${year}${month}${day}-${randomChars}`;
}