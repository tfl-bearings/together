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

    const [
      balanceAgg, exposureAgg, depositAgg, withdrawAgg,
      todayDeposits, todayWithdrawals, todayUsers,
      pendingWithdrawals, pendingDeposits, frozenUsers,
      recentTrades, totalUsers
    ] = await Promise.all([
      db.collection('users').aggregate([{ $group: { _id: null, total: { $sum: '$balanceUsdt' } } }]).toArray(),
      db.collection('trades').aggregate([{ $match: { status: 'open' } }, { $group: { _id: null, total: { $sum: '$exposure' }, count: { $sum: 1 } } }]).toArray(),
      db.collection('deposits').aggregate([{ $match: { status: 'approved' } }, { $group: { _id: null, total: { $sum: '$amountUsdt' } } }]).toArray(),
      db.collection('withdrawals').aggregate([{ $match: { status: 'completed' } }, { $group: { _id: null, total: { $sum: '$amountUsdt' } } }]).toArray(),
      db.collection('deposits').countDocuments({ createdAt: { $gte: todayStart }, status: 'approved' }),
      db.collection('withdrawals').countDocuments({ createdAt: { $gte: todayStart } }),
      db.collection('users').countDocuments({ createdAt: { $gte: todayStart } }),
      db.collection('withdrawals').find({ status: 'pending' }).sort({ createdAt: 1 }).toArray(),
      db.collection('deposits').find({ status: 'pending' }).sort({ createdAt: 1 }).toArray(),
      db.collection('users').countDocuments({ frozen: true }),
      db.collection('trades').find({ status: 'open' }).sort({ openedAt: -1 }).limit(10).toArray(),
      db.collection('users').countDocuments(),
    ]);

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
      pendingWithdrawals,
      pendingDeposits,
      recentTrades,
    });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
