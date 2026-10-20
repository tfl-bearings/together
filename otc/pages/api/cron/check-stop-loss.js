import { connectToDatabase } from '../../../lib/mongodb';
import { getFreshExecutionPrice, applySpread, calculatePnL } from '../../../lib/prices';
import { closeInternalTrade } from '../../../lib/settleTrade';
import { getConfig } from '../../../lib/platformConfig';
import { isForex, calculateForexPnL } from '../../../lib/forexSpecs';

// Position monitor for open manual trades (real and demo). Two jobs:
//   1. Stop loss / take profit — close the moment price crosses the level.
//   2. Liquidation — close once unrealized loss reaches the configured % of
//      margin (liquidation_threshold_percent, default 100), so a leveraged
//      position can't run past its margin into a loss the user never funded.
// Runs frequently so the gap between "hit" and "closed" stays small. Does not
// touch AlgoBot's own trades — those exit on signal flips, handled in
// bot-trader.js.
//
// vercel.json: { "path": "/api/cron/check-stop-loss", "schedule": "*/2 * * * *" }

const CRON_SECRET = process.env.CRON_SECRET || '';

function checkTrigger(trade, currentPrice) {
  if (trade.direction === 'buy') {
    if (trade.stopLoss && currentPrice <= trade.stopLoss) return 'stop_loss';
    if (trade.takeProfit && currentPrice >= trade.takeProfit) return 'take_profit';
  } else {
    if (trade.stopLoss && currentPrice >= trade.stopLoss) return 'stop_loss';
    if (trade.takeProfit && currentPrice <= trade.takeProfit) return 'take_profit';
  }
  return null;
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const authHeader = req.headers['authorization'];
  if (CRON_SECRET && authHeader !== `Bearer ${CRON_SECRET}`) return res.status(401).json({ error: 'Unauthorized' });

  const { db } = await connectToDatabase();
  const now = new Date();
  let closed = 0;
  let demoClosed = 0;

  try {
    // Spread + liquidation threshold, once per run.
    const { spread_percent, liquidation_threshold_percent } = await getConfig(db, ['spread_percent', 'liquidation_threshold_percent']);
    const liqFraction = liquidation_threshold_percent / 100;
    // Fresh per symbol, fetched once per run (not once per trade) — avoids
    // redundant calls for the same symbol while still using genuinely
    // current prices, not the 30s display cache.
    const priceCache = {};
    const getPrice = async (symbol) => {
      if (!(symbol in priceCache)) priceCache[symbol] = await getFreshExecutionPrice(db, symbol);
      return priceCache[symbol];
    };

    // Decide why (if at all) a position should close this pass: an SL/TP level
    // crossing, or liquidation once the loss reaches the margin threshold.
    const closeReasonFor = (trade, marketPrice, pnl) => {
      const triggered = checkTrigger(trade, marketPrice);
      if (triggered) return triggered;
      if (pnl <= -(trade.amount * liqFraction)) return 'liquidation';
      return null;
    };

    // --- Real manual trades (every open internal position, so liquidation is
    // checked even on trades with no SL/TP set) ---
    const openReal = await db.collection('trades').find({
      status: 'open', viaAiSignal: { $ne: true },
    }).toArray();

    for (const trade of openReal) {
      const marketPrice = await getPrice(trade.symbol);
      if (!marketPrice) continue;

      const closeDirection = trade.direction === 'buy' ? 'sell' : 'buy';
      const exitPrice = applySpread(marketPrice, closeDirection, spread_percent);
      const pnl = (trade.lots && isForex(trade.symbol))
        ? calculateForexPnL(trade.symbol, trade.direction, trade.lots, trade.entryPrice, exitPrice)
        : calculatePnL(trade, exitPrice);

      const reason = closeReasonFor(trade, marketPrice, pnl);
      if (!reason) continue;

      // Atomic close — if a manual close (or a duplicate cron run) already
      // settled this trade, closeInternalTrade sees status != 'open' and does
      // NOT credit again. Credit is floored at 0 so a gap past the stop can't
      // drive the balance negative.
      const r = await closeInternalTrade({ db, collection: 'trades', trade, exitPrice, pnl, marketPrice, closeReason: reason, now });
      if (r.closed) closed++;
    }

    // --- Demo trades ---
    const openDemo = await db.collection('demo_trades').find({ status: 'open' }).toArray();

    for (const trade of openDemo) {
      if (trade.tradeType === 'binary') continue;
      const marketPrice = await getPrice(trade.symbol);
      if (!marketPrice) continue;

      const closeDirection = trade.direction === 'buy' ? 'sell' : 'buy';
      const exitPrice = applySpread(marketPrice, closeDirection, spread_percent);
      const pnl = (trade.lots && isForex(trade.symbol))
        ? calculateForexPnL(trade.symbol, trade.direction, trade.lots, trade.entryPrice, exitPrice)
        : calculatePnL(trade, exitPrice);

      const reason = closeReasonFor(trade, marketPrice, pnl);
      if (!reason) continue;

      const r = await closeInternalTrade({ db, collection: 'demo_trades', trade, exitPrice, pnl, marketPrice, closeReason: reason, balanceField: 'demoBalance', now });
      if (r.closed) demoClosed++;
    }

    return res.status(200).json({ success: true, closed, demoClosed });

  } catch (e) {
    console.error('[check-stop-loss]', e.message);
    return res.status(500).json({ error: e.message });
  }
}
