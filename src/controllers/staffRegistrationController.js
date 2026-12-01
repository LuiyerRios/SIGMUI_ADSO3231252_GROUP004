// HU-020 · Registro presencial de usuarios (empleado, supervisor y admin)
// Vista: src/views/HU-020.pug · JS: public/js/HU-020.js
import { validateStaffAccount, validateTemporaryUser, STAFF_DURATIONS } from '../utils/staffRegistrationRules.js';
import { normalizePlate } from '../utils/paymentRules.js';
import { VEHICLE_TYPES } from '../utils/vehicleTypes.js';
import { getZonesOverview } from '../services/driverParkingService.js';
import {
  registerAccount, registerTemporary, findTemporaryByPlate, StaffRegistrationError
} from '../services/staffRegistrationService.js';

const SERVER_ERROR = 'We were unable to process the registration at this time. Please try again in a few minutes.';

// GET /staff/register
export async function renderStaffRegister(req, res) {
  let zones = [];
  try {
    zones = await getZonesOverview();
  } catch (err) {
    console.error('HU-020 zones:', err.message);
  }
  res.render('HU-020', {
    title: 'Register users | SIGMUI',
    activeMenu: 'register_users',
    pageTitle: 'Register users',
    pageSubtitle: 'Create accounts at the parking lot or register a temporary user',
    vehicleTypes: VEHICLE_TYPES,
    durations: STAFF_DURATIONS,
    zones,
    initialTab: req.query.tab === 'temporary' ? 'temporary' : 'account'
  });
}

function fail(res, err) {
  if (err instanceof StaffRegistrationError) return res.status(err.status).json({ error: err.message });
  console.error('HU-020 registration error:', err);
  return res.status(503).json({ error: SERVER_ERROR });
}

// POST /api/staff/users
export async function registerAccountByStaff(req, res) {
  const { value, error } = validateStaffAccount(req.body);
  if (error) return res.status(400).json({ error });
  try {
    const result = await registerAccount(value, req.session.user.id);
    const { delivery } = result;
    const message = delivery.failed
      ? 'The account was created, but the activation link could not be sent. The user can use "Forgot your password" to activate it.'
      : `Account created. We sent the activation link by ${result.channelLabel} to ${delivery.destination}.`;
    return res.status(201).json({ message, delivery });
  } catch (err) {
    return fail(res, err);
  }
}

// POST /api/staff/temporary
export async function registerTemporaryByStaff(req, res) {
  const { value, error } = validateTemporaryUser(req.body);
  if (error) return res.status(400).json({ error });
  try {
    const result = await registerTemporary(value, req.session.user.id);
    const parts = [result.reused
      ? `Temporary user ${result.plate} reactivated.`
      : `Temporary user ${result.plate} created.`];
    if (result.parking) {
      const end = new Date(result.parking.endTime).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
      parts.push(`Parked in ${result.parking.spaceId} until ${end} · ${result.parking.amountText}.`);
    } else {
      parts.push('The account expires in 24 hours.');
    }
    if (result.receipt && !result.receipt.failed) {
      parts.push(result.receipt.simulated
        ? `Receipt ${result.receipt.channel === 'sms' ? 'SMS' : 'WhatsApp'} simulated (Twilio not configured).`
        : `Receipt sent to ${result.receipt.destination}.`);
    }
    return res.status(201).json({ message: parts.join(' '), result });
  } catch (err) {
    return fail(res, err);
  }
}

// GET /api/staff/temporary/:plate
export async function lookupTemporaryPlate(req, res) {
  const plate = normalizePlate(req.params.plate);
  if (!plate) return res.status(400).json({ error: 'The license plate is mandatory.' });
  try {
    res.json(await findTemporaryByPlate(plate));
  } catch (err) {
    return fail(res, err);
  }
}
