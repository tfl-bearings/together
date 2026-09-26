import { connectToDatabase } from '../../lib/mongodb';
import { requireAdmin } from '../../lib/middleware';
import crypto from 'crypto';

// Mirrors otc/lib/userAuth.js's hashPassword exactly — admin and otc are
// separate Vercel projects (separate build roots), so this can't be
// imported across apps. A user created here must be able to log in through
// the normal otc login flow, so the hash has to match bit for bit.
function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
  return { hash, salt };
}

function generateAccountId() {
  return 'acct_' + crypto.randomBytes(16).toString('hex');
}

function generatePassword() {
  // Readable-ish random password — easy to relay verbally or by text to an IB in person.
  return crypto.randomBytes(9).toString('base64').replace(/[+/=]/g, '').slice(0, 12);
}

export default async function handler(req, res) {
  const session = await requireAdmin(req, res);
  if (!session) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { email, password, initialBalance } = req.body;
  if (!email) return res.status(400).json({ error: 'email required' });

  const normalizedEmail = email.toLowerCase().trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail))
    return res.status(400).json({ error: 'Please enter a valid email address.' });

  try {
    const { db } = await connectToDatabase();

    const existing = await db.collection('users').findOne({ email: normalizedEmail });
    if (existing) return res.status(400).json({ error: 'An account with this email already exists.' });

    const finalPassword = password && password.length >= 8 ? password : generatePassword();
    const { hash, salt } = hashPassword(finalPassword);
    const walletAddress = generateAccountId();
    const now = new Date();
    const balance = typeof initialBalance === 'number' && initialBalance > 0 ? initialBalance : 0;

    await db.collection('users').insertOne({
      walletAddress,
      email: normalizedEmail,
      passwordHash: hash,
      passwordSalt: salt,
      balanceUsdt: balance,
      frozen: false, tradingFrozen: false, withdrawalFrozen: false, banned: false,
      kycStatus: 'none',
      createdAt: now, updatedAt: now, lastSeenAt: now,
      createdByAdmin: session.email, // distinguishes IB/manual accounts from self-signups
    });

    if (balance > 0) {
      await db.collection('admin_logs').insertOne({
        adminEmail: session.email, action: 'create_user_with_balance', walletAddress,
        email: normalizedEmail, amount: balance, timestamp: now,
      }).catch(() => {});
    } else {
      await db.collection('admin_logs').insertOne({
        adminEmail: session.email, action: 'create_user', walletAddress, email: normalizedEmail, timestamp: now,
      }).catch(() => {});
    }

    // Plaintext password is returned ONCE, right now — it is never stored or
    // retrievable again. Share it with the IB immediately or generate a new one.
    return res.status(200).json({ success: true, walletAddress, email: normalizedEmail, password: finalPassword });

  } catch (e) {
    console.error('[create-user]', e.message);
    return res.status(500).json({ error: 'Could not create the account right now. Please try again.' });
  }
}
