import { connectToDatabase } from '../../lib/mongodb';
import { isRateLimited } from '../../lib/security';
import { getSessionWallet } from '../../lib/userAuth';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (isRateLimited(req, res, 'bot-toggle', 15)) return;

  const { running } = req.body;

  try {
    const { db } = await connectToDatabase();

    // Whose bot this toggles — from the session cookie, not the body.
    const walletAddress = await getSessionWallet(req, db);
    if (!walletAddress) return res.status(401).json({ error: 'Please log in first.' });

    const user = await db.collection('users').findOne({ walletAddress });
    if (!user) return res.status(404).json({ error: 'User not found.' });

    const hasActiveSub = user.aiSubscriptionActive && user.aiSubscriptionExpiresAt && new Date(user.aiSubscriptionExpiresAt) > new Date();
    if (!hasActiveSub) return res.status(400).json({ error: 'An active AlgoBot subscription is required.' });

    await db.collection('users').updateOne({ walletAddress }, { $set: { botRunning: !!running, updatedAt: new Date() } });
    return res.status(200).json({ success: true, botRunning: !!running });
  } catch (e) {
    return res.status(500).json({ error: 'Could not update bot status.' });
  }
}
