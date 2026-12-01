import { can, isStaff, normalizeRole, canChangeStatusOf, HOME_BY_ROLE, PERMISSIONS } from '../utils/roles.js';

describe('Migración 008 · Roles y permisos', () => {
  test('the old agent role is treated as employee', () => {
    expect(normalizeRole('agent')).toBe('employee');
    expect(can('agent', 'plates.verify')).toBe(true);
  });

  test('employee verifies plates, issues fines and registers users, but cannot manage', () => {
    expect(can('employee', 'plates.verify')).toBe(true);
    expect(can('employee', 'fines.issue')).toBe(true);
    expect(can('employee', 'users.register')).toBe(true);
    expect(can('employee', 'dashboard.view')).toBe(false);
    expect(can('employee', 'users.view')).toBe(false);
  });

  test('supervisor has part of the admin permissions', () => {
    ['dashboard.view', 'payments.view', 'parking.view', 'parking.status', 'users.view', 'users.status', 'help.reply', 'users.register']
      .forEach((perm) => expect(can('supervisor', perm)).toBe(true));
    ['users.edit', 'users.delete', 'zones.rates', 'parking.configure']
      .forEach((perm) => expect(can('supervisor', perm)).toBe(false));
  });

  test('admin (super admin) has every management permission', () => {
    Object.keys(PERMISSIONS)
      .filter((perm) => !['plates.verify', 'fines.issue'].includes(perm))
      .forEach((perm) => expect(can('admin', perm)).toBe(true));
  });

  test('drivers have no staff permissions and unknown permissions are denied', () => {
    expect(isStaff('driver')).toBe(false);
    expect(can('driver', 'users.register')).toBe(false);
    expect(can('admin', 'does.not.exist')).toBe(false);
  });

  test('supervisor can only activate or suspend drivers and employees', () => {
    expect(canChangeStatusOf('supervisor', 'driver')).toBe(true);
    expect(canChangeStatusOf('supervisor', 'employee')).toBe(true);
    expect(canChangeStatusOf('supervisor', 'supervisor')).toBe(false);
    expect(canChangeStatusOf('supervisor', 'admin')).toBe(false);
    expect(canChangeStatusOf('admin', 'supervisor')).toBe(true);
    expect(canChangeStatusOf('employee', 'driver')).toBe(false);
  });

  test('HU-023: employee, supervisor and admin can release spaces (only after the paid time ends)', () => {
    expect(can('employee', 'spaces.release')).toBe(true);
    expect(can('supervisor', 'spaces.release')).toBe(true);
    expect(can('admin', 'spaces.release')).toBe(true);
    expect(can('driver', 'spaces.release')).toBe(false);
  });

  test('each role has a home page', () => {
    expect(HOME_BY_ROLE).toEqual({ driver: '/zones', employee: '/employee/verify', supervisor: '/admin', admin: '/admin' });
  });
});
