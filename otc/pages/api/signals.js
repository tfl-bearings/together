import { connectToDatabase } from '../../lib/mongodb';
import { getAllPrices } from '../../lib/prices';
import { generateAllSignals } from '../../lib/aiSignals';
import { isRateLimited } from '../../lib/security';
import { getSessionWallet } from '../../lib/userAuth';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  if (isRateLimited(req, res, 'signals', 30)) return;

  try {
    const { db } = await connectToDatabase();

    // Session account only; ?walletAddress= is ignored, so one subscriber's
    // access can't be borrowed by someone who knows their account id.
    const walletAddress = await getSessionWallet(req, db);
    if (!walletAddress) return res.status(401).json({ error: 'Please log in.' });

    const user = await db.collection('users').findOne({ walletAddress });
    if (!user) return res.status(404).json({ error: 'User not found.' });

    const now = new Date();
    const hasAccess = user.aiSubscriptionActive && user.aiSubscriptionExpiresAt && new Date(user.aiSubscriptionExpiresAt) > now;
    if (!hasAccess) {
      return res.status(403).json({ error: 'AI signals require an active subscription.', subscriptionRequired: true });
    }

    const prices = await getAllPrices(db);
    const signals = await generateAllSignals(prices);

    // Log so signals are auditable later — same spirit as admin_logs for trades.
    await db.collection('signal_views').insertOne({ walletAddress, count: signals.length, viewedAt: now }).catch(() => {});

    return res.status(200).json({
      signals,
      generatedAt: now,
      disclaimer: 'AI signals are not guaranteed and past performance does not predict future results. You choose whether to act on any signal.',
      subscriptionExpiresAt: user.aiSubscriptionExpiresAt,
    });

  } catch (e) {
    console.error('[signals]', e);
    return res.status(500).json({ error: e.message });
  }
}
