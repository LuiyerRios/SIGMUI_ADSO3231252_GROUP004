import { classifySession, isAutoFineDue, formatOverdue, AUTO_FINE_AFTER_MINUTES } from '../utils/overdueRules.js';
import { calculateAmount } from '../utils/paymentRules.js';

const now = new Date('2026-12-02T12:00:00Z');
const minutesAgo = (m) => new Date(now.getTime() - m * 60 * 1000);

describe('HU-023 · Vehículos con el tiempo vencido', () => {
  test('within the paid time the space is active, even for a 1-day booking', () => {
    expect(classifySession({ endTime: minutesAgo(-1) }, now)).toBe('active');
    expect(classifySession({ endTime: minutesAgo(-24 * 60) }, now)).toBe('active');
  });

  test('after the paid time the space stays occupied until an employee releases it', () => {
    expect(classifySession({ endTime: minutesAgo(1) }, now)).toBe('overdue');
    expect(classifySession({ endTime: minutesAgo(1), releasedAt: now }, now)).toBe('released');
  });

  test('automatic fine and removal at 24 h 15 min (limit values)', () => {
    expect(AUTO_FINE_AFTER_MINUTES).toBe(1455);
    expect(isAutoFineDue({ endTime: minutesAgo(1454) }, now)).toBe(false);
    expect(isAutoFineDue({ endTime: minutesAgo(1455) }, now)).toBe(true);
    expect(classifySession({ endTime: minutesAgo(1455) }, now)).toBe('removal');
  });

  test('no second automatic fine: released or already flagged sessions are skipped', () => {
    expect(isAutoFineDue({ endTime: minutesAgo(2000), releasedAt: now }, now)).toBe(false);
    expect(isAutoFineDue({ endTime: minutesAgo(2000), removalRequiredAt: now }, now)).toBe(false);
  });

  test('formats the expired time', () => {
    expect(formatOverdue(65 * 60 * 1000)).toBe('1 h 05 min');
    expect(formatOverdue(9 * 60 * 1000)).toBe('9 min');
  });
});

describe('12-hour booking price', () => {
  test('12 hours cost 75 % of 24 hours, for every vehicle type', () => {
    expect(calculateAmount('hour', 12, { ratePerHour: 2400, ratePerDay: 24000 })).toBe(18000); // carro
    expect(calculateAmount('hour', 12, { ratePerHour: 1200, ratePerDay: 12000 })).toBe(9000);  // moto
    expect(calculateAmount('hour', 12, { ratePerHour: 500, ratePerDay: 5000 })).toBe(3800);    // bici (3.750 → 3.800)
    expect(calculateAmount('hour', 12, { ratePerHour: 8000, ratePerDay: 80000 })).toBe(60000); // camión
  });

  test('prices grow with the time: 4 h < 12 h < 24 h', () => {
    const car = { ratePerHour: 2400, ratePerDay: 24000 };
    const [h4, h12, h24] = [calculateAmount('hour', 4, car), calculateAmount('hour', 12, car), calculateAmount('day', 1, car)];
    expect(h4).toBe(9600);
    expect(h4 < h12 && h12 < h24).toBe(true);
  });
});
