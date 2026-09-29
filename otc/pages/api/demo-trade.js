import { connectToDatabase } from '../../lib/mongodb';
import { getFreshExecutionPrice, applySpread, calculatePnL } from '../../lib/prices';
import { isRateLimited } from '../../lib/security';
import { getSessionWallet } from '../../lib/userAuth';
import { ObjectId } from 'mongodb';

const SPREAD_PERCENT = 0.3; // same spread as real internal trades — demo should feel like the real thing
const MIN_TRADE_USDT = 10;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (isRateLimited(req, res, 'demo-trade', 20)) return;

  const { action } = req.body; // 'open' | 'close'

  try {
    const { db } = await connectToDatabase();

    // Whose demo account this acts on — from the session cookie, not the body.
    const walletAddress = await getSessionWallet(req, db);
    if (!walletAddress) return res.status(401).json({ error: 'Please log in first.' });

    if (action === 'open') {
      const { symbol, direction, amount, leverage = 1, stopLoss, takeProfit } = req.body;
      const amt = parseFloat(amount);
      const lev = parseInt(leverage);
      if (!walletAddress || !symbol || !direction || !amt) return res.status(400).json({ error: 'Missing required fields' });
      if (amt < MIN_TRADE_USDT) return res.status(400).json({ error: `Minimum demo trade is $${MIN_TRADE_USDT}` });

      const sl = stopLoss ? parseFloat(stopLoss) : null;
      const tp = takeProfit ? parseFloat(takeProfit) : null;
      if (sl !== null && (isNaN(sl) || sl <= 0)) return res.status(400).json({ error: 'Invalid stop loss price.' });
      if (tp !== null && (isNaN(tp) || tp <= 0)) return res.status(400).json({ error: 'Invalid take profit price.' });

      const user = await db.collection('users').findOne({ walletAddress });
      if (!user) return res.status(404).json({ error: 'User not found.' });
      if (!user.demoModeEnabled) return res.status(400).json({ error: 'Start demo mode first.' });
      if ((user.demoBalance || 0) < amt)
        return res.status(400).json({ error: `Insufficient demo balance. You have $${(user.demoBalance || 0).toFixed(2)}, need $${amt.toFixed(2)}.` });

      const marketPrice = await getFreshExecutionPrice(db, symbol);
      if (!marketPrice) return res.status(503).json({ error: 'Price unavailable. Please try again.' });

      const entryPrice = applySpread(marketPrice, direction, SPREAD_PERCENT);

      if (sl !== null || tp !== null) {
        const badSl = sl !== null && ((direction === 'buy' && sl >= entryPrice) || (direction === 'sell' && sl <= entryPrice));
        const badTp = tp !== null && ((direction === 'buy' && tp <= entryPrice) || (direction === 'sell' && tp >= entryPrice));
        if (badSl) return res.status(400).json({ error: `Stop loss ($${sl}) must be ${direction === 'buy' ? 'below' : 'above'} your entry price ($${entryPrice.toFixed(4)}).` });
        if (badTp) return res.status(400).json({ error: `Take profit ($${tp}) must be ${direction === 'buy' ? 'above' : 'below'} your entry price ($${entryPrice.toFixed(4)}).` });
      }

      const exposure = amt * lev;
      const now = new Date();

      await db.collection('users').updateOne({ walletAddress }, { $inc: { demoBalance: -amt } });
      const result = await db.collection('demo_trades').insertOne({
        walletAddress, symbol, direction, amount: amt, leverage: lev, exposure,
        entryPrice, marketPriceAtEntry: marketPrice, spreadPercent: SPREAD_PERCENT,
        stopLoss: sl, takeProfit: tp,
        botManaged: false, status: 'open', pnl: 0, openedAt: now, updatedAt: now,
      });

      return res.status(200).json({ success: true, tradeId: result.insertedId, entryPrice, message: `[DEMO] ${direction.toUpperCase()} ${symbol} opened at $${entryPrice.toFixed(4)}` });
    }

    if (action === 'close') {
      const { tradeId } = req.body;
      if (!tradeId) return res.status(400).json({ error: 'tradeId required' });

      const trade = await db.collection('demo_trades').findOne({ _id: new ObjectId(tradeId), walletAddress, status: 'open' });
      if (!trade) return res.status(404).json({ error: 'Demo trade not found.' });

      const marketPrice = await getFreshExecutionPrice(db, trade.symbol);
      if (!marketPrice) return res.status(503).json({ error: 'Price unavailable. Please try again.' });

      const closeDirection = trade.direction === 'buy' ? 'sell' : 'buy';
      const exitPrice = applySpread(marketPrice, closeDirection, SPREAD_PERCENT);
      const pnl = calculatePnL(trade, exitPrice);
      const now = new Date();

      await db.collection('demo_trades').updateOne(
        { _id: trade._id },
        { $set: { status: 'closed', exitPrice, pnl, closedAt: now, updatedAt: now, closeReason: 'manual' } }
      );
      await db.collection('users').updateOne({ walletAddress }, { $inc: { demoBalance: trade.amount + pnl } });

      return res.status(200).json({ success: true, exitPrice, pnl, message: `[DEMO] Closed ${trade.symbol} — ${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)}` });
    }

    if (action === 'update_sltp') {
      const { tradeId, stopLoss, takeProfit } = req.body;
      if (!tradeId) return res.status(400).json({ error: 'tradeId required' });

      const trade = await db.collection('demo_trades').findOne({ _id: new ObjectId(tradeId), walletAddress, status: 'open' });
      if (!trade) return res.status(404).json({ error: 'Open demo trade not found.' });

      const sl = stopLoss === '' || stopLoss === undefined ? null : parseFloat(stopLoss);
      const tp = takeProfit === '' || takeProfit === undefined ? null : parseFloat(takeProfit);
      if (sl !== null && (isNaN(sl) || sl <= 0)) return res.status(400).json({ error: 'Invalid stop loss price.' });
      if (tp !== null && (isNaN(tp) || tp <= 0)) return res.status(400).json({ error: 'Invalid take profit price.' });

      const entryPrice = trade.entryPrice;
      if (sl !== null) {
        const badSl = (trade.direction === 'buy' && sl >= entryPrice) || (trade.direction === 'sell' && sl <= entryPrice);
        if (badSl) return res.status(400).json({ error: `Stop loss ($${sl}) must be ${trade.direction === 'buy' ? 'below' : 'above'} your entry price ($${entryPrice.toFixed(4)}).` });
      }
      if (tp !== null) {
        const badTp = (trade.direction === 'buy' && tp <= entryPrice) || (trade.direction === 'sell' && tp >= entryPrice);
        if (badTp) return res.status(400).json({ error: `Take profit ($${tp}) must be ${trade.direction === 'buy' ? 'above' : 'below'} your entry price ($${entryPrice.toFixed(4)}).` });
      }

      await db.collection('demo_trades').updateOne({ _id: trade._id }, { $set: { stopLoss: sl, takeProfit: tp, updatedAt: new Date() } });
      return res.status(200).json({ success: true, stopLoss: sl, takeProfit: tp });
    }

    return res.status(400).json({ error: 'Unknown action' });

  } catch (e) {
    console.error('[demo-trade]', e.message);
    return res.status(500).json({ error: 'Could not process demo trade right now.' });
  }
}
