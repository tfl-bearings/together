import { connectToDatabase } from '../../lib/mongodb';
import { getAllPrices, calculatePnL, applySpread } from '../../lib/prices';
import { getConfig } from '../../lib/platformConfig';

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
    const { spread_percent } = await getConfig(db, 'spread_percent');

    const openTradesWithPnl = openTrades.map(trade => {
      const currentPrice = prices[trade.symbol]?.price || trade.entryPrice;
      const closeDirection = trade.direction === 'buy' ? 'sell' : 'buy';
      const exitPrice = applySpread(currentPrice, closeDirection, spread_percent);
      const pnl = calculatePnL(trade, exitPrice);
      return {
        ...trade,
        currentPrice,
        pnl: parseFloat(pnl.toFixed(4)),
        pnlPercent: parseFloat(((pnl / trade.amount) * 100).toFixed(2)),
      };
    });

    // Get closed trades (last 50)
    const closedTrades = await db.collection('trades')
      .find({ walletAddress: wallet, status: 'closed' })
      .sort({ closedAt: -1 })
      .limit(50)
      .toArray();

    // Stats
    const totalPnl = closedTrades.reduce((sum, t) => sum + (t.pnl || 0), 0);
    const wins = closedTrades.filter(t => (t.pnl || 0) > 0).length;
    const winRate = closedTrades.length > 0 ? (wins / closedTrades.length) * 100 : 0;
    const openPnl = openTradesWithPnl.reduce((sum, t) => sum + t.pnl, 0);

    return res.status(200).json({
      balance: parseFloat((user.balanceUsdt || 0).toFixed(2)),
      frozen: user.frozen || false,
      tradingFrozen: user.tradingFrozen || false,
      withdrawalFrozen: user.withdrawalFrozen || false,
      kycStatus: user.kycStatus || 'none',
      aiSubscriptionActive: !!(user.aiSubscriptionActive && user.aiSubscriptionExpiresAt && new Date(user.aiSubscriptionExpiresAt) > new Date()),
      openTrades: openTradesWithPnl,
      closedTrades,
      stats: {
        totalTrades: closedTrades.length,
        winRate: parseFloat(winRate.toFixed(1)),
        totalPnl: parseFloat(totalPnl.toFixed(2)),
        openPnl: parseFloat(openPnl.toFixed(2)),
        wins,
        losses: closedTrades.length - wins,
      },
    });

  } catch (e) {
    console.error('[dashboard]', e);
    return res.status(500).json({ error: e.message });
  }
}
