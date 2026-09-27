import { connectToDatabase } from '../../../lib/mongodb';

// Vercel Cron — runs daily, only acts on subscriptions actually due.
// vercel.json: { "crons": [{ "path": "/api/cron/subscription-renewal", "schedule": "0 1 * * *" }] }

const CRON_SECRET = process.env.CRON_SECRET || '';
const DEFAULT_PRICE_USDT = 100; // used only if the admin hasn't set one yet
const SUBSCRIPTION_DAYS = 30;

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const authHeader = req.headers['authorization'];
  if (CRON_SECRET && authHeader !== `Bearer ${CRON_SECRET}`)
    return res.status(401).json({ error: 'Unauthorized' });

  try {
    const { db } = await connectToDatabase();
    const now = new Date();

    // Charges whatever the price is set to AT RENEWAL TIME, not what the user
    // originally paid — so an admin price change takes effect on the next
    // billing cycle for everyone, same as most subscription products.
    const priceDoc = await db.collection('platform_config').findOne({ key: 'ai_subscription_price_usdt' });
    const price = typeof priceDoc?.value === 'number' ? priceDoc.value : DEFAULT_PRICE_USDT;

    // Subscriptions that are active but whose paid period has ended
    const dueUsers = await db.collection('users')
      .find({ aiSubscriptionActive: true, aiSubscriptionExpiresAt: { $lte: now } })
      .toArray();

    let renewed = 0;
    let expired = 0;

    for (const user of dueUsers) {
      const balance = user.algoBotBalance || 0;

      if (balance >= price) {
        const newExpiry = new Date(now.getTime() + SUBSCRIPTION_DAYS * 24 * 60 * 60 * 1000);
        await db.collection('users').updateOne(
          { walletAddress: user.walletAddress },
          { $inc: { algoBotBalance: -price }, $set: { aiSubscriptionExpiresAt: newExpiry, updatedAt: now } }
        );
        await db.collection('subscription_payments').insertOne({
          walletAddress: user.walletAddress, amountUsdt: price,
          periodStart: now, periodEnd: newExpiry, createdAt: now, auto: true,
        });
        renewed++;
      } else {
        // Not enough balance — deactivate, don't silently overdraw the user
        await db.collection('users').updateOne(
          { walletAddress: user.walletAddress },
          { $set: { aiSubscriptionActive: false, updatedAt: now } }
        );
        expired++;
      }
    }

    await db.collection('admin_logs').insertOne({
      action: 'ai_subscription_renewal_cron', adminEmail: 'system',
      due: dueUsers.length, renewed, expired, priceCharged: price, timestamp: now,
    }).catch(() => {});

    return res.status(200).json({ success: true, due: dueUsers.length, renewed, expired, priceCharged: price });

  } catch (e) {
    console.error('[subscription-renewal]', e);
    return res.status(500).json({ error: e.message });
  }
}
