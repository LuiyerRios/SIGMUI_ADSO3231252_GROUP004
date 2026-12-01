import {
  normalizePhone, maskPhone, maskEmail, validateChannelChoice, formatCode, isValidCodeFormat
} from '../utils/contactRules.js';

describe('Migración 008 · Verificación por correo, SMS o WhatsApp', () => {
  test('normalizes Colombian mobile numbers to +57', () => {
    expect(normalizePhone('300 123 4567')).toBe('+573001234567');
    expect(normalizePhone('573001234567')).toBe('+573001234567');
    expect(normalizePhone('+57 (300) 123-4567')).toBe('+573001234567');
    expect(normalizePhone('+1 555 123 4567')).toBe('+15551234567');
  });

  test('rejects invalid phone numbers (equivalence classes and limits)', () => {
    expect(normalizePhone('')).toBeNull();
    expect(normalizePhone('12345')).toBeNull();
    expect(normalizePhone('200 123 4567')).toBeNull();   // fijo / no empieza por 3
    expect(normalizePhone('300 123 456')).toBeNull();    // 9 dígitos
    expect(normalizePhone('300 123 45678')).toBeNull();  // 11 dígitos
  });

  test('masks the destination shown on screen', () => {
    expect(maskPhone('+573001234567')).toBe('••• ••• 4567');
    expect(maskEmail('laura@mail.com')).toBe('la•••@mail.com');
  });

  test('validates the chosen channel', () => {
    expect(validateChannelChoice({ channel: 'email', email: 'a@b.co' }).value).toEqual({ channel: 'email', phone: null });
    expect(validateChannelChoice({ channel: 'whatsapp', phone: '3001234567' }).value).toEqual({ channel: 'whatsapp', phone: '+573001234567' });
    expect(validateChannelChoice({ channel: 'sms', phone: 'abc' }).error).toMatch(/mobile number/);
    expect(validateChannelChoice({ channel: 'email' }).error).toMatch(/no email/);
    expect(validateChannelChoice({ channel: 'pigeon' }).error).toMatch(/choose/);
  });

  test('builds and checks 6-digit codes', () => {
    expect(formatCode(42)).toBe('000042');
    expect(formatCode(1234567)).toBe('234567');
    expect(isValidCodeFormat('012345')).toBe(true);
    expect(isValidCodeFormat('12345')).toBe(false);
    expect(isValidCodeFormat('12a456')).toBe(false);
  });
});
