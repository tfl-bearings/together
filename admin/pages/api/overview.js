import { connectToDatabase } from '../../lib/mongodb';
import { requireAdmin } from '../../lib/middleware';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const session = await requireAdmin(req, res);
  if (!session) return;

  try {
    const { db } = await connectToDatabase();
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    const weekStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const [
      balanceAgg, exposureAgg, depositAgg, withdrawAgg,
      todayDeposits, todayWithdrawals, todayUsers,
      pendingWithdrawals, pendingDeposits, frozenUsers,
      recentTrades, totalUsers,
      topTraders, dailyRevenue,
    ] = await Promise.all([
      db.collection('users').aggregate([{ $group: { _id: null, total: { $sum: '$balanceUsdt' } } }]).toArray(),
      db.collection('trades').aggregate([{ $match: { status: 'open' } }, { $group: { _id: null, total: { $sum: '$exposure' }, count: { $sum: 1 } } }]).toArray(),
      db.collection('deposits').aggregate([{ $match: { status: 'approved' } }, { $group: { _id: null, total: { $sum: '$amountUsdt' } } }]).toArray(),
      db.collection('withdrawals').aggregate([{ $match: { status: 'completed' } }, { $group: { _id: null, total: { $sum: '$amountUsdt' } } }]).toArray(),
      db.collection('deposits').countDocuments({ createdAt: { $gte: todayStart }, status: 'approved' }),
      db.collection('withdrawals').countDocuments({ createdAt: { $gte: todayStart } }),
      db.collection('users').countDocuments({ createdAt: { $gte: todayStart } }),
      db.collection('withdrawals').find({ status: 'pending' }).sort({ createdAt: 1 }).toArray(),
      // Screenshots are loaded one at a time from /api/deposit-screenshot.
      db.collection('deposits').aggregate([
        { $match: { status: 'pending' } },
        { $sort: { createdAt: 1 } },
        { $addFields: { hasScreenshot: { $eq: [{ $type: '$screenshot' }, 'string'] } } },
        { $project: { screenshot: 0 } },
      ]).toArray(),
      db.collection('users').countDocuments({ frozen: true }),
      db.collection('trades').find({ status: 'open' }).sort({ openedAt: -1 }).limit(10).toArray(),
      db.collection('users').countDocuments(),
      // Real trading volume leaderboard — every trade counts here (internal + AlgoBot), this is activity, not house P&L.
      db.collection('trades').aggregate([
        { $group: { _id: '$walletAddress', volume: { $sum: '$exposure' } } },
        { $sort: { volume: -1 } },
        { $limit: 5 },
      ]).toArray(),
      // Real daily internal-trading P&L for the last 7 days — the actual trend, not decoration.
      db.collection('trades').aggregate([
        { $match: { status: 'closed', viaAiSignal: { $ne: true }, closedAt: { $gte: weekStart } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$closedAt' } }, revenue: { $sum: { $multiply: ['$pnl', -1] } } } },
        { $sort: { _id: 1 } },
      ]).toArray(),
    ]);

    const maxVolume = topTraders[0]?.volume || 1;

    // Admin pages show WHO each row belongs to. The deposits/withdrawals documents only carry the
    // internal account id, so look the emails up once here (one query, not one per row).
    const pendingWallets = [...new Set([...pendingDeposits, ...pendingWithdrawals].map(r => r.walletAddress))];
    const emailByWallet = new Map(
      (pendingWallets.length
        ? await db.collection('users').find({ walletAddress: { $in: pendingWallets } }).project({ walletAddress: 1, email: 1 }).toArray()
        : []
      ).map(u => [u.walletAddress, u.email || null])
    );
    const withEmail = rows => rows.map(r => ({ ...r, email: emailByWallet.get(r.walletAddress) || null }));

    return res.status(200).json({
      totalUserBalances: parseFloat((balanceAgg[0]?.total || 0).toFixed(2)),
      totalExposure: parseFloat((exposureAgg[0]?.total || 0).toFixed(2)),
      openTradesCount: exposureAgg[0]?.count || 0,
      totalDeposited: parseFloat((depositAgg[0]?.total || 0).toFixed(2)),
      totalWithdrawn: parseFloat((withdrawAgg[0]?.total || 0).toFixed(2)),
      totalUsers,
      frozenUsers,
      todayDeposits,
      todayWithdrawals,
      todayUsers,
      pendingWithdrawals: withEmail(pendingWithdrawals),
      pendingDeposits: withEmail(pendingDeposits),
      recentTrades,
      topTraders: topTraders.map(t => ({ wallet: t._id, volume: t.volume, barPercent: Math.round((t.volume / maxVolume) * 100) })),
      dailyRevenue,
    });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
