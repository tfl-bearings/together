import { connectToDatabase } from '../../lib/mongodb';
import { getAllPrices, calculatePnL, applySpread } from '../../lib/prices';
import { getConfig } from '../../lib/platformConfig';
import { isForex, calculateForexPnL } from '../../lib/forexSpecs';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const { wallet } = req.query;
  if (!wallet) return res.status(400).json({ error: 'wallet required' });

  try {
    const { db } = await connectToDatabase();

    const user = await db.collection('users').findOne({ walletAddress: wallet });
    if (!user) return res.status(404).json({ error: 'User not found' });

    // Get open trades with live P&L
    const openTrades = await db.collection('trades')
      .find({ walletAddress: wallet, status: 'open' })
      .toArray();

    const prices = await getAllPrices(db);
    const { spread_percent, max_trades_per_day } = await getConfig(db, ['spread_percent', 'max_trades_per_day']);

    // How many trades the user has opened today (UTC) — mirrors the daily-limit
    // count enforced in open-trade, so the UI can show "X / N used today".
    const nowTs = new Date();
    const dayStart = new Date(Date.UTC(nowTs.getUTCFullYear(), nowTs.getUTCMonth(), nowTs.getUTCDate()));
    const tradesToday = await db.collection('trades').countDocuments({
      walletAddress: wallet, botManaged: { $ne: true }, openedAt: { $gte: dayStart },
    });

    const openTradesWithPnl = openTrades.map(trade => {
      const currentPrice = prices[trade.symbol]?.price || trade.entryPrice;
      const closeDirection = trade.direction === 'buy' ? 'sell' : 'buy';
      const exitPrice = applySpread(currentPrice, closeDirection, spread_percent);
      const pnl = (isForex(trade.symbol) && trade.lots)
        ? calculateForexPnL(trade.symbol, trade.direction, trade.lots, trade.entryPrice, exitPrice)
        : calculatePnL(trade, exitPrice);
      return {
        ...trade,
        currentPrice,
        pnl: parseFloat(pnl.toFixed(4)),
        pnlPercent: parseFloat(((pnl / trade.amount) * 100).toFixed(2)),
      };
    });

    // ALL-TIME closed-trade stats via aggregation — not just the 50 shown below.
    // (These were previously computed from the capped 50-trade list but labelled
    // as all-time, so win rate and totals were wrong for anyone past 50 trades.)
    const statsAgg = await db.collection('trades').aggregate([
      { $match: { walletAddress: wallet, status: 'closed' } },
      { $group: {
          _id: null,
          totalTrades: { $sum: 1 },
          totalPnl: { $sum: '$pnl' },
          wins: { $sum: { $cond: [{ $gt: ['$pnl', 0] }, 1, 0] } },
      } },
    ]).toArray();
    const agg = statsAgg[0] || { totalTrades: 0, totalPnl: 0, wins: 0 };
    const winRate = agg.totalTrades > 0 ? (agg.wins / agg.totalTrades) * 100 : 0;

    // Recent closed trades for the list (last 50).
    const closedTrades = await db.collection('trades')
      .find({ walletAddress: wallet, status: 'closed' })
      .sort({ closedAt: -1 })
      .limit(50)
      .toArray();

    // Overnight fees: all-time total, plus per-trade totals for the recent list
    // so history can show what financing each position cost.
    const feeAgg = await db.collection('overnight_fees').aggregate([
      { $match: { walletAddress: wallet } },
      { $group: { _id: '$tradeId', total: { $sum: '$feeUsdt' } } },
    ]).toArray();
    const feeByTrade = {};
    let totalOvernightFees = 0;
    for (const f of feeAgg) { feeByTrade[String(f._id)] = f.total; totalOvernightFees += f.total; }
    const closedWithFees = closedTrades.map(t => ({
      ...t,
      overnightFees: parseFloat((feeByTrade[String(t._id)] || 0).toFixed(6)),
    }));

    // Include open binary trades
    const openBinary = await db.collection('binary_trades')
      .find({ walletAddress: wallet, status: 'open' })
      .toArray();
    const binaryWithMeta = openBinary.map(t => ({ ...t, tradeType: 'binary', pnl: 0 }));

    // Settled binary trades for history (last 50)
    const settledBinary = await db.collection('binary_trades')
      .find({ walletAddress: wallet, status: 'settled' })
      .sort({ closedAt: -1 })
      .limit(50)
      .toArray();
    const settledBinaryWithMeta = settledBinary.map(t => ({ ...t, tradeType: 'binary' }));

    // Pending orders
    const pendingOrders = await db.collection('pending_orders')
      .find({ walletAddress: wallet, status: 'pending' })
      .sort({ createdAt: -1 })
      .toArray();

    const allOpen = [...openTradesWithPnl, ...binaryWithMeta];
    const openPnl = openTradesWithPnl.reduce((sum, t) => sum + t.pnl, 0);
    const openMargin = openTrades.reduce((sum, t) => sum + (t.amount || 0), 0);
    const binaryMargin = openBinary.reduce((sum, t) => sum + (t.investment || 0), 0);
    const balance = user.balanceUsdt || 0;

    return res.status(200).json({
      balance: parseFloat(balance.toFixed(2)),
      openMargin: parseFloat((openMargin + binaryMargin).toFixed(2)),
      equity: parseFloat((balance + openMargin + binaryMargin + openPnl).toFixed(2)),
      frozen: user.frozen || false,
      tradingFrozen: user.tradingFrozen || false,
      withdrawalFrozen: user.withdrawalFrozen || false,
      kycStatus: user.kycStatus || 'none',
      aiSubscriptionActive: !!(user.aiSubscriptionActive && user.aiSubscriptionExpiresAt && new Date(user.aiSubscriptionExpiresAt) > new Date()),
      openTrades: allOpen,
      pendingOrders,
      closedTrades: closedWithFees,
      settledBinaryTrades: settledBinaryWithMeta,
      tradesToday,
      maxTradesPerDay: max_trades_per_day,
      stats: {
        totalTrades: agg.totalTrades,
        winRate: parseFloat(winRate.toFixed(1)),
        totalPnl: parseFloat((agg.totalPnl || 0).toFixed(2)),
        openPnl: parseFloat(openPnl.toFixed(2)),
        wins: agg.wins,
        losses: agg.totalTrades - agg.wins,
        totalOvernightFees: parseFloat(totalOvernightFees.toFixed(2)),
      },
    });

  } catch (e) {
    console.error('[dashboard]', e);
    return res.status(500).json({ error: e.message });
  }
}
