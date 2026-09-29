import { connectToDatabase } from '../../lib/mongodb';
import { getFreshExecutionPrice, applySpread, calculatePnL, ASSETS } from '../../lib/prices';
import { isRateLimited } from '../../lib/security';
import { getSessionWallet } from '../../lib/userAuth';
import { placeMarketOrder } from '../../lib/exchangeRouter';
import { ObjectId } from 'mongodb';

const SPREAD_PERCENT = 0.3;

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

    // Close direction is opposite of open direction
    const closeDirection = trade.direction === 'buy' ? 'sell' : 'buy';
    let exitPrice, pnl;

    if (trade.viaAiSignal) {
      // This position lives on the real exchange — actually sell/buy it back there.
      // Don't price this against our own feed; use the real fill.
      const quantity = (trade.exposure / trade.entryPrice).toFixed(6);
      const order = await placeMarketOrder({ symbol: trade.symbol, side: closeDirection, quantity, referencePrice: marketPrice });
      exitPrice = order.avgPrice || marketPrice;
      const direction = trade.direction === 'buy' ? 1 : -1;
      pnl = (exitPrice - trade.entryPrice) * direction * quantity;
    } else {
      exitPrice = applySpread(marketPrice, closeDirection, SPREAD_PERCENT);
      pnl = calculatePnL(trade, exitPrice);
    }

    const returnAmount = trade.amount + pnl; // margin back + profit/loss

    // Close trade
    await db.collection('trades').updateOne(
      { _id: new ObjectId(tradeId) },
      {
        $set: {
          status: 'closed',
          exitPrice,
          marketPriceAtExit: marketPrice,
          pnl,
          closedAt: new Date(),
          updatedAt: new Date(),
          closeReason: 'manual',
        },
      }
    );

    // Return margin + P&L to user balance (only if positive return)
    const balanceChange = Math.max(0, returnAmount); // can't go below 0
    await db.collection('users').updateOne(
      { walletAddress },
      { $inc: { balanceUsdt: balanceChange } }
    );

    return res.status(200).json({
      success: true,
      exitPrice,
      marketPrice,
      pnl: parseFloat(pnl.toFixed(4)),
      returned: parseFloat(balanceChange.toFixed(4)),
      message: `${trade.symbol} closed at $${exitPrice.toFixed(4)} | P&L: ${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)}`,
    });

  } catch (e) {
    console.error('[close-trade]', e);
    return res.status(500).json({ error: e.message });
  }
}
