// Envío por SMS y WhatsApp con Twilio (migración 008).
// Si no hay credenciales de Twilio en el .env, funciona en MODO SIMULADO: el mensaje se escribe
// en la consola del servidor y la página muestra el enlace y el código (solo fuera de producción).
//
// Variables del .env (opcionales):
//   TWILIO_ACCOUNT_SID=ACxxxxxxxx
//   TWILIO_AUTH_TOKEN=xxxxxxxx
//   TWILIO_SMS_FROM=+15551234567          (número de Twilio para SMS)
//   TWILIO_WHATSAPP_FROM=+14155238886     (número del sandbox de WhatsApp de Twilio)
//   TWILIO_VERIFY_SERVICE_SID=VAxxxxxxxx  (Twilio Verify: códigos por SMS; funciona en cuentas trial)
//
// Cuentas trial de Twilio: solo envían a números verificados y NO permiten texto propio en SMS
// (error 572006). Por eso la verificación por SMS usa Twilio Verify, que manda su propio código.

const TWILIO_API = 'https://api.twilio.com/2010-04-01/Accounts';

function fromNumberFor(channel) {
  return channel === 'whatsapp' ? process.env.TWILIO_WHATSAPP_FROM : process.env.TWILIO_SMS_FROM;
}

export function isChannelConfigured(channel) {
  return Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && fromNumberFor(channel));
}

// El modo simulado solo muestra el enlace en pantalla fuera de producción
export function canShowDemoSecrets() {
  return process.env.NODE_ENV !== 'production';
}

/**
 * Envía un mensaje de texto por SMS o WhatsApp.
 * @returns {Promise<{ delivered: boolean, simulated: boolean }>}
 */
export async function sendTextMessage({ channel, to, body }) {
  if (!['sms', 'whatsapp'].includes(channel)) throw new Error(`Unsupported channel: ${channel}`);

  if (!isChannelConfigured(channel)) {
    console.log(`[messaging · SIMULATED ${channel.toUpperCase()}] to ${to}: ${body}`);
    return { delivered: false, simulated: true };
  }

  const sid = process.env.TWILIO_ACCOUNT_SID;
  const prefix = channel === 'whatsapp' ? 'whatsapp:' : '';
  const params = new URLSearchParams({
    From: `${prefix}${fromNumberFor(channel)}`,
    To: `${prefix}${to}`,
    Body: body
  });

  const response = await fetch(`${TWILIO_API}/${sid}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: params
  });

  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    const error = new Error(detail.message || `Twilio responded ${response.status}`);
    error.code = 'MESSAGE_FAILURE';
    throw error;
  }
  return { delivered: true, simulated: false };
}

// ---------------------------------------------------------------------------------------------
// Twilio Verify: Twilio genera y envía el código; aquí solo se pide el envío y se comprueba.
const VERIFY_API = 'https://verify.twilio.com/v2/Services';

export function isVerifyConfigured(channel = 'sms') {
  return channel === 'sms' && Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_VERIFY_SERVICE_SID);
}

async function verifyRequest(path, params) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const response = await fetch(`${VERIFY_API}/${process.env.TWILIO_VERIFY_SERVICE_SID}/${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: new URLSearchParams(params)
  });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, data };
}

// Pide a Twilio que envíe un código al celular
export async function startVerifyCode({ to, channel = 'sms' }) {
  const { ok, status, data } = await verifyRequest('Verifications', { To: to, Channel: channel });
  if (!ok) {
    const error = new Error(data.message || `Twilio Verify responded ${status}`);
    error.code = 'MESSAGE_FAILURE';
    throw error;
  }
  return { delivered: true, simulated: false };
}

// Comprueba el código que escribió el usuario: true si Twilio lo aprueba
export async function checkVerifyCode({ to, code }) {
  const { ok, status, data } = await verifyRequest('VerificationCheck', { To: to, Code: code });
  if (ok) return data.status === 'approved';
  if (status === 404) return false; // el código venció o ya se usó
  const error = new Error(data.message || `Twilio Verify responded ${status}`);
  error.code = 'MESSAGE_FAILURE';
  throw error;
}
