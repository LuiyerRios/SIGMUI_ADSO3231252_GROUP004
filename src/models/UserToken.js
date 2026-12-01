import { DataTypes } from 'sequelize';
import db from '../config/db.js';

const UserToken = db.define('UserToken', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  userId: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  type: {
    type: DataTypes.ENUM('password_reset', 'email_verification'),
    allowNull: false
  },
  // Migración 008: canal por el que se envió (correo, SMS o WhatsApp)
  channel: {
    type: DataTypes.ENUM('email', 'sms', 'whatsapp'),
    allowNull: true
  },
  tokenHash: {
    type: DataTypes.STRING(64),
    allowNull: false
  },
  // Código de 6 dígitos (hash) para verificar sin abrir el enlace, con límite de intentos
  codeHash: {
    type: DataTypes.STRING(64),
    allowNull: true
  },
  attempts: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0
  },
  expiresAt: {
    type: DataTypes.DATE,
    allowNull: false
  },
  usedAt: {
    type: DataTypes.DATE,
    allowNull: true
  }
}, {
  tableName: 'user_tokens',
  underscored: true,
  updatedAt: false
});

export default UserToken;