import { isUnverifiedExpired, isTokenDisposable } from '../utils/accountCleanupRules.js';

const now = new Date('2026-12-02T12:00:00Z');
const hoursAgo = (h) => new Date(now.getTime() - h * 60 * 60 * 1000);

describe('Limpieza automática · cuentas sin verificar', () => {
  test('a self sign-up is deleted after 24 hours without verifying (limit values)', () => {
    expect(isUnverifiedExpired({ createdAt: hoursAgo(23.9) }, now)).toBe(false);
    expect(isUnverifiedExpired({ createdAt: hoursAgo(24) }, now)).toBe(true);
    expect(isUnverifiedExpired({ createdAt: hoursAgo(30) }, now)).toBe(true);
  });

  test('an account created by staff gets 48 hours to create its password', () => {
    expect(isUnverifiedExpired({ createdBy: 9, createdAt: hoursAgo(30) }, now)).toBe(false);
    expect(isUnverifiedExpired({ createdBy: 9, createdAt: hoursAgo(48) }, now)).toBe(true);
  });

  test('verified, temporary or accounts with parking history are never deleted', () => {
    expect(isUnverifiedExpired({ emailVerifiedAt: hoursAgo(1), createdAt: hoursAgo(100) }, now)).toBe(false);
    expect(isUnverifiedExpired({ accountType: 'temporary', createdAt: hoursAgo(100) }, now)).toBe(false);
    expect(isUnverifiedExpired({ hasHistory: true, createdAt: hoursAgo(100) }, now)).toBe(false);
  });
});

describe('Limpieza automática · enlaces y códigos', () => {
  test('used or expired links are deleted 24 hours after being created', () => {
    expect(isTokenDisposable({ usedAt: hoursAgo(1), expiresAt: hoursAgo(-10), createdAt: hoursAgo(25) }, now)).toBe(true);
    expect(isTokenDisposable({ usedAt: null, expiresAt: hoursAgo(1), createdAt: hoursAgo(25) }, now)).toBe(true);
    expect(isTokenDisposable({ usedAt: hoursAgo(1), expiresAt: hoursAgo(-10), createdAt: hoursAgo(2) }, now)).toBe(false);
  });

  test('a link that still works is kept', () => {
    expect(isTokenDisposable({ usedAt: null, expiresAt: hoursAgo(-1), createdAt: hoursAgo(47) }, now)).toBe(false);
  });
});
