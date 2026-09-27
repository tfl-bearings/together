import { connectToDatabase } from '../../../lib/mongodb';

// Revenue-share referral commissions — deliberately NOT a forex-style fixed
// per-volume rebate. A referrer earns a % of what the platform actually
// keeps from their referred users' activity in this period: internal
// trading house revenue, overnight fees, withdrawal fees, AlgoBot
// subscriptions. If referred users generate nothing, commission is near-
// zero too — this structure can never pay out more than was actually
// earned, unlike a fixed-per-trade rebate.
//
// vercel.json: { "path": "/api/cron/referral-commissions", "schedule": "0 3 * * *" } (daily)

const CRON_SECRET = process.env.CRON_SECRET || '';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const authHeader = req.headers['authorization'];
  if (CRON_SECRET && authHeader !== `Bearer ${CRON_SECRET}`) return res.status(401).json({ error: 'Unauthorized' });

  const { db } = await connectToDatabase();
  const now = new Date();

  try {
    const cfgDoc = await db.collection('platform_config').findOne({ key: 'referral_commission_percent' });
    const commissionPercent = typeof cfgDoc?.value === 'number' ? cfgDoc.value : 40; // default matches your chosen 40% tier

    const lastRunDoc = await db.collection('platform_config').findOne({ key: 'last_referral_commission_run' });
    const since = lastRunDoc?.value ? new Date(lastRunDoc.value) : new Date(now.getTime() - 24 * 60 * 60 * 1000);

    // Every user who has a referrer, mapped walletAddress -> referrer's walletAddress.
    const referredUsers = await db.collection('users')
      .find({ referredBy: { $ne: null } })
      .project({ walletAddress: 1, referredBy: 1 })
      .toArray();
    if (referredUsers.length === 0) {
      await db.collection('platform_config').updateOne({ key: 'last_referral_commission_run' }, { $set: { key: 'last_referral_commission_run', value: now } }, { upsert: true });
      return res.status(200).json({ success: true, referrersCredited: 0, note: 'No referred users yet.' });
    }
    const referrerOf = {};
    for (const u of referredUsers) referrerOf[u.walletAddress] = u.referredBy;
    const referredWallets = referredUsers.map(u => u.walletAddress);

    // Revenue by referred user across every source, all since the last run.
    const revenueByWallet = {};
    const addRevenue = (wallet, amount) => { revenueByWallet[wallet] = (revenueByWallet[wallet] || 0) + amount; };

    const [tradingRevenue, overnightFees, withdrawalFees, subRevenue] = await Promise.all([
      db.collection('trades').aggregate([
        { $match: { walletAddress: { $in: referredWallets }, status: 'closed', viaAiSignal: { $ne: true }, closedAt: { $gte: since } } },
        { $group: { _id: '$walletAddress', total: { $sum: { $multiply: ['$pnl', -1] } } } },
      ]).toArray(),
      db.collection('overnight_fees').aggregate([
        { $match: { walletAddress: { $in: referredWallets }, chargedAt: { $gte: since } } },
        { $group: { _id: '$walletAddress', total: { $sum: '$feeUsdt' } } },
      ]).toArray(),
      db.collection('withdrawals').aggregate([
        { $match: { walletAddress: { $in: referredWallets }, createdAt: { $gte: since } } },
        { $group: { _id: '$walletAddress', total: { $sum: '$feeUsdt' } } },
      ]).toArray(),
      db.collection('subscription_payments').aggregate([
        { $match: { walletAddress: { $in: referredWallets }, createdAt: { $gte: since } } },
        { $group: { _id: '$walletAddress', total: { $sum: '$amountUsdt' } } },
      ]).toArray(),
    ]);

    for (const r of tradingRevenue) addRevenue(r._id, r.total);
    for (const r of overnightFees) addRevenue(r._id, r.total);
    for (const r of withdrawalFees) addRevenue(r._id, r.total);
    for (const r of subRevenue) addRevenue(r._id, r.total);

    // Roll up by referrer, only counting positive platform revenue — a
    // referred user's losing period for the house never generates a
    // negative commission the referrer would owe back.
    const commissionByReferrer = {};
    for (const [wallet, revenue] of Object.entries(revenueByWallet)) {
      if (revenue <= 0) continue;
      const referrer = referrerOf[wallet];
      if (!referrer) continue;
      commissionByReferrer[referrer] = (commissionByReferrer[referrer] || 0) + revenue * (commissionPercent / 100);
    }

    let referrersCredited = 0;
    for (const [referrer, commission] of Object.entries(commissionByReferrer)) {
      if (commission < 0.01) continue;
      await db.collection('users').updateOne(
        { walletAddress: referrer },
        { $inc: { balanceUsdt: commission, referralEarningsTotal: commission }, $set: { updatedAt: now } }
      );
      await db.collection('referral_earnings').insertOne({
        walletAddress: referrer, amountUsdt: parseFloat(commission.toFixed(6)),
        commissionPercent, periodStart: since, periodEnd: now, creditedAt: now,
      });
      referrersCredited++;
    }

    await db.collection('platform_config').updateOne(
      { key: 'last_referral_commission_run' }, { $set: { key: 'last_referral_commission_run', value: now } }, { upsert: true }
    );

    return res.status(200).json({ success: true, referrersCredited, commissionPercent });
  } catch (e) {
    console.error('[referral-commissions]', e.message);
    return res.status(500).json({ error: e.message });
  }
}
