import { connectToDatabase } from '../../lib/mongodb';
import { isRateLimited } from '../../lib/security';
import { getSessionWallet } from '../../lib/userAuth';
import { ObjectId } from 'mongodb';
import { getFreshExecutionPrice } from '../../lib/prices';
import { getConfig } from '../../lib/platformConfig';
import { closingSidePrice } from '../../lib/accountMargin';
import { stopLevelProblem } from '../../lib/stopMonitor';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (isRateLimited(req, res, 'update-trade', 20)) return;

  const { tradeId, stopLoss, takeProfit } = req.body;
  if (!tradeId) return res.status(400).json({ error: 'tradeId required' });

  try {
    const { db } = await connectToDatabase();

    // Who is actually making this request — from the session cookie, not the body.
    const walletAddress = await getSessionWallet(req, db);
    if (!walletAddress) return res.status(401).json({ error: 'Please log in first.' });

    const trade = await db.collection('trades').findOne({ _id: new ObjectId(tradeId), walletAddress, status: 'open' });
    if (!trade) return res.status(404).json({ error: 'Open trade not found.' });

    // Empty string / omitted means "clear it" — an explicit way to remove a
    // level without having to close and reopen the trade.
    const sl = stopLoss === '' || stopLoss === undefined ? null : parseFloat(stopLoss);
    const tp = takeProfit === '' || takeProfit === undefined ? null : parseFloat(takeProfit);

    if (sl !== null && (isNaN(sl) || sl <= 0)) return res.status(400).json({ error: 'Invalid stop loss price.' });
    if (tp !== null && (isNaN(tp) || tp <= 0)) return res.status(400).json({ error: 'Invalid take profit price.' });

    // Validated against the trade's ACTUAL stored entry price — not a
    // freshly fetched market price, which is what caused the confusing
    // rejections before (spread shifts the real entry away from the
    // displayed market price by a small amount).
    const entryPrice = trade.entryPrice;
    if (sl !== null) {
      const badSl = (trade.direction === 'buy' && sl >= entryPrice) || (trade.direction === 'sell' && sl <= entryPrice);
      if (badSl) return res.status(400).json({ error: `Stop loss ($${sl}) must be ${trade.direction === 'buy' ? 'below' : 'above'} your entry price ($${entryPrice.toFixed(4)}).` });
    }
    if (tp !== null) {
      const badTp = (trade.direction === 'buy' && tp <= entryPrice) || (trade.direction === 'sell' && tp >= entryPrice);
      if (badTp) return res.status(400).json({ error: `Take profit ($${tp}) must be ${trade.direction === 'buy' ? 'above' : 'below'} your entry price ($${entryPrice.toFixed(4)}).` });
    }

    // A level the live closing price has already passed is refused (MT5):
    // for a buy that is the Sell price. Without a live price (market closed)
    // the entry checks above apply and the monitor fills a crossed level when
    // the market reopens.
    if (sl !== null || tp !== null) {
      const marketPrice = await getFreshExecutionPrice(db, trade.symbol);
      if (marketPrice) {
        const spreads = await getConfig(db, ['spread_percent', 'lot_spread_percent', 'gold_spread_usd']);
        const levelProblem = stopLevelProblem(trade.direction, sl, tp, closingSidePrice(trade, marketPrice, spreads));
        if (levelProblem) return res.status(400).json({ error: levelProblem });
      }
    }

    await db.collection('trades').updateOne(
      { _id: trade._id },
      { $set: { stopLoss: sl, takeProfit: tp, updatedAt: new Date() } }
    );

    return res.status(200).json({ success: true, stopLoss: sl, takeProfit: tp });
  } catch (e) {
    console.error('[update-trade]', e.message);
    return res.status(500).json({ error: 'Could not update stop loss / take profit right now.' });
  }
}
