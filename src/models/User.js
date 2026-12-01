import { DataTypes } from 'sequelize';
import db from '../config/db.js';

const User = db.define('User', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  fullName: { type: DataTypes.STRING(100), allowNull: false },
  identityDocument: { type: DataTypes.STRING(20), allowNull: true, unique: true },
  // Correo único entre todas las cuentas; solo los usuarios temporales lo tienen en NULL (migración 008)
  email: {
    type: DataTypes.STRING(255),
    allowNull: true,
    unique: true,
    validate: { isEmail: true },
    set(value) { this.setDataValue('email', value ? String(value).trim().toLowerCase() : null); }
  },
  phone: { type: DataTypes.STRING(20), allowNull: true },
  primaryAddress: { type: DataTypes.STRING(255), allowNull: true },
  preferredLanguage: {
  type: DataTypes.STRING(10),
  allowNull: false,
  defaultValue: 'en'
},
preferredTheme: {
  type: DataTypes.STRING(10),
  allowNull: false,
  defaultValue: 'light'
},
notifyAccountActivity: {
  type: DataTypes.BOOLEAN,
  allowNull: false,
  defaultValue: true
},
notifySystemEvents: {
  type: DataTypes.BOOLEAN,
  allowNull: false,
  defaultValue: true
},
  password: { type: DataTypes.STRING(255), allowNull: false },
  // Migración 008: el agente pasó a empleado y se creó el supervisor; admin = super admin
  role: { type: DataTypes.ENUM('driver', 'employee', 'supervisor', 'admin'), allowNull: false, defaultValue: 'driver' },
  accountType: { type: DataTypes.ENUM('regular', 'temporary'), allowNull: false, defaultValue: 'regular' },
  expiresAt: { type: DataTypes.DATE, allowNull: true },
  status: { type: DataTypes.ENUM('active', 'suspended'), allowNull: false, defaultValue: 'active' }, // HU-016
  // Fecha en que la cuenta quedó verificada (por correo, SMS o WhatsApp)
  emailVerifiedAt: { type: DataTypes.DATE, allowNull: true },
  verificationChannel: { type: DataTypes.ENUM('email', 'sms', 'whatsapp'), allowNull: true },
  createdBy: { type: DataTypes.INTEGER, allowNull: true },
  failedAttempts: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  lockoutUntil: { type: DataTypes.DATE, allowNull: true }
}, { tableName: 'users', underscored: true });

export default User;
