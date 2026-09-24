import { connectToDatabase } from '../../lib/mongodb';
import { verifyPassword, generateSessionToken } from '../../lib/userAuth';
import { isRateLimited } from '../../lib/security';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (isRateLimited(req, res, 'login', 8)) return;

  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'Email and password required' });

  try {
    const { db } = await connectToDatabase();
    const normalizedEmail = email.toLowerCase().trim();

    const user = await db.collection('users').findOne({ email: normalizedEmail });
    // Same generic error whether the email doesn't exist or the password is wrong —
    // don't reveal which one, that just helps someone enumerate valid emails.
    if (!user || !user.passwordHash || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    if (user.banned) return res.status(403).json({ error: 'This account has been banned. Contact support if you believe this is a mistake.' });

    const now = new Date();
    const token = generateSessionToken();
    await db.collection('user_sessions').insertOne({
      token, walletAddress: user.walletAddress, email: normalizedEmail,
      createdAt: now, expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
    });
    await db.collection('users').updateOne({ walletAddress: user.walletAddress }, { $set: { lastSeenAt: now } });

    res.setHeader('Set-Cookie', `session=${token}; Path=/; HttpOnly; SameSite=Strict; Secure; Max-Age=${30*24*60*60}`);
    return res.status(200).json({ success: true, walletAddress: user.walletAddress, email: normalizedEmail });

  } catch (e) {
    console.error('[login]', e.message);
    return res.status(500).json({ error: 'Could not log in right now. Please try again.' });
  }
}
