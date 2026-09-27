import { connectToDatabase } from '../../lib/mongodb';
import { hashPassword, generateAccountId, generateSessionToken } from '../../lib/userAuth';
import { isRateLimited } from '../../lib/security';
import crypto from 'crypto';

function generateReferralCode() {
  return crypto.randomBytes(4).toString('hex').toUpperCase(); // e.g. "A1B2C3D4"
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (isRateLimited(req, res, 'signup', 5)) return;

  const { email, password, ref } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'Email and password required' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });
  if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });

  try {
    const { db } = await connectToDatabase();
    const normalizedEmail = email.toLowerCase().trim();

    const existing = await db.collection('users').findOne({ email: normalizedEmail });
    if (existing) return res.status(400).json({ error: 'An account with this email already exists. Try logging in instead.' });

    // Resolve the referral code to a real referrer, if one was given — an
    // invalid/unknown code just means no referrer, never a signup error.
    let referredBy = null;
    if (ref) {
      const referrer = await db.collection('users').findOne({ referralCode: ref.toUpperCase() });
      // Only an APPROVED referrer's code actually grants attribution — this
      // is what makes the approval gate real, not just cosmetic on the page.
      if (referrer && referrer.referralStatus === 'approved') referredBy = referrer.walletAddress;
    }

    const { hash, salt } = hashPassword(password);
    const walletAddress = generateAccountId(); // internal account id — no blockchain wallet involved
    const now = new Date();

    let referralCode = generateReferralCode();
    // Astronomically unlikely to collide at 8 hex chars, but guard anyway.
    while (await db.collection('users').findOne({ referralCode })) referralCode = generateReferralCode();

    const user = {
      walletAddress,
      email: normalizedEmail,
      passwordHash: hash,
      passwordSalt: salt,
      balanceUsdt: 0,
      frozen: false,
      tradingFrozen: false,
      withdrawalFrozen: false,
      banned: false,
      kycStatus: 'none',
      referralCode,
      referredBy,
      createdAt: now,
      updatedAt: now,
      lastSeenAt: now,
    };
    await db.collection('users').insertOne(user);

    const token = generateSessionToken();
    await db.collection('user_sessions').insertOne({
      token, walletAddress, email: normalizedEmail,
      createdAt: now, expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
    });

    res.setHeader('Set-Cookie', `session=${token}; Path=/; HttpOnly; SameSite=Strict; Secure; Max-Age=${30*24*60*60}`);
    return res.status(200).json({ success: true, walletAddress, email: normalizedEmail });

  } catch (e) {
    console.error('[signup]', e.message);
    return res.status(500).json({ error: 'Could not create account right now. Please try again.' });
  }
}
