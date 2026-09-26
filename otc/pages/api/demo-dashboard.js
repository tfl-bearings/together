import { connectToDatabase } from '../../lib/mongodb';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const { wallet } = req.query;
  if (!wallet) return res.status(400).json({ error: 'wallet required' });

  try {
    const { db } = await connectToDatabase();
    const user = await db.collection('users').findOne({ walletAddress: wallet });
    if (!user) return res.status(404).json({ error: 'User not found.' });

    const [openTrades, closedTrades] = await Promise.all([
      db.collection('demo_trades').find({ walletAddress: wallet, status: 'open' }).toArray(),
      db.collection('demo_trades').find({ walletAddress: wallet, status: 'closed' }).sort({ closedAt: -1 }).limit(20).toArray(),
    ]);

    const prices = await import('../../lib/prices').then(m => m.getAllPrices(db));
    const openWithPnl = openTrades.map(t => {
      const price = prices[t.symbol]?.price;
      const pnl = price ? (price - t.entryPrice) * (t.direction === 'buy' ? 1 : -1) * (t.exposure / t.entryPrice) : 0;
      return { ...t, pnl };
    });

    return res.status(200).json({
      demoModeEnabled: !!user.demoModeEnabled,
      demoBotEnabled: !!user.demoBotEnabled,
      demoBalance: user.demoBalance || 0,
      openTrades: openWithPnl,
      closedTrades,
    });
  } catch (e) {
    console.error('[demo-dashboard]', e.message);
    return res.status(500).json({ error: 'Could not load demo data.' });
  }
}
