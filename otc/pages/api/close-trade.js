import { connectToDatabase } from '../../lib/mongodb';
import { getFreshExecutionPrice, applySpread, calculatePnL, ASSETS } from '../../lib/prices';
import { isRateLimited } from '../../lib/security';
import { getSessionWallet } from '../../lib/userAuth';
import { closeInternalTrade } from '../../lib/settleTrade';
import { getConfig } from '../../lib/platformConfig';
import { ObjectId } from 'mongodb';
import { isForex, calculateForexPnL } from '../../lib/forexSpecs';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (isRateLimited(req, res, 'close-trade', 20)) return;

  const { tradeId } = req.body;
  if (!tradeId) return res.status(400).json({ error: 'tradeId required' });

  try {
    const { db } = await connectToDatabase();

    // Who is actually making this request — from the session cookie, not the body.
    const walletAddress = await getSessionWallet(req, db);
    if (!walletAddress) return res.status(401).json({ error: 'Please log in first.' });

    // Fetch the trade
    const trade = await db.collection('trades').findOne({
      _id: new ObjectId(tradeId),
      walletAddress,
      status: 'open',
    });

    if (!trade) return res.status(404).json({ error: 'Trade not found or already closed.' });

    // Check user is not frozen
    const user = await db.collection('users').findOne({ walletAddress });
    if (!user) return res.status(404).json({ error: 'User not found.' });

    // Get current price — use opposite spread for closing
    const marketPrice = await getFreshExecutionPrice(db, trade.symbol);
    if (!marketPrice) return res.status(503).json({ error: 'Price unavailable. Please try again.' });

    // Close direction is opposite of open direction. All positions settle on the
    // internal book — single atomic open->closed flip, credited only on the
    // winning call and floored at 0, so a double-click or a manual close racing
    // the stop-loss cron can never pay the trade out twice.
    const closeDirection = trade.direction === 'buy' ? 'sell' : 'buy';
    const { spread_percent } = await getConfig(db, 'spread_percent');
    const exitPrice = applySpread(marketPrice, closeDirection, spread_percent);
    const pnl = (isForex(trade.symbol) && trade.lots)
      ? calculateForexPnL(trade.symbol, trade.direction, trade.lots, trade.entryPrice, exitPrice)
      : calculatePnL(trade, exitPrice);
    const result = await closeInternalTrade({ db, collection: 'trades', trade, exitPrice, pnl, marketPrice, closeReason: 'manual' });
    if (!result.closed) return res.status(409).json({ error: 'Trade is already closed.' });

    return res.status(200).json({
      success: true,
      exitPrice,
      marketPrice,
      pnl: parseFloat(pnl.toFixed(4)),
      returned: parseFloat((result.credited || 0).toFixed(4)),
      message: `${trade.symbol} closed at $${exitPrice.toFixed(4)} | P&L: ${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)}`,
    });

  } catch (e) {
    console.error('[close-trade]', e);
    return res.status(500).json({ error: e.message });
  }
}
