import crypto from 'crypto';

export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
  return { hash, salt };
}

export function verifyPassword(password, salt, expectedHash) {
  const { hash } = hashPassword(password, salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function generateAccountId() {
  return 'acct_' + crypto.randomBytes(16).toString('hex');
}

export function generateSessionToken() {
  return crypto.randomBytes(32).toString('hex');
}

// Resolves the ACTUAL logged-in account from the session cookie — the single
// source of truth for "who is making this request." Money-moving endpoints
// must derive walletAddress from this, never from req.body, otherwise anyone
// who knows an account id can act as that account. Returns the authoritative
// walletAddress, or null if there's no valid, unexpired session.
export async function getSessionWallet(req, db) {
  const token = req.cookies?.session;
  if (!token) return null;
  const session = await db.collection('user_sessions')
    .findOne({ token, expiresAt: { $gt: new Date() } })
    .catch(() => null);
  return session?.walletAddress || null;
}
