import { connectToDatabase } from '../../../lib/mongodb';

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

    // Get overnight fee rate from platform config (default 0.05%)
    const feeConfig = await db.collection('platform_config').findOne({ key: 'overnight_fee_percent' });
    const feePercent = feeConfig?.value ?? 0.05;
    const feeRate = feePercent / 100;

    // Get all open trades
    const openTrades = await db.collection('trades')
      .find({ status: 'open' })
      .toArray();

    if (openTrades.length === 0) {
      return res.status(200).json({ success: true, message: 'No open trades', feesCharged: 0 });
    }

    // Group trades by wallet and calculate fees
    const feesByWallet = {};
    const feeRecords = [];
    const now = new Date();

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

    // Apply fees to each wallet
    let walletsCharged = 0;
    let totalFeesCollected = 0;
    const closedForInsufficientBalance = [];

    for (const [walletAddress, totalFee] of Object.entries(feesByWallet)) {
      const user = await db.collection('users').findOne({ walletAddress });
      if (!user) continue;

      const currentBalance = user.balanceUsdt || 0;

      if (currentBalance >= totalFee) {
        // Normal deduction
        await db.collection('users').updateOne(
          { walletAddress },
          { $inc: { balanceUsdt: -totalFee }, $set: { updatedAt: now } }
        );
        walletsCharged++;
        totalFeesCollected += totalFee;
      } else if (currentBalance > 0) {
        // Partial deduction — take whatever they have
        await db.collection('users').updateOne(
          { walletAddress },
          { $set: { balanceUsdt: 0, updatedAt: now } }
        );
        totalFeesCollected += currentBalance;
        walletsCharged++;
      } else {
        // Balance is 0 — force close their open trades to prevent debt
        const userTrades = openTrades.filter(t => t.walletAddress === walletAddress);
        for (const trade of userTrades) {
          await db.collection('trades').updateOne(
            { _id: trade._id },
            { $set: { status: 'closed', exitPrice: trade.entryPrice, pnl: 0, closedAt: now, closeReason: 'insufficient_balance_overnight_fee', updatedAt: now } }
          );
        }
        closedForInsufficientBalance.push(walletAddress);
      }
    }

    // Store fee records for audit trail
    if (feeRecords.length > 0) {
      await db.collection('overnight_fees').insertMany(feeRecords).catch(() => {});
    }

    // Log the cron run
    await db.collection('admin_logs').insertOne({
      action: 'overnight_fees_cron',
      adminEmail: 'system',
      openTrades: openTrades.length,
      walletsCharged,
      totalFeesCollected: parseFloat(totalFeesCollected.toFixed(4)),
      feePercent,
      closedForInsufficientBalance,
      timestamp: now,
    }).catch(() => {});

    return res.status(200).json({
      success: true,
      openTrades: openTrades.length,
      walletsCharged,
      totalFeesCollected: parseFloat(totalFeesCollected.toFixed(4)),
      feePercent,
      closedForInsufficientBalance: closedForInsufficientBalance.length,
    });

  } catch (e) {
    console.error('[overnight-fees]', e);
    return res.status(500).json({ error: e.message });
  }
}
