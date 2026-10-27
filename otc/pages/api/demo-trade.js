import { connectToDatabase } from '../../lib/mongodb';
import { getFreshExecutionPrice, applySpread, positionPnl, spreadPercentFor } from '../../lib/prices';
import { isRateLimited } from '../../lib/security';
import { getSessionWallet } from '../../lib/userAuth';
import { closeInternalTrade } from '../../lib/settleTrade';
import { getConfig } from '../../lib/platformConfig';
import { ObjectId } from 'mongodb';
import { isForex, amountToLots, lotSizeToMargin } from '../../lib/forexSpecs';
import { lotGate } from '../../lib/tradingGates';
import { spendFreeMargin, spendRefusal, closingSidePrice } from '../../lib/accountMargin';
import { stopLevelProblem } from '../../lib/stopMonitor';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (isRateLimited(req, res, 'demo-trade', 20)) return;

  const { action } = req.body; // 'open' | 'close'

  try {
    const { db } = await connectToDatabase();

    // Whose demo account this acts on — from the session cookie, not the body.
    const walletAddress = await getSessionWallet(req, db);
    if (!walletAddress) return res.status(401).json({ error: 'Please log in first.' });

    // Demo mirrors the real internal book — same spread, minimum, and leverage
    // cap (1 = spot only, the default) from config.
    const { spread_percent, lot_spread_percent, gold_spread_usd, min_trade_usdt, max_leverage } = await getConfig(db, ['spread_percent', 'lot_spread_percent', 'gold_spread_usd', 'min_trade_usdt', 'max_leverage']);
    const spreads = { spread_percent, lot_spread_percent, gold_spread_usd };

    if (action === 'open') {
      const { symbol, direction, amount, leverage = 1, stopLoss, takeProfit } = req.body;
      const lev = Math.min(Math.max(parseInt(leverage) || 1, 1), max_leverage);
      if (!symbol || !direction || !amount) return res.status(400).json({ error: 'Missing required fields' });

      const amt = parseFloat(amount);
      if (isNaN(amt) || amt < 5) return res.status(400).json({ error: 'Minimum trade amount is $5 USDT.' });

      const forexPair = isForex(symbol);
      const lotSize = forexPair ? amountToLots(amt) : null;
      const lotBlocked = forexPair && lotGate(symbol, lotSize);
      if (lotBlocked) return res.status(lotBlocked.status).json({ error: lotBlocked.error });

      const sl = stopLoss ? parseFloat(stopLoss) : null;
      const tp = takeProfit ? parseFloat(takeProfit) : null;
      if (sl !== null && (isNaN(sl) || sl <= 0)) return res.status(400).json({ error: 'Invalid stop loss price.' });
      if (tp !== null && (isNaN(tp) || tp <= 0)) return res.status(400).json({ error: 'Invalid take profit price.' });

      const user = await db.collection('users').findOne({ walletAddress });
      if (!user) return res.status(404).json({ error: 'User not found.' });
      if (!user.demoModeEnabled) return res.status(400).json({ error: 'Start demo mode first.' });

      const marketPrice = await getFreshExecutionPrice(db, symbol);
      if (!marketPrice) return res.status(503).json({ error: 'Price unavailable. Please try again.' });

      const margin = amt;
      // Gold/forex minimum is the instrument's 0.01 lot (lotGate above).
      if (!forexPair && margin < min_trade_usdt) return res.status(400).json({ error: `Minimum demo trade is $${min_trade_usdt}` });

      const spread = spreadPercentFor(symbol, spreads, marketPrice);
      const entryPrice = applySpread(marketPrice, direction, spread);

      if (sl !== null || tp !== null) {
        const levelProblem = stopLevelProblem(direction, sl, tp, applySpread(marketPrice, direction === 'buy' ? 'sell' : 'buy', spread));
        if (levelProblem) return res.status(400).json({ error: levelProblem });
        const badSl = sl !== null && ((direction === 'buy' && sl >= entryPrice) || (direction === 'sell' && sl <= entryPrice));
        const badTp = tp !== null && ((direction === 'buy' && tp <= entryPrice) || (direction === 'sell' && tp >= entryPrice));
        if (badSl) return res.status(400).json({ error: `Stop loss ($${sl}) must be ${direction === 'buy' ? 'below' : 'above'} your entry price ($${entryPrice.toFixed(4)}).` });
        if (badTp) return res.status(400).json({ error: `Take profit ($${tp}) must be ${direction === 'buy' ? 'above' : 'below'} your entry price ($${entryPrice.toFixed(4)}).` });
      }

      const exposure = margin * lev;
      const notional = forexPair ? lotSizeToMargin(symbol, lotSize, marketPrice, 1) : exposure;
      const now = new Date();

      // Same Exness-style free-margin spend as real trades, atomic with the insert.
      const spent = await spendFreeMargin(db, {
        walletAddress, amount: margin, balanceField: 'demoBalance', collection: 'demo_trades',
        after: async (session) => (await db.collection('demo_trades').insertOne({
          walletAddress, symbol, direction, amount: margin,
          lots: forexPair && lotSize !== null ? lotSize : undefined,
          leverage: lev, exposure, notional,
          entryPrice, marketPriceAtEntry: marketPrice, spreadPercent: spread,
          stopLoss: sl, takeProfit: tp,
          botManaged: false, status: 'open', pnl: 0, openedAt: now, updatedAt: now,
        }, { session })).insertedId,
      });
      if (!spent.ok) {
        const refusal = spendRefusal(spent, 'This demo trade');
        return res.status(refusal.status).json({ error: refusal.error });
      }

      return res.status(200).json({ success: true, tradeId: spent.extra, entryPrice, message: `[DEMO] ${direction.toUpperCase()} ${symbol} opened at $${entryPrice.toFixed(4)}` });
    }

    if (action === 'close') {
      const { tradeId } = req.body;
      if (!tradeId) return res.status(400).json({ error: 'tradeId required' });

      const trade = await db.collection('demo_trades').findOne({ _id: new ObjectId(tradeId), walletAddress, status: 'open' });
      if (!trade) return res.status(404).json({ error: 'Demo trade not found.' });

      const marketPrice = await getFreshExecutionPrice(db, trade.symbol);
      if (!marketPrice) return res.status(503).json({ error: 'Price unavailable. Please try again.' });

      const closeDirection = trade.direction === 'buy' ? 'sell' : 'buy';
      const exitPrice = applySpread(marketPrice, closeDirection, spreadPercentFor(trade.symbol, spreads, marketPrice));
      const pnl = positionPnl(trade, exitPrice);

      const r = await closeInternalTrade({ db, collection: 'demo_trades', trade, exitPrice, pnl, marketPrice, closeReason: 'manual', balanceField: 'demoBalance' });
      if (!r.closed) return res.status(409).json({ error: 'Demo trade is already closed.' });

      return res.status(200).json({ success: true, exitPrice, pnl: r.pnl, message: `[DEMO] Closed ${trade.symbol} — ${r.pnl >= 0 ? '+' : ''}$${r.pnl.toFixed(2)}` });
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

      // A level the live closing price has already passed is refused (MT5).
      // Without a live price (market closed) the entry checks above apply and
      // the monitor fills a crossed level when the market reopens.
      if (sl !== null || tp !== null) {
        const marketPrice = await getFreshExecutionPrice(db, trade.symbol);
        if (marketPrice) {
          const levelProblem = stopLevelProblem(trade.direction, sl, tp, closingSidePrice(trade, marketPrice, spreads));
          if (levelProblem) return res.status(400).json({ error: levelProblem });
        }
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
