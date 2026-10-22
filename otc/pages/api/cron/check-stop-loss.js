import { connectToDatabase } from '../../../lib/mongodb';
import { getFreshExecutionPrice, positionPnl } from '../../../lib/prices';
import { closeInternalTrade } from '../../../lib/settleTrade';
import { getConfig } from '../../../lib/platformConfig';
import { closingSidePrice, marginLevelPercent } from '../../../lib/accountMargin';

// Position monitor for open internal-book positions (real and demo). Two jobs:
//   1. Stop loss / take profit, triggered and filled on the closing side (bid
//      for a buy, ask for a sell), like MT5.
//   2. Exness-style stop-out: positions are backed by the whole account, so a
//      single trade is never closed just because its own margin is used up.
//      When the account's margin level (equity / used margin) falls to
//      stop_out_level_percent, its most-losing position is closed, repeatedly,
//      until the level is back above it.
// An account is only evaluated when every one of its positions has a live
// price; otherwise it is skipped this run rather than judged on a guess.
//
// vercel.json: { "path": "/api/cron/check-stop-loss", "schedule": "* * * * *" }

const CRON_SECRET = process.env.CRON_SECRET || '';

function checkTrigger(trade, closePrice) {
  if (trade.direction === 'buy') {
    if (trade.stopLoss && closePrice <= trade.stopLoss) return 'stop_loss';
    if (trade.takeProfit && closePrice >= trade.takeProfit) return 'take_profit';
  } else {
    if (trade.stopLoss && closePrice >= trade.stopLoss) return 'stop_loss';
    if (trade.takeProfit && closePrice <= trade.takeProfit) return 'take_profit';
  }
  return null;
}

async function monitorBook(db, { collection, balanceField, cfg, getPrice, now }) {
  const counts = { closed: 0, stoppedOut: 0, errors: 0 };
  const open = await db.collection(collection).find({
    status: 'open', viaAiSignal: { $ne: true }, tradeType: { $ne: 'binary' },
  }).toArray();

  const byWallet = new Map();
  for (const trade of open) {
    const marketPrice = await getPrice(trade.symbol);
    const pos = { trade, marketPrice, exitPrice: null, pnl: null };
    if (marketPrice) {
      pos.exitPrice = closingSidePrice(trade, marketPrice, cfg);
      pos.pnl = positionPnl(trade, pos.exitPrice);
      const reason = checkTrigger(trade, pos.exitPrice);
      if (reason) {
        try {
          const r = await closeInternalTrade({ db, collection, trade, exitPrice: pos.exitPrice, pnl: pos.pnl, marketPrice, closeReason: reason, balanceField, now });
          if (r.closed) { counts.closed++; continue; }
        } catch (e) {
          counts.errors++;
          console.error(`[check-stop-loss] ${collection} ${trade._id} ${reason}:`, e.message);
          continue;
        }
      }
    }
    if (!byWallet.has(trade.walletAddress)) byWallet.set(trade.walletAddress, []);
    byWallet.get(trade.walletAddress).push(pos);
  }

  for (const [walletAddress, positions] of byWallet) {
    if (positions.some(p => !Number.isFinite(p.pnl))) continue;
    try {
      const remaining = positions.slice();
      while (remaining.length) {
        const user = await db.collection('users').findOne({ walletAddress });
        const cash = user?.[balanceField] || 0;
        const usedMargin = remaining.reduce((s, p) => s + (p.trade.amount || 0), 0);
        const floating = remaining.reduce((s, p) => s + p.pnl, 0);
        const level = marginLevelPercent(cash, usedMargin, floating);
        if (level > cfg.stop_out_level_percent) break;

        remaining.sort((a, b) => a.pnl - b.pnl);
        const worst = remaining.shift();
        const r = await closeInternalTrade({
          db, collection, trade: worst.trade, exitPrice: worst.exitPrice, pnl: worst.pnl, marketPrice: worst.marketPrice,
          closeReason: 'stop_out', balanceField, now, extraSet: { marginLevelAtClose: Number.isFinite(level) ? level : null },
        });
        if (r.closed) counts.stoppedOut++;
      }
    } catch (e) {
      counts.errors++;
      console.error(`[check-stop-loss] ${collection} stop-out ${walletAddress}:`, e.message);
    }
  }
  return counts;
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const authHeader = req.headers['authorization'];
  if (CRON_SECRET && authHeader !== `Bearer ${CRON_SECRET}`) return res.status(401).json({ error: 'Unauthorized' });

  const { db } = await connectToDatabase();
  const now = new Date();

  try {
    const cfg = await getConfig(db, ['spread_percent', 'lot_spread_percent', 'gold_spread_usd', 'stop_out_level_percent']);
    // Fresh per symbol, fetched once per run and shared by real and demo books.
    const priceCache = {};
    const getPrice = async (symbol) => {
      if (!(symbol in priceCache)) priceCache[symbol] = await getFreshExecutionPrice(db, symbol);
      return priceCache[symbol];
    };

    const real = await monitorBook(db, { collection: 'trades', balanceField: 'balanceUsdt', cfg, getPrice, now });
    const demo = await monitorBook(db, { collection: 'demo_trades', balanceField: 'demoBalance', cfg, getPrice, now });

    return res.status(200).json({
      success: true,
      closed: real.closed, stoppedOut: real.stoppedOut,
      demoClosed: demo.closed, demoStoppedOut: demo.stoppedOut,
      errors: real.errors + demo.errors,
    });
  } catch (e) {
    console.error('[check-stop-loss]', e.message);
    return res.status(500).json({ error: e.message });
  }
}
