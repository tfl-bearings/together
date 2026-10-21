import { connectToDatabase } from '../../lib/mongodb';
import { isRateLimited } from '../../lib/security';
import { getSessionWallet } from '../../lib/userAuth';
import { spendFreeMargin, spendRefusal } from '../../lib/accountMargin';
import { ALGOBOT_SUBSCRIPTION_DAYS as SUBSCRIPTION_DAYS } from '../../lib/limits';

const DEFAULT_PRICE_USDT = 100; // used only if the admin hasn't set one yet

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (isRateLimited(req, res, 'subscribe', 10)) return;

  try {
    const { db } = await connectToDatabase();

    // Whose account pays for and gets the subscription — from the session
    // cookie, not the body. (Subscription is charged from the main balance.)
    const walletAddress = await getSessionWallet(req, db);
    if (!walletAddress) return res.status(401).json({ error: 'Please log in first.' });

    const priceDoc = await db.collection('platform_config').findOne({ key: 'ai_subscription_price_usdt' });
    const price = typeof priceDoc?.value === 'number' ? priceDoc.value : DEFAULT_PRICE_USDT;

    const user = await db.collection('users').findOne({ walletAddress });
    if (!user) return res.status(404).json({ error: 'User not found. Please connect your wallet first.' });
    if (user.frozen) return res.status(403).json({ error: 'Your account has been frozen. Please contact support.' });

    const now = new Date();
    // If they already have time left, extend from the current expiry instead of resetting the clock.
    const currentExpiry = user.aiSubscriptionExpiresAt ? new Date(user.aiSubscriptionExpiresAt) : null;
    const baseDate = currentExpiry && currentExpiry > now ? currentExpiry : now;
    const newExpiry = new Date(baseDate.getTime() + SUBSCRIPTION_DAYS * 24 * 60 * 60 * 1000);

    // Charged from free margin (the cash backing open positions' floating loss
    // can't be spent) atomically with the payment record. Pinning the expiry we
    // extended from means a double-submit can't pay twice for the same period.
    const spent = await spendFreeMargin(db, {
      walletAddress, amount: price,
      userFilter: { aiSubscriptionExpiresAt: user.aiSubscriptionExpiresAt ?? null },
      update: { $set: { aiSubscriptionActive: true, aiSubscriptionExpiresAt: newExpiry } },
      after: (session) => db.collection('subscription_payments').insertOne({
        walletAddress,
        amountUsdt: price,
        periodStart: baseDate,
        periodEnd: newExpiry,
        createdAt: now,
      }, { session }),
    });
    if (!spent.ok) {
      if (spent.reason === 'no_user') return res.status(409).json({ error: 'Your subscription just changed. Please refresh and try again.' });
      if (spent.reason === 'insufficient') {
        return res.status(400).json({ error: `You need $${price} USDT of free margin to subscribe. You can use $${Math.max(0, spent.spendable).toFixed(2)} right now.` });
      }
      const refusal = spendRefusal(spent);
      return res.status(refusal.status).json({ error: refusal.error });
    }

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
