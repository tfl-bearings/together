import crypto from 'crypto';

// No hardcoded fallback — this key encrypts sensitive data (KYC documents), so a
// guessable default sitting in source code would defeat the encryption entirely.
function getEncryptionKey() {
  const key = process.env.ENCRYPTION_KEY;
  if (!key || key.length < 32) {
    throw new Error('ENCRYPTION_KEY env var is missing or too short (32+ chars required).');
  }
  return key;
}

function getDerivedKey() {
  return crypto.createHash('sha256').update(getEncryptionKey()).digest();
}

export function encrypt(text) {
  const iv = crypto.randomBytes(16);
  const key = getDerivedKey();
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decrypt(encryptedData) {
  const [ivHex, authTagHex, encryptedHex] = encryptedData.split(':');
  const key = getDerivedKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));
  return Buffer.concat([
    decipher.update(Buffer.from(encryptedHex, 'hex')),
    decipher.final(),
  ]).toString('utf8');
}

export function isEncrypted(str) {
  return typeof str === 'string' && str.split(':').length === 3;
}

// Simple rate limiting using in-memory map (resets on Vercel cold start — good enough)
const rateLimitMap = new Map();
export function isRateLimited(req, res, key, maxPerMinute = 10) {
  const ip = req.headers['x-forwarded-for']?.split(',')[0] || req.socket?.remoteAddress || 'unknown';
  const mapKey = `${key}:${ip}`;
  const now = Date.now();
  const entry = rateLimitMap.get(mapKey) || { count: 0, resetAt: now + 60000 };
  if (now > entry.resetAt) { entry.count = 0; entry.resetAt = now + 60000; }
  entry.count++;
  rateLimitMap.set(mapKey, entry);
  if (entry.count > maxPerMinute) {
    res.status(429).json({ error: 'Too many requests. Please slow down.' });
    return true;
  }
  return false;
}

// Admin session validation — checks MongoDB administrators collection
export async function validateAdminToken(req, db) {
  const token = req.headers['x-admin-token'] || req.cookies?.admin_token;
  if (!token) return null;
  const admin = await db.collection('administrators').findOne({ token, active: true }).catch(() => null);
  return admin;
}
