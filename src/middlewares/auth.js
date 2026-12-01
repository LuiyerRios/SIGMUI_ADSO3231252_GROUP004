import { HOME_BY_ROLE, can, normalizeRole } from '../utils/roles.js';

// Se re-exporta para no cambiar los imports que ya existían
export { HOME_BY_ROLE };

// Deja disponible el usuario en todas las vistas Pug como `currentUser`
// y la función `can(permiso)` para mostrar u ocultar opciones según el rol.
export function exposeUser(req, res, next) {
  const user = req.session?.user || null;
  // Migración 008: una sesión vieja con rol 'agent' se trata como 'employee'
  if (user && user.role === 'agent') user.role = normalizeRole(user.role);
  res.locals.currentUser = user;
  res.locals.can = (permission) => Boolean(user && can(user.role, permission));
  next();
}

function deny(req, res, status) {
  const isApi = req.originalUrl.startsWith('/api');
  if (status === 401) {
    return isApi
      ? res.status(401).json({ error: 'Your session has expired. Please log in again.' })
      : res.redirect('/login?expired=1');
  }
  return isApi
    ? res.status(403).json({ error: 'Unauthorized access.' })
    : res.status(403).render('errors/error', {
        title: 'Access denied',
        code: 403,
        message: 'You do not have permission to access this page.'
      });
}

// requireRole()                      -> cualquier usuario con sesión
// requireRole('admin')               -> solo administradores
// requireRole('supervisor','admin')  -> varios roles
export function requireRole(...roles) {
  return (req, res, next) => {
    const user = req.session?.user;
    if (!user) return deny(req, res, 401);
    if (roles.length > 0 && !roles.includes(normalizeRole(user.role))) return deny(req, res, 403);
    next();
  };
}

// requirePermission('users.edit') -> según la tabla de permisos de src/utils/roles.js
export function requirePermission(permission) {
  return (req, res, next) => {
    const user = req.session?.user;
    if (!user) return deny(req, res, 401);
    if (!can(user.role, permission)) return deny(req, res, 403);
    next();
  };
}
