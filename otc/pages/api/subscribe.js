import { connectToDatabase } from '../../lib/mongodb';
import { isRateLimited } from '../../lib/security';

const AI_SUBSCRIPTION_PRICE_USDT = 100;
const SUBSCRIPTION_DAYS = 30;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (isRateLimited(req, res, 'subscribe', 10)) return;

  const { walletAddress } = req.body;
  if (!walletAddress) return res.status(400).json({ error: 'walletAddress required' });

  try {
    const { db } = await connectToDatabase();

    const user = await db.collection('users').findOne({ walletAddress });
    if (!user) return res.status(404).json({ error: 'User not found. Please connect your wallet first.' });
    if (user.frozen) return res.status(403).json({ error: 'Your account has been frozen. Please contact support.' });

    if ((user.balanceUsdt || 0) < AI_SUBSCRIPTION_PRICE_USDT) {
      return res.status(400).json({ error: `You need $${AI_SUBSCRIPTION_PRICE_USDT} USDT to activate the AI signal subscription. Your balance: $${(user.balanceUsdt || 0).toFixed(2)}.` });
    }

    const now = new Date();
    // If they already have time left, extend from the current expiry instead of resetting the clock.
    const currentExpiry = user.aiSubscriptionExpiresAt ? new Date(user.aiSubscriptionExpiresAt) : null;
    const baseDate = currentExpiry && currentExpiry > now ? currentExpiry : now;
    const newExpiry = new Date(baseDate.getTime() + SUBSCRIPTION_DAYS * 24 * 60 * 60 * 1000);

    await db.collection('users').updateOne(
      { walletAddress },
      {
        $inc: { balanceUsdt: -AI_SUBSCRIPTION_PRICE_USDT },
        $set: { aiSubscriptionActive: true, aiSubscriptionExpiresAt: newExpiry, updatedAt: now },
      }
    );

    await db.collection('subscription_payments').insertOne({
      walletAddress,
      amountUsdt: AI_SUBSCRIPTION_PRICE_USDT,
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
