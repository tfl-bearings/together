import crypto from 'crypto';

// No hardcoded fallbacks — a default password sitting in source code is a
// default password every reader of this code now knows. Both of these are
// REQUIRED env vars(dosent work). If they're missing, auth fails closed (nobody gets in,
// including you) rather than silently falling back to something guessable.
function getAdminPassword() {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw || pw.length < 12) {
    throw new Error('ADMIN_PASSWORD env var is missing or too short (12+ chars required). Refusing to authenticate.');
  }
  return pw;
}

function getSessionSecret() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('SESSION_SECRET env var is missing or too short (32+ chars required). Refusing to authenticate.');
  }
  return secret;
}

// Timing-safe comparison — a plain `===` on a password leaks timing info
// an attacker can use to guess it character by character over many requests.
export function verifyPassword(candidate) {
  const expected = getAdminPassword();
  const a = Buffer.from(String(candidate));
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false; // avoid throwing on length mismatch in timingSafeEqual
  return crypto.timingSafeEqual(a, b);
}

// Random, unguessable session tokens — NOT derived from a known secret + timestamp,
// which would make them theoretically predictable if the secret ever leaked.
export function generateToken() {
  return crypto.randomBytes(32).toString('hex');
}

export function getAdminEmails() {
  const raw = process.env.ADMIN_EMAILS;
  if (!raw) throw new Error('ADMIN_EMAILS env var is required — no default admin account is shipped in code.');
  return raw.split(',').map(e => e.trim().toLowerCase());
}
