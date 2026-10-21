import { connectToDatabase } from '../../../lib/mongodb';
import { spendFreeMargin } from '../../../lib/accountMargin';
import { ALGOBOT_SUBSCRIPTION_DAYS as SUBSCRIPTION_DAYS } from '../../../lib/limits';

// Vercel Cron — runs daily, only acts on subscriptions actually due.
// vercel.json: { "crons": [{ "path": "/api/cron/subscription-renewal", "schedule": "0 1 * * *" }] }

const CRON_SECRET = process.env.CRON_SECRET || '';
const DEFAULT_PRICE_USDT = 100; // used only if the admin hasn't set one yet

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
      // Charged from free margin atomically with the payment record.
      const newExpiry = new Date(now.getTime() + SUBSCRIPTION_DAYS * 24 * 60 * 60 * 1000);
      const spent = await spendFreeMargin(db, {
        walletAddress: user.walletAddress, amount: price,
        userFilter: { aiSubscriptionExpiresAt: { $lte: now } },
        update: { $set: { aiSubscriptionExpiresAt: newExpiry } },
        after: (session) => db.collection('subscription_payments').insertOne({
          walletAddress: user.walletAddress, amountUsdt: price,
          periodStart: now, periodEnd: newExpiry, createdAt: now, auto: true,
        }, { session }),
      });
      // Renewed elsewhere in the meantime, or open positions can't be priced
      // right now: leave it for the next run.
      if (spent.reason === 'no_user' || spent.reason === 'unpriced') continue;

      if (spent.ok) {
        renewed++;
      } else {
        // Not enough free margin — deactivate (unless the user renewed in the
        // meantime), don't silently overdraw the user
        const off = await db.collection('users').updateOne(
          { walletAddress: user.walletAddress, aiSubscriptionExpiresAt: { $lte: now } },
          { $set: { aiSubscriptionActive: false, updatedAt: now } }
        );
        if (off.modifiedCount === 1) expired++;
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
