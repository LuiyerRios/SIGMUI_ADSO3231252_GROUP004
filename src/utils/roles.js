// Roles y permisos del sistema (migración 008). Módulo puro: se prueba con Jest.
//  - driver:     conductor (usuario final)
//  - employee:   empleado en calle (antes "agente de tránsito"): verifica placas, multa y registra usuarios
//  - supervisor: parte de los permisos del admin (reportes, zonas, usuarios en modo básico, ayuda)
//  - admin:      super admin; puede casi todo, pero NO cambia contraseñas ni datos sensibles de otros usuarios

export const ROLES = ['driver', 'employee', 'supervisor', 'admin'];
export const STAFF_ROLES = ['employee', 'supervisor', 'admin'];

export const ROLE_LABELS = {
  driver: 'Driver',
  employee: 'Employee',
  supervisor: 'Supervisor',
  admin: 'Administrator'
};

export const HOME_BY_ROLE = {
  driver: '/zones',
  employee: '/employee/verify',
  supervisor: '/admin',
  admin: '/admin'
};

// Qué rol puede hacer qué cosa
export const PERMISSIONS = {
  'plates.verify': ['employee'],                       // HU-006
  'fines.issue': ['employee'],                         // HU-007
  'spaces.release': ['employee', 'supervisor', 'admin'], // HU-023: solo cuando el tiempo pagado ya pasó
  'users.register': ['employee', 'supervisor', 'admin'], // HU-020: registro presencial y temporales
  'parking.view': ['supervisor', 'admin'],             // HU-010: ver ocupación
  'parking.status': ['supervisor', 'admin'],           // HU-010: cambiar el estado de un espacio
  'parking.configure': ['admin'],                      // HU-010: redimensionar el mapa
  'zones.rates': ['admin'],                            // HU-019: tarifas, horario y reglas
  'dashboard.view': ['supervisor', 'admin'],           // HU-008
  'payments.view': ['supervisor', 'admin'],            // HU-017
  'users.view': ['supervisor', 'admin'],               // HU-016: lista
  'users.status': ['supervisor', 'admin'],             // HU-016: activar / suspender
  'users.edit': ['admin'],                             // HU-016: nombre, teléfono, rol, vehículos
  'users.delete': ['admin'],                           // HU-016
  'help.reply': ['supervisor', 'admin'],               // HU-015: responder reportes de ayuda
  'account.settings': ['supervisor', 'admin']          // HU-018: su propia cuenta
};

// Sesiones creadas antes de la migración 008 todavía pueden traer 'agent'
export function normalizeRole(role) {
  return role === 'agent' ? 'employee' : role;
}

export function can(role, permission) {
  const allowed = PERMISSIONS[permission];
  return Boolean(allowed && allowed.includes(normalizeRole(role)));
}

export function isStaff(role) {
  return STAFF_ROLES.includes(normalizeRole(role));
}

// HU-016: a quién le puede cambiar el estado cada rol.
// El supervisor solo activa o suspende conductores y empleados (nunca a otro supervisor ni al admin).
export function canChangeStatusOf(actorRole, targetRole) {
  const actor = normalizeRole(actorRole);
  if (actor === 'admin') return true;
  if (actor === 'supervisor') return ['driver', 'employee'].includes(normalizeRole(targetRole));
  return false;
}
