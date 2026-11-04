import * as OTPAuth from 'otpauth';
import QRCode from 'qrcode';

export function generateSecret() {
  return new OTPAuth.Secret({ size: 20 }).base32;
}

function makeTotp(secretBase32, email) {
  return new OTPAuth.TOTP({
    issuer: 'Bitway FX Markets Admin',
    label: email,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(secretBase32),
  });
}

export async function getQrDataUrl(secretBase32, email) {
  const totp = makeTotp(secretBase32, email);
  return QRCode.toDataURL(totp.toString());
}

// window: how many 30s steps of clock drift to tolerate each direction (1 = ±30s)
export function verifyTotp(secretBase32, token, window = 1) {
  const totp = makeTotp(secretBase32, 'verify');
  const delta = totp.validate({ token: String(token).replace(/\s/g, ''), window });
  return delta !== null; // null = invalid, otherwise it's the matched step offset
}
