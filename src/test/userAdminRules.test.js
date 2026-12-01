import { validateUserUpdate, validateVehicleInput, checkAdminSafety, SENSITIVE_DATA_ERROR } from '../utils/userAdminRules.js';

describe('HU-016 Manage Users Rules Unit Tests', () => {
  const validUser = { name: 'Laura Gomez', email: 'Laura@Mail.com', phone: '+57 300 111 2233', role: 'Client', status: 'Active', password: '' };

  describe('validateUserUpdate (migración 008: el admin solo cambia datos básicos)', () => {
    const current = { email: 'laura@mail.com', identityDocument: '1088000111' };

    test('maps the UI role and status to the database values (Employee and Supervisor)', () => {
      // Arrange & Act
      const employee = validateUserUpdate({ ...validUser, role: 'Employee', status: 'Suspended' }, current);
      const supervisor = validateUserUpdate({ ...validUser, role: 'Supervisor' }, current);

      // Assert
      expect(employee.value).toEqual({ fullName: 'Laura Gomez', phone: '+57 300 111 2233', role: 'employee', status: 'suspended' });
      expect(supervisor.value.role).toBe('supervisor');
    });

    test('rejects invalid basic data with a clear message', () => {
      // Arrange & Act & Assert
      expect(validateUserUpdate({ ...validUser, name: 'Al' }, current).error).toMatch(/full name/);
      expect(validateUserUpdate({ ...validUser, phone: 'abc' }, current).error).toMatch(/phone/);
      expect(validateUserUpdate({ ...validUser, role: 'Traffic Agent' }, current).error).toMatch(/role/);
      expect(validateUserUpdate({ ...validUser, status: 'Deleted' }, current).error).toMatch(/status/);
    });

    test('the admin cannot change the password of another user', () => {
      // Arrange & Act
      const result = validateUserUpdate({ ...validUser, password: 'NewPass123' }, current);

      // Assert
      expect(result.error).toBe(SENSITIVE_DATA_ERROR);
    });

    test('the admin cannot change the email or the identity document (sensitive data)', () => {
      // Arrange & Act & Assert
      expect(validateUserUpdate({ ...validUser, email: 'other@mail.com' }, current).error).toBe(SENSITIVE_DATA_ERROR);
      expect(validateUserUpdate({ ...validUser, document: '999' }, current).error).toBe(SENSITIVE_DATA_ERROR);
      // El mismo correo (aunque cambie mayúsculas) no cuenta como cambio
      expect(validateUserUpdate({ ...validUser, email: 'LAURA@mail.com' }, current).value).toBeDefined();
    });
  });

  describe('validateVehicleInput', () => {
    test('normalizes the plate and joins make and model', () => {
      // Arrange & Act
      const result = validateVehicleInput({ plate: 'abc-123', type: 'Car', make: 'Toyota', model: 'Corolla', ownerId: '4' });

      // Assert
      expect(result.value).toMatchObject({ plate: 'ABC123', vehicleType: 'Car', brandModel: 'Toyota Corolla', ownerId: 4 });
    });

    test('rejects a bad plate, type or owner', () => {
      // Arrange & Act & Assert
      expect(validateVehicleInput({ plate: '123ABC', type: 'Car', ownerId: 1 }).error).toMatch(/plate/);
      expect(validateVehicleInput({ plate: 'ABC123', type: 'Boat', ownerId: 1 }).error).toMatch(/type/);
      expect(validateVehicleInput({ plate: 'ABC123', type: 'Car' }).error).toMatch(/owner/);
    });
  });

  describe('checkAdminSafety', () => {
    const admin = { id: 1, role: 'admin', status: 'active' };

    test('the signed-in admin cannot suspend, demote or delete themselves', () => {
      // Arrange & Act & Assert
      expect(checkAdminSafety({ actorId: 1, target: admin, next: { role: 'admin', status: 'suspended' }, activeAdmins: 2 })).toBe('You cannot change your own account.');
      expect(checkAdminSafety({ actorId: 1, target: admin, next: { role: 'driver', status: 'active' }, activeAdmins: 2 })).toBe('You cannot change your own account.');
      expect(checkAdminSafety({ actorId: 1, target: admin, activeAdmins: 2 })).toMatch(/own account/);
    });

    test('at least one active administrator must remain', () => {
      // Arrange
      const otherAdmin = { id: 2, role: 'admin', status: 'active' };

      // Act & Assert
      expect(checkAdminSafety({ actorId: 1, target: otherAdmin, next: { role: 'driver', status: 'active' }, activeAdmins: 1 })).toMatch(/active administrator/);
      expect(checkAdminSafety({ actorId: 1, target: otherAdmin, activeAdmins: 1 })).toMatch(/last active administrator/);
      expect(checkAdminSafety({ actorId: 1, target: otherAdmin, activeAdmins: 2 })).toBeNull();
    });

    test('changes to drivers and agents are allowed', () => {
      // Arrange & Act & Assert
      expect(checkAdminSafety({ actorId: 1, target: { id: 5, role: 'driver', status: 'active' }, next: { role: 'driver', status: 'suspended' }, activeAdmins: 1 })).toBeNull();
    });
  });
});
