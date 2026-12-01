-- =====================================================================
-- SIGMUI - Migración 009: liberar espacios solo con el empleado y vehículos vencidos
--  1. Cuando se acaba el tiempo pagado, el espacio NO se libera solo: queda ocupado
--     ("tiempo vencido") hasta que un empleado confirma que el vehículo salió (released_at).
--  2. Si pasan 24 h y 15 min desde el vencimiento sin liberarlo, el sistema pone la multa
--     y marca el vehículo para retirarlo del parqueadero (removal_required_at).
-- Se ejecuta una sola vez sobre una base que ya tenga las migraciones 001 a 008.
-- =====================================================================

USE sigmui_db;

ALTER TABLE parking_sessions
  ADD COLUMN released_at DATETIME NULL AFTER end_time,
  ADD COLUMN released_by INT NULL AFTER released_at,
  ADD COLUMN removal_required_at DATETIME NULL AFTER released_by,
  ADD KEY idx_sessions_unreleased (released_at, end_time),
  ADD CONSTRAINT fk_sessions_released_by FOREIGN KEY (released_by) REFERENCES users (id) ON DELETE SET NULL;

-- Las sesiones que ya terminaron antes de esta migración se dan por liberadas
-- (si no, todos los espacios con historial aparecerían ocupados)
SET SQL_SAFE_UPDATES = 0;
UPDATE parking_sessions SET released_at = end_time WHERE end_time <= NOW() OR status <> 'active';
SET SQL_SAFE_UPDATES = 1;

-- Comprobación: sesiones que todavía ocupan un espacio
SELECT COUNT(*) AS sessions_occupying_spaces FROM parking_sessions WHERE released_at IS NULL;
