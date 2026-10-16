import { connectToDatabase } from '../../lib/mongodb';
import { generateToken } from '../../lib/auth';
import * as OTPAuth from 'otpauth';

// Inlined for the same reason as in kyc.js and 2fa.js — no separate lib file to lose.
function verifyTotp(secretBase32, token, window = 1) {
  const totp = new OTPAuth.TOTP({
    issuer: 'Bitget FX Markets Admin', label: 'verify', algorithm: 'SHA1', digits: 6, period: 30,
    secret: OTPAuth.Secret.fromBase32(secretBase32),
  });
  const delta = totp.validate({ token: String(token).replace(/\s/g, ''), window });
  return delta !== null;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { pendingToken, code } = req.body;
  if (!pendingToken || !code) return res.status(400).json({ error: 'pendingToken and code required' });

  try {
    const { db } = await connectToDatabase();

    const pending = await db.collection('admin_2fa_pending').findOne({ pendingToken });
    if (!pending || pending.expiresAt < new Date()) {
      return res.status(401).json({ error: 'This login attempt expired. Please sign in again.' });
    }

    const twoFa = await db.collection('admin_2fa').findOne({ email: pending.email, enabled: true });
    if (!twoFa) return res.status(400).json({ error: '2FA is not enabled on this account.' });

    if (!verifyTotp(twoFa.secret, code)) {
      return res.status(401).json({ error: 'Invalid code. Check your authenticator app and try again.' });
    }

    // Single-use — burn the pending token immediately so it can't be replayed.
    await db.collection('admin_2fa_pending').deleteOne({ pendingToken });

    const token = generateToken();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    await db.collection('admin_sessions').insertOne({
      token, email: pending.email, createdAt: new Date(), expiresAt, ip: pending.ip,
    });
    await db.collection('admin_logs').insertOne({
      adminEmail: pending.email, action: 'admin_login_2fa', timestamp: new Date(), ip: pending.ip,
    }).catch(() => {});

    res.setHeader('Set-Cookie', `admin_session=${token}; Path=/; HttpOnly; SameSite=Strict; Secure; Max-Age=86400`);
    return res.status(200).json({ success: true, email: pending.email });

  } catch (e) {
    console.error('[2fa-verify]', e.message);
    return res.status(500).json({ error: 'Could not verify code right now. Please try again.' });
  }
}
