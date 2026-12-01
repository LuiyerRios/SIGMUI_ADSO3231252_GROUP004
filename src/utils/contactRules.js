// Reglas puras de contacto (migración 008): canales de verificación, celulares de Colombia y códigos.
// Sin BD ni red, para probarlas con Jest.

export const CHANNELS = ['email', 'sms', 'whatsapp'];
export const CHANNEL_LABELS = { email: 'Email', sms: 'SMS', whatsapp: 'WhatsApp' };

// Celular a formato internacional E.164. Acepta "300 123 4567", "3001234567", "+57 300…" o "57300…".
// Devuelve null si no es un número válido.
export function normalizePhone(raw) {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  const hasPlus = text.startsWith('+');
  const digits = text.replace(/\D/g, '');
  if (hasPlus) return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  if (/^3\d{9}$/.test(digits)) return `+57${digits}`;        // celular colombiano de 10 dígitos
  if (/^573\d{9}$/.test(digits)) return `+${digits}`;        // con indicativo sin "+"
  return null;
}

// Para mostrar en pantalla sin revelar el dato completo
export function maskPhone(phone) {
  const digits = String(phone ?? '').replace(/\D/g, '');
  return digits.length >= 4 ? `••• ••• ${digits.slice(-4)}` : '•••';
}

export function maskEmail(email) {
  const [name = '', domain = ''] = String(email ?? '').split('@');
  if (!domain) return '•••';
  const visible = name.slice(0, Math.min(2, name.length));
  return `${visible}${'•'.repeat(Math.max(3, name.length - visible.length))}@${domain}`;
}

// Valida el canal elegido y el destino; devuelve { value: { channel, phone } } o { error }
export function validateChannelChoice({ channel, phone, email } = {}) {
  const chosen = String(channel ?? '').toLowerCase();
  if (!CHANNELS.includes(chosen)) return { error: 'Please choose how you want to verify your account.' };
  if (chosen === 'email') {
    if (!email) return { error: 'This account has no email. Choose SMS or WhatsApp.' };
    return { value: { channel: chosen, phone: null } };
  }
  const normalized = normalizePhone(phone);
  if (!normalized) return { error: 'Please enter a valid mobile number (for example 300 123 4567).' };
  return { value: { channel: chosen, phone: normalized } };
}

// Código de 6 dígitos (con ceros a la izquierda) a partir de un número aleatorio
export function formatCode(randomInt) {
  return String(Math.abs(Number(randomInt) || 0) % 1000000).padStart(6, '0');
}

export function isValidCodeFormat(code) {
  return /^\d{6}$/.test(String(code ?? '').trim());
}

export const MAX_CODE_ATTEMPTS = 5;
