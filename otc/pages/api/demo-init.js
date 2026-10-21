import { connectToDatabase } from '../../lib/mongodb';
import { isRateLimited } from '../../lib/security';
import { getSessionWallet } from '../../lib/userAuth';
import { DEMO_BALANCE_MIN as MIN_DEMO, DEMO_BALANCE_MAX as MAX_DEMO } from '../../lib/limits';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (isRateLimited(req, res, 'demo-init', 10)) return;

  const { amount } = req.body;

  const amt = parseFloat(amount);
  if (!amt || amt < MIN_DEMO || amt > MAX_DEMO)
    return res.status(400).json({ error: `Demo balance must be between $${MIN_DEMO} and $${MAX_DEMO}.` });

  try {
    const { db } = await connectToDatabase();

    // Whose demo account this resets — from the session cookie, not the body.
    const walletAddress = await getSessionWallet(req, db);
    if (!walletAddress) return res.status(401).json({ error: 'Please log in first.' });

    const user = await db.collection('users').findOne({ walletAddress });
    if (!user) return res.status(404).json({ error: 'User not found.' });

    const now = new Date();
    // Resetting demo balance also clears demo trade history — it's a fresh
    // start, not a real financial event, so no audit trail is needed the way
    // real balance changes require.
    await db.collection('users').updateOne(
      { walletAddress },
      { $set: { demoBalance: amt, demoModeEnabled: true, demoBotEnabled: false, updatedAt: now } }
    );
    await db.collection('demo_trades').deleteMany({ walletAddress });

    return res.status(200).json({ success: true, demoBalance: amt });
  } catch (e) {
    console.error('[demo-init]', e.message);
    return res.status(500).json({ error: 'Could not start demo mode right now.' });
  }
}
