import { connectToDatabase } from '../../lib/mongodb';
import { generateToken, getAdminEmails, verifyPassword } from '../../lib/auth';

// Simple in-memory rate limit — resets on cold start, good enough to stop
// naive brute-force attempts against the login endpoint.
const attempts = new Map();
function isLoginRateLimited(req) {
  const ip = req.headers['x-forwarded-for']?.split(',')[0] || req.socket?.remoteAddress || 'unknown';
  const now = Date.now();
  const entry = attempts.get(ip) || { count: 0, resetAt: now + 15 * 60 * 1000 };
  if (now > entry.resetAt) { entry.count = 0; entry.resetAt = now + 15 * 60 * 1000; }
  entry.count++;
  attempts.set(ip, entry);
  return entry.count > 5; // 5 attempts per 15 minutes per IP
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  if (isLoginRateLimited(req)) {
    return res.status(429).json({ error: 'Too many login attempts. Try again in 15 minutes.' });
  }

  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'Email and password required' });

  try {
    const allowedEmails = getAdminEmails();
    if (!allowedEmails.includes(email.toLowerCase().trim()))
      return res.status(401).json({ error: 'Invalid credentials' });

    if (!verifyPassword(password))
      return res.status(401).json({ error: 'Invalid credentials' });

    const { db } = await connectToDatabase();
    const token = generateToken();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

    await db.collection('admin_sessions').insertOne({
      token, email: email.toLowerCase().trim(), createdAt: new Date(), expiresAt,
      ip: req.headers['x-forwarded-for']?.split(',')[0] || req.socket?.remoteAddress || 'unknown',
    });

    await db.collection('admin_logs').insertOne({
      adminEmail: email.toLowerCase().trim(), action: 'admin_login', timestamp: new Date(),
    }).catch(() => {});

    res.setHeader('Set-Cookie', `admin_session=${token}; Path=/; HttpOnly; SameSite=Strict; Secure; Max-Age=86400`);
    return res.status(200).json({ success: true, email });
  } catch (e) {
    console.error('[admin login]', e.message);
    return res.status(500).json({ error: 'Login is temporarily unavailable. Contact the platform owner.' });
  }
}
