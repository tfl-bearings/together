import { connectToDatabase } from '../../../lib/mongodb';
import { getFreshExecutionPrice, applySpread, calculatePnL } from '../../../lib/prices';
import { closeInternalTrade } from '../../../lib/settleTrade';
import { getConfig } from '../../../lib/platformConfig';

// Watches every open manual trade (real and demo) with a stop loss or take
// profit set, and closes it the moment price crosses that level. Runs
// frequently so the gap between "price hit it" and "actually closed" stays
// small. Does not touch AlgoBot's own trades — those exit on signal flips,
// not fixed price levels, handled entirely in bot-trader.js.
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
    // Current spread, once per run (same rate used at open/close).
    const { spread_percent } = await getConfig(db, 'spread_percent');
    // Fresh per symbol, fetched once per run (not once per trade) — avoids
    // redundant calls for the same symbol while still using genuinely
    // current prices, not the 30s display cache.
    const priceCache = {};
    const getPrice = async (symbol) => {
      if (!(symbol in priceCache)) priceCache[symbol] = await getFreshExecutionPrice(db, symbol);
      return priceCache[symbol];
    };

    // --- Real manual trades ---
    const openReal = await db.collection('trades').find({
      status: 'open', viaAiSignal: { $ne: true },
      $or: [{ stopLoss: { $ne: null } }, { takeProfit: { $ne: null } }],
    }).toArray();

    for (const trade of openReal) {
      const marketPrice = await getPrice(trade.symbol);
      if (!marketPrice) continue;
      const reason = checkTrigger(trade, marketPrice);
      if (!reason) continue;

      const closeDirection = trade.direction === 'buy' ? 'sell' : 'buy';
      const exitPrice = applySpread(marketPrice, closeDirection, spread_percent);
      const pnl = calculatePnL(trade, exitPrice);

      // Atomic close — if a manual close (or a duplicate cron run) already
      // settled this trade, closeInternalTrade sees status != 'open' and does
      // NOT credit again. Credit is floored at 0 so a gap past the stop can't
      // drive the balance negative.
      const r = await closeInternalTrade({ db, collection: 'trades', trade, exitPrice, pnl, marketPrice, closeReason: reason, now });
      if (r.closed) closed++;
    }

    // --- Demo trades ---
    const openDemo = await db.collection('demo_trades').find({
      status: 'open',
      $or: [{ stopLoss: { $ne: null } }, { takeProfit: { $ne: null } }],
    }).toArray();

    for (const trade of openDemo) {
      const marketPrice = await getPrice(trade.symbol);
      if (!marketPrice) continue;
      const reason = checkTrigger(trade, marketPrice);
      if (!reason) continue;

      const closeDirection = trade.direction === 'buy' ? 'sell' : 'buy';
      const exitPrice = applySpread(marketPrice, closeDirection, spread_percent);
      const pnl = calculatePnL(trade, exitPrice);

      const r = await closeInternalTrade({ db, collection: 'demo_trades', trade, exitPrice, pnl, marketPrice, closeReason: reason, balanceField: 'demoBalance', now });
      if (r.closed) demoClosed++;
    }

    return res.status(200).json({ success: true, closed, demoClosed });

  } catch (e) {
    console.error('[check-stop-loss]', e.message);
    return res.status(500).json({ error: e.message });
  }
}
