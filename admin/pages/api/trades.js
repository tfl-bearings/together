import { connectToDatabase } from '../../lib/mongodb';
import { requireAdmin } from '../../lib/middleware';
import { ObjectId } from 'mongodb';

export default async function handler(req, res) {
  const session = await requireAdmin(req, res);
  if (!session) return;

  const { db } = await connectToDatabase();

  if (req.method === 'GET') {
    const { status = 'open', symbol, page = 1, limit = 50 } = req.query;
    const query = { status };
    if (symbol) query.symbol = symbol;

    const [trades, total] = await Promise.all([
      db.collection('trades').find(query).sort({ openedAt: -1 }).skip((page-1)*limit).limit(parseInt(limit)).toArray(),
      db.collection('trades').countDocuments(query),
    ]);

    return res.status(200).json({ trades, total });
  }

  if (req.method === 'POST') {
    const { action, tradeId } = req.body;
    if (!action || !tradeId) return res.status(400).json({ error: 'action and tradeId required' });

    if (action === 'force_close') {
      const trade = await db.collection('trades').findOne({ _id: new ObjectId(tradeId), status: 'open' });
      if (!trade) return res.status(404).json({ error: 'Trade not found or already closed' });

      // Close at entry price — neutral (no win/loss)
      await db.collection('trades').updateOne(
        { _id: new ObjectId(tradeId) },
        { $set: { status: 'closed', exitPrice: trade.entryPrice, pnl: 0, closedAt: new Date(), closeReason: 'admin_force_close', updatedAt: new Date() } }
      );
      // Return margin to user
      await db.collection('users').updateOne(
        { walletAddress: trade.walletAddress },
        { $inc: { balanceUsdt: trade.amount }, $set: { updatedAt: new Date() } }
      );

      await db.collection('admin_logs').insertOne({
        adminEmail: session.email, action: 'force_close_trade',
        tradeId, walletAddress: trade.walletAddress, timestamp: new Date(),
      }).catch(() => {});

      return res.status(200).json({ success: true });
    }

    return res.status(400).json({ error: 'Unknown action' });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
