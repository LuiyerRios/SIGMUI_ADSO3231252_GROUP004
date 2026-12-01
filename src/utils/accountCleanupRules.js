// Limpieza automática de datos que ya no sirven (reglas puras para Jest).
//  - Cuenta que se registró sola y no se verificó en 24 h (lo que dura su enlace): se borra.
//  - Cuenta creada por el personal en el parqueadero que no activó su contraseña en 48 h: se borra.
//  - Enlaces y códigos (user_tokens) usados o vencidos: se borran 24 h después de creados.
// Nunca se borra una cuenta con parqueos o pagos (el historial del admin se conserva),
// ni los usuarios temporales (quedan suspendidos con su historial).

export const UNVERIFIED_TTL_HOURS = 24;    // igual al enlace de verificación
export const STAFF_CREATED_TTL_HOURS = 48; // igual al enlace para crear la contraseña
export const TOKEN_RETENTION_HOURS = 24;
export const CLEANUP_EVERY_MINUTES = 10;

const HOUR = 60 * 60 * 1000;

// ¿Esta cuenta sin verificar ya cumplió su plazo? user: { emailVerifiedAt, accountType, createdBy, createdAt, hasHistory }
export function isUnverifiedExpired(user, now = new Date()) {
  if (!user || user.emailVerifiedAt) return false;
  if (user.accountType === 'temporary' || user.hasHistory) return false;
  const ttl = user.createdBy ? STAFF_CREATED_TTL_HOURS : UNVERIFIED_TTL_HOURS;
  return now.getTime() - new Date(user.createdAt).getTime() >= ttl * HOUR;
}

// ¿Este token ya se puede borrar?
export function isTokenDisposable(token, now = new Date()) {
  if (!token) return false;
  const finished = Boolean(token.usedAt) || new Date(token.expiresAt) < now;
  return finished && now.getTime() - new Date(token.createdAt).getTime() >= TOKEN_RETENTION_HOURS * HOUR;
}
