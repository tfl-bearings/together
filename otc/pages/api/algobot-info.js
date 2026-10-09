// otc/pages/api/algobot-info.js
//
// Everything the AlgoBot page needs, in one GET.
//
// Subscription state is read from aiSubscriptionActive / aiSubscriptionExpiresAt —
// the fields that subscribe.js, the renewal cron, the free-month approval in the
// admin panel and bot-trader.js all read and write. The price is the same
// ai_subscription_price_usdt that subscribe.js charges.

import { connectToDatabase } from '../../lib/mongodb';
import { getConfig } from '../../lib/platformConfig';
import { getSessionWallet } from '../../lib/userAuth';
import { getRecentBotActivity } from '../../lib/botActivity';

const ACTIVITY_LIMIT = 10;

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { db } = await connectToDatabase();
    const { ai_subscription_price_usdt: price } = await getConfig(db, 'ai_subscription_price_usdt');

    // The account comes from the session cookie, not ?wallet= — the query
    // parameter let anyone read another customer's bot history and claim.
    const walletAddress = await getSessionWallet(req, db);
    const user = walletAddress ? await db.collection('users').findOne({ walletAddress }) : null;
    if (!user) {
      return res.status(200).json({ price, subscription: null, recentTrades: [], claim: null });
    }

    const now = new Date();
    const expiresAt = user.aiSubscriptionExpiresAt ? new Date(user.aiSubscriptionExpiresAt) : null;
    const active = !!(user.aiSubscriptionActive && expiresAt && expiresAt > now);

    const [activity, [latestClaim]] = await Promise.all([
      getRecentBotActivity(db, walletAddress, { limit: ACTIVITY_LIMIT }),
      db.collection('bot_claims')
        .find({ walletAddress })
        .project({ status: 1, submittedAt: 1, grantedUntil: 1, rejectionReason: 1 })
        .sort({ submittedAt: -1 })
        .limit(1)
        .toArray(),
    ]);

    return res.status(200).json({
      price,
      balance: Number((user.balanceUsdt || 0).toFixed(2)),
      subscription: {
        active,
        expiresAt: expiresAt ? expiresAt.toISOString() : null,
        botRunning: active && user.botRunning === true,
      },
      recentTrades: activity.map(t => ({
        id: t.id,
        symbol: t.symbol,
        direction: t.direction,
        pnl: t.pnl,
        signalReason: t.reason,
        executedAt: t.closedAt,
      })),
      claim: latestClaim ? {
        status: latestClaim.status,
        submittedAt: latestClaim.submittedAt || null,
        grantedUntil: latestClaim.grantedUntil || null,
        rejectionReason: latestClaim.rejectionReason || null,
      } : null,
    });
  } catch (err) {
    console.error('[algobot-info]', err);
    return res.status(500).json({ error: 'Could not load AlgoBot info' });
  }
}
