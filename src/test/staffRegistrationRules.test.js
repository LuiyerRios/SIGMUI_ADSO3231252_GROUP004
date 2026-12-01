import { validateStaffAccount, validateTemporaryUser, temporaryExpiry } from '../utils/staffRegistrationRules.js';
import { buildPublicLots, PARKING_LOTS } from '../utils/parkingLots.js';

describe('HU-020 · Registro presencial (cuenta normal)', () => {
  const valid = { fullName: 'Ana Gómez', email: ' Ana@Mail.COM ', phone: '300 123 4567', vehicleType: 'Car', plate: 'abc-123', channel: 'whatsapp' };

  test('normalizes email (lowercase), phone and plate', () => {
    expect(validateStaffAccount(valid).value).toEqual({
      fullName: 'Ana Gómez', email: 'ana@mail.com', phone: '+573001234567', vehicleType: 'Car', plate: 'ABC123', channel: 'whatsapp'
    });
  });

  test('rejects missing or invalid data', () => {
    expect(validateStaffAccount({ ...valid, email: 'nope' }).error).toMatch(/email/);
    expect(validateStaffAccount({ ...valid, plate: '12ABC' }).error).toMatch(/plate/i);
    expect(validateStaffAccount({ ...valid, phone: '' }).error).toMatch(/SMS or WhatsApp/);
    expect(validateStaffAccount({ ...valid, phone: '', channel: 'email' }).value.phone).toBeNull();
  });
});

describe('HU-020 · Usuario temporal (solo en el parqueadero)', () => {
  test('requires plate, type and mobile number', () => {
    expect(validateTemporaryUser({ plate: '', phone: '3001234567' }).error).toBe('The license plate is mandatory.');
    expect(validateTemporaryUser({ plate: 'ABC123', phone: '' }).error).toMatch(/mobile number/);
    expect(validateTemporaryUser({ plate: 'ABC12D', vehicleType: 'Car', phone: '3001234567' }).error).toMatch(/plate/i);
  });

  test('without zone it only creates the user; with zone it needs a valid time', () => {
    expect(validateTemporaryUser({ plate: 'ABC12D', vehicleType: 'Motorcycle', phone: '3001234567' }).value)
      .toMatchObject({ plate: 'ABC12D', zone: null, hours: null });
    expect(validateTemporaryUser({ plate: 'ABC123', phone: '3001234567', zone: 'A', hours: '5' }).error).toMatch(/how long/);
    expect(validateTemporaryUser({ plate: 'ABC123', phone: '3001234567', zone: 'A', hours: '24' }).value)
      .toMatchObject({ zone: 'A', rateType: 'day', quantity: 1 });
    expect(validateTemporaryUser({ plate: 'ABC123', phone: '3001234567', zone: 'A', hours: '2', notify: 'sms' }).value)
      .toMatchObject({ rateType: 'hour', quantity: 2, notify: 'sms' });
  });

  test('expires when the parking ends, or 24 hours after being created', () => {
    const now = new Date('2026-12-01T10:00:00Z');
    expect(temporaryExpiry(now).toISOString()).toBe('2026-12-02T10:00:00.000Z');
    expect(temporaryExpiry(now, '2026-12-01T12:00:00Z').toISOString()).toBe('2026-12-01T12:00:00.000Z');
  });
});

describe('HU-000 · Mapa público de parqueaderos ficticios', () => {
  test('joins each fictitious lot with the real availability and the rate of its vehicle class', () => {
    const zones = [
      { code: 'A', vehicleClass: 'general', classLabel: 'Cars & others', free: 10, total: 32, isOpen: true, scheduleText: '6:00 AM – 10:00 PM' },
      { code: 'B', vehicleClass: 'motorcycle', classLabel: 'Motorcycles only', free: 0, total: 32, isOpen: true, scheduleText: '' },
      { code: 'Z', vehicleClass: 'general', free: 1, total: 1, isOpen: true }
    ];
    const rates = { Car: { ratePerHour: 2400, ratePerDay: 24000 }, Motorcycle: { ratePerHour: 1200, ratePerDay: 12000 } };
    const lots = buildPublicLots(zones, rates);

    expect(lots).toHaveLength(2);
    expect(lots[0]).toMatchObject({ zone: 'A', name: PARKING_LOTS.A.name, city: 'Pereira', free: 10, ratePerHour: 2400 });
    expect(lots[1]).toMatchObject({ zone: 'B', free: 0, ratePerHour: 1200, ratePerDay: 12000 });
    expect(PARKING_LOTS.F.city).toBe('Dosquebradas');
  });
});
