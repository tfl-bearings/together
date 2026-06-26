import { connectToDatabase } from '../../../lib/mongodb';
import { validateAdminToken } from '../../../lib/security';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { db } = await connectToDatabase();
    const admin = await validateAdminToken(req, db);
    if (!admin) return res.status(401).json({ error: 'Unauthorized' });

    // Total user balances (what platform owes users)
    const balanceAgg = await db.collection('users').aggregate([
      { $group: { _id: null, totalBalance: { $sum: '$balanceUsdt' }, userCount: { $sum: 1 } } }
    ]).toArray();

    // Total open position exposure
    const exposureAgg = await db.collection('trades').aggregate([
      { $match: { status: 'open' } },
      { $group: { _id: null, totalExposure: { $sum: '$exposure' }, tradeCount: { $sum: 1 } } }
    ]).toArray();

    // Total deposits ever
    const depositAgg = await db.collection('deposits').aggregate([
      { $match: { status: 'approved' } },
      { $group: { _id: null, total: { $sum: '$amountUsdt' } } }
    ]).toArray();

    // Total withdrawals paid
    const withdrawAgg = await db.collection('withdrawals').aggregate([
      { $match: { status: 'completed' } },
      { $group: { _id: null, total: { $sum: '$amountUsdt' } } }
    ]).toArray();

    // Pending withdrawals queue
    const pendingWithdrawals = await db.collection('withdrawals')
      .find({ status: 'pending' })
      .sort({ createdAt: 1 })
      .toArray();

    const pendingDeposits = await db.collection('deposits')
      .find({ status: 'pending' })
      .sort({ createdAt: 1 })
      .toArray();

    return res.status(200).json({
      totalUserBalances: parseFloat((balanceAgg[0]?.totalBalance || 0).toFixed(2)),
      totalUsers: balanceAgg[0]?.userCount || 0,
      totalExposure: parseFloat((exposureAgg[0]?.totalExposure || 0).toFixed(2)),
      openTrades: exposureAgg[0]?.tradeCount || 0,
      totalDeposited: parseFloat((depositAgg[0]?.total || 0).toFixed(2)),
      totalWithdrawn: parseFloat((withdrawAgg[0]?.total || 0).toFixed(2)),
      pendingWithdrawals,
      pendingDeposits,
    });

  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
