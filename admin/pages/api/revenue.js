import { connectToDatabase } from '../../lib/mongodb';
import { requireAdmin } from '../../lib/middleware';

export default async function handler(req, res) {
  const session = await requireAdmin(req, res);
  if (!session) return;
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const { db } = await connectToDatabase();
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const weekStart = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  try {
    // Internal dealing-desk trades only — viaAiSignal trades execute on the
    // real exchange and settle against the user's own real market outcome,
    // not your liquidity, so they're deliberately excluded here. A user's
    // loss on an internal trade IS your gain (and vice versa) — that's the
    // CFD/OTC model, this is just summing it honestly, wins included.
    const tradeMatch = { status: 'closed', viaAiSignal: { $ne: true } };

    const [allTime, today, week, bySymbol, overnightFees, withdrawalFees, subRevenue] = await Promise.all([
      db.collection('trades').aggregate([
        { $match: tradeMatch },
        { $group: { _id: null, houseRevenue: { $sum: { $multiply: ['$pnl', -1] } }, count: { $sum: 1 } } },
      ]).toArray(),
      db.collection('trades').aggregate([
        { $match: { ...tradeMatch, closedAt: { $gte: todayStart } } },
        { $group: { _id: null, houseRevenue: { $sum: { $multiply: ['$pnl', -1] } }, count: { $sum: 1 } } },
      ]).toArray(),
      db.collection('trades').aggregate([
        { $match: { ...tradeMatch, closedAt: { $gte: weekStart } } },
        { $group: { _id: null, houseRevenue: { $sum: { $multiply: ['$pnl', -1] } }, count: { $sum: 1 } } },
      ]).toArray(),
      db.collection('trades').aggregate([
        { $match: tradeMatch },
        { $group: { _id: '$symbol', houseRevenue: { $sum: { $multiply: ['$pnl', -1] } }, count: { $sum: 1 } } },
        { $sort: { houseRevenue: -1 } },
      ]).toArray(),
      db.collection('overnight_fees').aggregate([
        { $group: { _id: null, total: { $sum: '$feeUsdt' } } },
      ]).toArray(),
      db.collection('withdrawals').aggregate([
        { $group: { _id: null, total: { $sum: '$feeUsdt' } } },
      ]).toArray(),
      db.collection('subscription_payments').aggregate([
        { $group: { _id: null, total: { $sum: '$amountUsdt' }, count: { $sum: 1 } } },
      ]).toArray(),
    ]);

    const tradingPnl = allTime[0]?.houseRevenue || 0;
    const overnightTotal = overnightFees[0]?.total || 0;
    const withdrawalTotal = withdrawalFees[0]?.total || 0;
    const subTotal = subRevenue[0]?.total || 0;

    return res.status(200).json({
      trading: {
        allTime: tradingPnl,
        allTimeCount: allTime[0]?.count || 0,
        today: today[0]?.houseRevenue || 0,
        todayCount: today[0]?.count || 0,
        last7Days: week[0]?.houseRevenue || 0,
        last7DaysCount: week[0]?.count || 0,
        bySymbol: bySymbol.map(s => ({ symbol: s._id, revenue: s.houseRevenue, count: s.count })),
      },
      overnightFees: overnightTotal,
      withdrawalFees: withdrawalTotal,
      algoBotSubscriptions: { total: subTotal, count: subRevenue[0]?.count || 0 },
      grandTotal: tradingPnl + overnightTotal + withdrawalTotal + subTotal,
    });

  } catch (e) {
    console.error('[revenue]', e.message);
    return res.status(500).json({ error: e.message });
  }
}
