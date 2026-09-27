import { connectToDatabase } from '../../lib/mongodb';

const DEFAULT_PRICE_USDT = 100;

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { db } = await connectToDatabase();
    const priceDoc = await db.collection('platform_config').findOne({ key: 'ai_subscription_price_usdt' });
    const price = typeof priceDoc?.value === 'number' ? priceDoc.value : DEFAULT_PRICE_USDT;

    const { wallet } = req.query;
    let subscription = null;
    if (wallet) {
      const user = await db.collection('users').findOne({ walletAddress: wallet });
      if (user) {
        subscription = {
          active: !!(user.aiSubscriptionActive && user.aiSubscriptionExpiresAt && new Date(user.aiSubscriptionExpiresAt) > new Date()),
          expiresAt: user.aiSubscriptionExpiresAt || null,
          balance: user.algoBotBalance || 0,
          botRunning: !!user.botRunning,
        };
      }
    }

    // Recent bot activity, for transparency — real trades it's actually made, not a promise.
    const recentTrades = await db.collection('trades')
      .find({ botManaged: true, status: 'closed' })
      .sort({ closedAt: -1 })
      .limit(10)
      .project({ symbol: 1, direction: 1, pnl: 1, signalReason: 1, closedAt: 1 })
      .toArray();

    return res.status(200).json({ price, subscription, recentTrades });
  } catch (e) {
    return res.status(500).json({ error: 'Could not load AlgoBot info.' });
  }
}
