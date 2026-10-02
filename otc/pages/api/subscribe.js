import { connectToDatabase } from '../../lib/mongodb';
import { isRateLimited } from '../../lib/security';
import { getSessionWallet } from '../../lib/userAuth';

const DEFAULT_PRICE_USDT = 100; // used only if the admin hasn't set one yet
const SUBSCRIPTION_DAYS = 30;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (isRateLimited(req, res, 'subscribe', 10)) return;

  try {
    const { db } = await connectToDatabase();

    // Whose AlgoBot balance pays for this — from the session cookie, not the body.
    const walletAddress = await getSessionWallet(req, db);
    if (!walletAddress) return res.status(401).json({ error: 'Please log in first.' });

    const priceDoc = await db.collection('platform_config').findOne({ key: 'ai_subscription_price_usdt' });
    const price = typeof priceDoc?.value === 'number' ? priceDoc.value : DEFAULT_PRICE_USDT;

    const user = await db.collection('users').findOne({ walletAddress });
    if (!user) return res.status(404).json({ error: 'User not found. Please connect your wallet first.' });
    if (user.frozen) return res.status(403).json({ error: 'Your account has been frozen. Please contact support.' });

    if ((user.algoBotBalance || 0) < price) {
      return res.status(400).json({ error: `You need $${price} USDT in your AlgoBot balance to subscribe. Your AlgoBot balance: $${(user.algoBotBalance || 0).toFixed(2)}. Fund it from the AlgoBot page.` });
    }

    const now = new Date();
    // If they already have time left, extend from the current expiry instead of resetting the clock.
    const currentExpiry = user.aiSubscriptionExpiresAt ? new Date(user.aiSubscriptionExpiresAt) : null;
    const baseDate = currentExpiry && currentExpiry > now ? currentExpiry : now;
    const newExpiry = new Date(baseDate.getTime() + SUBSCRIPTION_DAYS * 24 * 60 * 60 * 1000);

    await db.collection('users').updateOne(
      { walletAddress },
      {
        $inc: { algoBotBalance: -price },
        $set: { aiSubscriptionActive: true, aiSubscriptionExpiresAt: newExpiry, updatedAt: now },
      }
    );

    await db.collection('subscription_payments').insertOne({
      walletAddress,
      amountUsdt: price,
      periodStart: baseDate,
      periodEnd: newExpiry,
      createdAt: now,
    });

    return res.status(200).json({
      success: true,
      aiSubscriptionActive: true,
      aiSubscriptionExpiresAt: newExpiry,
      message: `AI signal subscription active until ${newExpiry.toLocaleDateString()}.`,
    });

  } catch (e) {
    console.error('[subscribe]', e);
    return res.status(500).json({ error: e.message });
  }
}
