import { connectToDatabase } from '../../lib/mongodb';
import { requireAdmin } from '../../lib/middleware';
import * as OTPAuth from 'otpauth';
import QRCode from 'qrcode';

// Inlined (not a separate lib file) — same reasoning as kyc.js: fewer local
// files means fewer things that can fail to make it into the repo.
function generateSecret() {
  return new OTPAuth.Secret({ size: 20 }).base32;
}
function makeTotp(secretBase32, email) {
  return new OTPAuth.TOTP({
    issuer: 'Bitway FX Markets Admin', label: email, algorithm: 'SHA1', digits: 6, period: 30,
    secret: OTPAuth.Secret.fromBase32(secretBase32),
  });
}
async function getQrDataUrl(secretBase32, email) {
  return QRCode.toDataURL(makeTotp(secretBase32, email).toString());
}
function verifyTotp(secretBase32, token, window = 1) {
  const delta = makeTotp(secretBase32, 'verify').validate({ token: String(token).replace(/\s/g, ''), window });
  return delta !== null;
}

export default async function handler(req, res) {
  const session = await requireAdmin(req, res);
  if (!session) return;

  const { db } = await connectToDatabase();

  if (req.method === 'GET') {
    // Status check — is 2FA already on for this admin?
    const existing = await db.collection('admin_2fa').findOne({ email: session.email });
    return res.status(200).json({ enabled: !!existing?.enabled });
  }

  if (req.method === 'POST') {
    const { action } = req.body;

    if (action === 'start_setup') {
      // Generate a new secret, store it as NOT YET enabled until confirmed with a real code.
      const secret = generateSecret();
      await db.collection('admin_2fa').updateOne(
        { email: session.email },
        { $set: { email: session.email, secret, enabled: false, createdAt: new Date() } },
        { upsert: true }
      );
      const qrDataUrl = await getQrDataUrl(secret, session.email);
      return res.status(200).json({ secret, qrDataUrl });
    }

    if (action === 'confirm_setup') {
      const { code } = req.body;
      const doc = await db.collection('admin_2fa').findOne({ email: session.email });
      if (!doc) return res.status(400).json({ error: 'No setup in progress. Start setup again.' });
      if (!verifyTotp(doc.secret, code))
        return res.status(401).json({ error: 'Invalid code. Check your authenticator app and try again.' });

      await db.collection('admin_2fa').updateOne({ email: session.email }, { $set: { enabled: true, enabledAt: new Date() } });
      await db.collection('admin_logs').insertOne({ adminEmail: session.email, action: '2fa_enabled', timestamp: new Date() }).catch(() => {});
      return res.status(200).json({ success: true });
    }

    if (action === 'disable') {
      const { code } = req.body;
      const doc = await db.collection('admin_2fa').findOne({ email: session.email, enabled: true });
      if (!doc) return res.status(400).json({ error: '2FA is not currently enabled.' });
      // Require a valid code to disable — prevents a hijacked session from silently turning off 2FA.
      if (!verifyTotp(doc.secret, code))
        return res.status(401).json({ error: 'Invalid code.' });

      await db.collection('admin_2fa').deleteOne({ email: session.email });
      await db.collection('admin_logs').insertOne({ adminEmail: session.email, action: '2fa_disabled', timestamp: new Date() }).catch(() => {});
      return res.status(200).json({ success: true });
    }

    return res.status(400).json({ error: 'Unknown action' });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
