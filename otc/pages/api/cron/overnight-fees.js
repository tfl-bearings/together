import { connectToDatabase } from '../../../lib/mongodb';
import { getConfig } from '../../../lib/platformConfig';

// This route is called by Vercel Cron at midnight UTC every day
// vercel.json: { "crons": [{ "path": "/api/cron/overnight-fees", "schedule": "0 0 * * *" }] }

const CRON_SECRET = process.env.CRON_SECRET || '';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  // Verify this is called by Vercel Cron, not a random user
  const authHeader = req.headers['authorization'];
  if (CRON_SECRET && authHeader !== `Bearer ${CRON_SECRET}`)
    return res.status(401).json({ error: 'Unauthorized' });

  try {
    const { db } = await connectToDatabase();
    const now = new Date();
    const today = now.toISOString().slice(0, 10); // YYYY-MM-DD (UTC) — matches the 00:00 UTC schedule

    // Idempotency guard: if this UTC day's fees were already charged, do nothing.
    // Without it, a cron retry (or anyone re-hitting the endpoint) would charge
    // every open position a second time for the same night.
    // Note: this guards against re-invocation of a *completed* run. A crash
    // partway through a run is a narrower window not covered here — full
    // coverage would need per-trade charge markers inside a transaction.
    const lastRun = await db.collection('platform_config').findOne({ key: 'overnight_fee_last_date' });
    if (lastRun?.value === today) {
      return res.status(200).json({ success: true, skipped: true, reason: `Overnight fees already charged for ${today}.` });
    }

    // Overnight fee rate, from config.
    const { overnight_fee_percent: feePercent } = await getConfig(db, 'overnight_fee_percent');
    const feeRate = feePercent / 100;

    // Overnight financing applies to INTERNAL-book positions only. AI-routed
    // trades settle on a real external exchange where Bitget FX Markets is not the
    // counterparty and carries no financing cost of its own, so charging them
    // an internal overnight fee was never correct.
    const openTrades = await db.collection('trades')
      .find({ status: 'open', viaAiSignal: { $ne: true } })
      .toArray();

    const markDayDone = () => db.collection('platform_config').updateOne(
      { key: 'overnight_fee_last_date' },
      { $set: { key: 'overnight_fee_last_date', value: today, updatedAt: now } },
      { upsert: true }
    );

    if (openTrades.length === 0) {
      await markDayDone();
      return res.status(200).json({ success: true, message: 'No open trades', feesCharged: 0 });
    }

    // Group trades by wallet and calculate fees
    const feesByWallet = {};
    const feeRecords = [];

    for (const trade of openTrades) {
      const fee = (trade.exposure || trade.amount || 0) * feeRate;
      if (fee <= 0) continue;

      if (!feesByWallet[trade.walletAddress]) feesByWallet[trade.walletAddress] = 0;
      feesByWallet[trade.walletAddress] += fee;

      feeRecords.push({
        walletAddress: trade.walletAddress,
        tradeId: trade._id,
        symbol: trade.symbol,
        exposure: trade.exposure || trade.amount,
        feePercent,
        feeUsdt: parseFloat(fee.toFixed(6)),
        chargedAt: now,
      });
    }

    // Apply fees to each wallet. Exness-style: the fee is charged to the balance
    // like a swap, even into negative cash — the account's open positions back
    // it, and the stop-out closes them if equity can't. A single atomic $inc, so
    // it can't overwrite a settlement running at the same moment.
    let walletsCharged = 0;
    let totalFeesCollected = 0;

    for (const [walletAddress, totalFee] of Object.entries(feesByWallet)) {
      const charged = await db.collection('users').updateOne(
        { walletAddress },
        { $inc: { balanceUsdt: -totalFee }, $set: { updatedAt: now } }
      );
      if (charged.modifiedCount !== 1) continue;
      walletsCharged++;
      totalFeesCollected += totalFee;
    }

    // Store fee records for audit trail
    if (feeRecords.length > 0) {
      await db.collection('overnight_fees').insertMany(feeRecords).catch(() => {});
    }

    // Mark this UTC day done so a retry can't double-charge.
    await markDayDone();

    // Log the cron run
    await db.collection('admin_logs').insertOne({
      action: 'overnight_fees_cron',
      adminEmail: 'system',
      openTrades: openTrades.length,
      walletsCharged,
      totalFeesCollected: parseFloat(totalFeesCollected.toFixed(4)),
      feePercent,
      date: today,
      timestamp: now,
    }).catch(() => {});

    return res.status(200).json({
      success: true,
      openTrades: openTrades.length,
      walletsCharged,
      totalFeesCollected: parseFloat(totalFeesCollected.toFixed(4)),
      feePercent,
    });

  } catch (e) {
    console.error('[overnight-fees]', e);
    return res.status(500).json({ error: e.message });
  }
}
