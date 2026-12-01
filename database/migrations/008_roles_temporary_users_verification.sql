-- =====================================================================
-- SIGMUI - Migración 008: roles nuevos, usuarios temporales y verificación
-- por correo, SMS o WhatsApp
--  1. Roles: el agente de tránsito pasa a "employee" (empleado) y se crea
--     "supervisor" (parte de los permisos del admin). El admin es el super admin.
--  2. Usuarios temporales: llegan una sola vez; el personal los registra con
--     placa, tipo de vehículo y celular (sin correo ni contraseña).
--     Se desactivan solos al terminar su parqueo o a las 24 h (expires_at).
--  3. El correo sigue siendo ÚNICO (no se repite entre usuarios); ahora puede ser
--     NULL solo para usuarios temporales. Se guarda siempre en minúsculas.
--  4. Verificación por canal: el usuario elige correo, SMS o WhatsApp y recibe
--     un enlace y un código de 6 dígitos (user_tokens.channel / code_hash / attempts).
-- Se ejecuta una sola vez sobre una base que ya tenga las migraciones 001 a 007.
-- =====================================================================

USE sigmui_db;

-- 1. Roles: primero se amplía el ENUM, luego se pasan los agentes a empleados y se quita 'agent'
ALTER TABLE users
  MODIFY role ENUM('driver', 'agent', 'employee', 'supervisor', 'admin') NOT NULL DEFAULT 'driver';

SET SQL_SAFE_UPDATES = 0;
UPDATE users SET role = 'employee' WHERE role = 'agent';

ALTER TABLE users
  MODIFY role ENUM('driver', 'employee', 'supervisor', 'admin') NOT NULL DEFAULT 'driver';

-- 2 y 3. Usuarios temporales y correo opcional (sigue siendo UNIQUE)
ALTER TABLE users
  MODIFY email VARCHAR(255) NULL,
  ADD COLUMN account_type ENUM('regular', 'temporary') NOT NULL DEFAULT 'regular' AFTER role,
  ADD COLUMN expires_at DATETIME NULL AFTER account_type,
  ADD COLUMN verification_channel ENUM('email', 'sms', 'whatsapp') NULL AFTER email_verified_at,
  ADD COLUMN created_by INT NULL AFTER verification_channel,
  ADD CONSTRAINT fk_users_created_by FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL;

-- Correos en minúsculas y sin espacios (la comparación ya ignora mayúsculas por la collation)
UPDATE users SET email = LOWER(TRIM(email)) WHERE email IS NOT NULL;
SET SQL_SAFE_UPDATES = 1;

-- 4. Verificación por correo, SMS o WhatsApp
ALTER TABLE user_tokens
  ADD COLUMN channel ENUM('email', 'sms', 'whatsapp') NULL AFTER type,
  ADD COLUMN code_hash CHAR(64) NULL AFTER token_hash,
  ADD COLUMN attempts INT NOT NULL DEFAULT 0 AFTER code_hash;

-- Comprobación
SELECT role, account_type, COUNT(*) AS users FROM users GROUP BY role, account_type;
