import { connectToDatabase } from '../../lib/mongodb';
import { generateToken, getAdminEmails, verifyPassword } from '../../lib/auth';

const MAX_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;

// Persistent, database-backed lockout — an in-memory counter resets on every
// cold start, and Vercel runs multiple concurrent instances, so an in-memory
// limit is weaker in practice than "5 per 15 min" sounds. This survives both.
async function checkAndRecordAttempt(db, identifier) {
  const now = new Date();
  const windowStart = new Date(now.getTime() - LOCKOUT_MINUTES * 60 * 1000);

  const doc = await db.collection('admin_login_attempts').findOne({ identifier });
  const recentCount = doc ? doc.attempts.filter(t => t > windowStart).length : 0;

  if (recentCount >= MAX_ATTEMPTS) return { locked: true };

  await db.collection('admin_login_attempts').updateOne(
    { identifier },
    { $push: { attempts: { $each: [now], $slice: -20 } } }, // keep the list bounded
    { upsert: true }
  );
  return { locked: false };
}

async function clearAttempts(db, identifier) {
  await db.collection('admin_login_attempts').deleteOne({ identifier });
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'Email and password required' });

  try {
    const { db } = await connectToDatabase();
    const ip = req.headers['x-forwarded-for']?.split(',')[0] || req.socket?.remoteAddress || 'unknown';
    // Track by IP+email together — locks out this specific attack, without letting
    // someone lock a legitimate admin out just by failing from elsewhere with their email.
    const identifier = `${ip}:${email.toLowerCase().trim()}`;

    const { locked } = await checkAndRecordAttempt(db, identifier);
    if (locked) {
      return res.status(429).json({ error: `Too many failed attempts. Try again in ${LOCKOUT_MINUTES} minutes.` });
    }

    const allowedEmails = getAdminEmails();
    if (!allowedEmails.includes(email.toLowerCase().trim()))
      return res.status(401).json({ error: 'Invalid credentials' });

    if (!verifyPassword(password))
      return res.status(401).json({ error: 'Invalid credentials' });

    // Successful password check — clear the attempt history for this identifier.
    await clearAttempts(db, identifier);

    const normalizedEmail = email.toLowerCase().trim();
    const twoFa = await db.collection('admin_2fa').findOne({ email: normalizedEmail, enabled: true });

    if (twoFa) {
      // Don't issue a session yet — hand back a short-lived pending token that
      // only a correct TOTP code (checked in /api/2fa-verify) can redeem.
      const pendingToken = generateToken();
      await db.collection('admin_2fa_pending').insertOne({
        pendingToken, email: normalizedEmail, ip,
        createdAt: new Date(), expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      });
      return res.status(200).json({ twoFactorRequired: true, pendingToken });
    }

    const token = generateToken();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

    await db.collection('admin_sessions').insertOne({
      token, email: normalizedEmail, createdAt: new Date(), expiresAt, ip,
    });

    await db.collection('admin_logs').insertOne({
      adminEmail: normalizedEmail, action: 'admin_login', timestamp: new Date(), ip,
    }).catch(() => {});

    res.setHeader('Set-Cookie', `admin_session=${token}; Path=/; HttpOnly; SameSite=Strict; Secure; Max-Age=86400`);
    return res.status(200).json({ success: true, email: normalizedEmail });
  } catch (e) {
    console.error('[admin login]', e.message);
    return res.status(500).json({ error: 'Login is temporarily unavailable. Contact the platform owner.' });
  }
}
