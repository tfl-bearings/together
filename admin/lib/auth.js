import crypto from 'crypto';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'snipexadmin2026';
const SESSION_SECRET = process.env.SESSION_SECRET || 'snipex_session_secret_2026';

export function hashPassword(password) {
  return crypto.createHash('sha256').update(password + SESSION_SECRET).digest('hex');
}

export function generateToken(email) {
  const payload = `${email}:${Date.now()}:${SESSION_SECRET}`;
  return crypto.createHash('sha256').update(payload).digest('hex');
}

export function validateSession(req) {
  const token = req.cookies?.admin_session;
  if (!token) return null;
  // Token is stored in MongoDB sessions collection
  return token;
}

export function getAdminEmails() {
  return (process.env.ADMIN_EMAILS || 'rehanahmedlive4@gmail.com').split(',').map(e => e.trim());
}
