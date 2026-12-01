// Limpieza automática (corre en segundo plano desde src/index.js cada 10 minutos).
// Las mismas reglas de src/utils/accountCleanupRules.js, escritas en SQL para borrar en lote.
// Los vehículos, tokens y notificaciones de una cuenta borrada se van en cascada (FK ON DELETE CASCADE).
import db from '../config/db.js';
import { UNVERIFIED_TTL_HOURS, STAFF_CREATED_TTL_HOURS, TOKEN_RETENTION_HOURS } from '../utils/accountCleanupRules.js';

export async function purgeUnverifiedAccounts() {
  const [, result] = await db.query(
    `DELETE u FROM users u
      WHERE u.email_verified_at IS NULL
        AND u.account_type = 'regular'
        AND u.role = 'driver'
        AND u.created_at < NOW() - INTERVAL IF(u.created_by IS NULL, :selfTtl, :staffTtl) HOUR
        AND NOT EXISTS (SELECT 1 FROM parking_sessions s WHERE s.user_id = u.id)`,
    { replacements: { selfTtl: UNVERIFIED_TTL_HOURS, staffTtl: STAFF_CREATED_TTL_HOURS } }
  );
  return Number(result?.affectedRows ?? result ?? 0) || 0;
}

export async function purgeOldTokens() {
  const [, result] = await db.query(
    `DELETE FROM user_tokens
      WHERE (used_at IS NOT NULL OR expires_at < NOW())
        AND created_at < NOW() - INTERVAL :hours HOUR`,
    { replacements: { hours: TOKEN_RETENTION_HOURS } }
  );
  return Number(result?.affectedRows ?? result ?? 0) || 0;
}

export async function runAccountCleanup() {
  const accounts = await purgeUnverifiedAccounts();
  const tokens = await purgeOldTokens();
  if (accounts || tokens) {
    console.log(`Cleanup: ${accounts} unverified account(s) and ${tokens} old link(s)/code(s) deleted.`);
  }
  return { accounts, tokens };
}
