import { closingSidePrice } from './accountMargin';
import { positionPnl } from './prices';
import { closeInternalTrade } from './settleTrade';

// Stop loss / take profit, MT5 rules: a position is judged and filled on its
// CLOSING side — the bid (Sell price) for a buy, the ask (Buy price) for a
// sell. Used by the 1-minute cron and by every live metal tick
// (/api/metal-quote), so a level is hit on the same price the trade page shows.

export const BOOKS = [
  { collection: 'trades', balanceField: 'balanceUsdt' },
  { collection: 'demo_trades', balanceField: 'demoBalance' },
];

export function stopTrigger(trade, closePrice) {
  if (trade.direction === 'buy') {
    if (trade.stopLoss && closePrice <= trade.stopLoss) return 'stop_loss';
    if (trade.takeProfit && closePrice >= trade.takeProfit) return 'take_profit';
  } else {
    if (trade.stopLoss && closePrice >= trade.stopLoss) return 'stop_loss';
    if (trade.takeProfit && closePrice <= trade.takeProfit) return 'take_profit';
  }
  return null;
}

const fmt = p => String(+p.toFixed(p >= 100 ? 3 : 5));

// MT5 placement rule: a level the closing price has already reached is
// refused (it would fire at once). For a buy, SL below and TP above the
// current Sell price; for a sell, SL above and TP below the current Buy price.
// Returns an error message, or null when the levels are valid.
export function stopLevelProblem(direction, sl, tp, closePrice) {
  const buy = direction === 'buy';
  const side = buy ? 'Sell' : 'Buy';
  if (sl !== null && (buy ? sl >= closePrice : sl <= closePrice)) {
    return `Stop loss must be ${buy ? 'below' : 'above'} the current ${side} price ($${fmt(closePrice)}). The price is already past $${fmt(sl)}: close the trade instead, or set a ${buy ? 'lower' : 'higher'} stop loss.`;
  }
  if (tp !== null && (buy ? tp <= closePrice : tp >= closePrice)) {
    return `Take profit must be ${buy ? 'above' : 'below'} the current ${side} price ($${fmt(closePrice)}). The price is already past $${fmt(tp)}: close the trade to take the profit now.`;
  }
  return null;
}

// Closes every open position on `symbol` (real and demo) whose SL or TP the
// live mid `mid` has reached, at the closing-side price. Each close is atomic
// (closeInternalTrade), so the cron and a tick handling the same trade at the
// same moment settle it once.
export async function closeTriggeredStops(db, { symbol, mid, spreads, now = new Date() }) {
  let closed = 0;
  for (const { collection, balanceField } of BOOKS) {
    const open = await db.collection(collection).find({
      symbol, status: 'open', viaAiSignal: { $ne: true }, tradeType: { $ne: 'binary' },
      $or: [{ stopLoss: { $gt: 0 } }, { takeProfit: { $gt: 0 } }],
    }).toArray();
    for (const trade of open) {
      const exitPrice = closingSidePrice(trade, mid, spreads);
      const reason = stopTrigger(trade, exitPrice);
      if (!reason) continue;
      try {
        const r = await closeInternalTrade({
          db, collection, trade, exitPrice, pnl: positionPnl(trade, exitPrice), marketPrice: mid, closeReason: reason, balanceField, now,
        });
        if (r.closed) closed++;
      } catch (e) {
        console.error(`[stops] ${collection} ${trade._id} ${reason}:`, e.message);
      }
    }
  }
  return closed;
}
