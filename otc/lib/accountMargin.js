import { getAllPrices, applySpread, positionPnl, spreadPercentFor, isExecutableEntry } from './prices';
import { getConfig } from './platformConfig';
import { inTransaction } from './txn';

// Exness-style account margin: open positions are backed by the whole account,
// not only by their own margin.
//   equity       = cash + used margin + floating P&L
//   free margin  = equity - used margin = cash + floating P&L
//   margin level = equity / used margin * 100
// "cash" is the stored balance (balanceUsdt / demoBalance), which already
// excludes the margin moved out at open, and may be negative while positions
// are open. Binary trades are not positions here: their stake is already spent
// and they cannot lose more.

export function openPositionsQuery(walletAddress) {
  return { walletAddress, status: 'open', viaAiSignal: { $ne: true }, tradeType: { $ne: 'binary' } };
}

export function closingSidePrice(trade, mid, spreads) {
  const side = trade.direction === 'buy' ? 'sell' : 'buy';
  return applySpread(mid, side, spreadPercentFor(trade.symbol, spreads, mid));
}

export function marginLevelPercent(cash, usedMargin, floating) {
  return usedMargin > 0 ? ((cash + usedMargin + floating) / usedMargin) * 100 : Infinity;
}

// Cash that may be spent: free margin, except that unrealised profit is not
// spendable until it is realised.
export function spendableCash(cash, floating) {
  return cash + Math.min(0, floating);
}

// Floating P&L of a user's open positions at closing-side prices. priced is
// false when any position lacks a live, executable price — a delayed or
// fallback quote can make a losing position look flat — and callers must then
// refuse to spend the account's cash.
export async function accountFloating(db, walletAddress, { collection = 'trades', prices, spreads, session } = {}) {
  const positions = await db.collection(collection).find(openPositionsQuery(walletAddress), { session }).toArray();
  if (positions.length === 0) return { positions, usedMargin: 0, floating: 0, priced: true };

  const px = prices || await getAllPrices(db);
  const cfg = spreads || await getConfig(db, ['spread_percent', 'lot_spread_percent', 'gold_spread_usd']);
  let usedMargin = 0;
  let floating = 0;
  let priced = true;
  for (const t of positions) {
    usedMargin += t.amount || 0;
    const entry = px[t.symbol];
    if (!isExecutableEntry(t.symbol, entry) || entry.fallback) { priced = false; continue; }
    const pnl = positionPnl(t, closingSidePrice(t, entry.price, cfg));
    if (Number.isFinite(pnl)) floating += pnl;
    else priced = false;
  }
  return { positions, usedMargin, floating, priced };
}

// Spends `amount` of free margin atomically. In one transaction it re-reads the
// account, values every open position, runs the caller's `check` (return
// { error } to refuse), debits, and runs `after(session, ctx)` for the caller's
// own writes (trade, withdrawal or payment record) so everything commits
// together. A concurrent close or spend conflicts on the user document and is
// retried, so the free-margin decision always sees a consistent account.
// Returns { ok: true, ... } or { ok: false, reason: 'no_user' | 'unpriced' |
// 'insufficient' | 'check', ... }.
export async function spendFreeMargin(db, {
  walletAddress, amount, balanceField = 'balanceUsdt', collection = 'trades',
  prices, spreads, userFilter = {}, update = {}, check, after,
}) {
  const px = prices || await getAllPrices(db);
  const cfg = spreads || await getConfig(db, ['spread_percent', 'lot_spread_percent', 'gold_spread_usd']);
  return inTransaction(async (session) => {
    const user = await db.collection('users').findOne({ walletAddress, ...userFilter }, { session });
    if (!user) return { ok: false, reason: 'no_user' };
    const account = await accountFloating(db, walletAddress, { collection, prices: px, spreads: cfg, session });
    const cash = user[balanceField] || 0;
    if (!account.priced) return { ok: false, reason: 'unpriced', cash, account };
    const spendable = spendableCash(cash, account.floating);
    const ctx = { user, account, cash, spendable, equity: cash + account.usedMargin + account.floating };
    if (check) {
      const blocked = await check(session, ctx);
      if (blocked) return { ok: false, reason: 'check', ...blocked, ...ctx };
    }
    if (!(spendable >= amount)) return { ok: false, reason: 'insufficient', ...ctx };

    await db.collection('users').updateOne(
      { walletAddress },
      { ...update, $inc: { ...(update.$inc || {}), [balanceField]: -amount }, $set: { ...(update.$set || {}), updatedAt: new Date() } },
      { session }
    );
    const extra = after ? await after(session, ctx) : undefined;
    return { ok: true, ...ctx, extra };
  });
}

// User-facing message for a refused spend.
export function spendRefusal(result, what = 'This') {
  if (result.reason === 'unpriced') return { status: 503, error: 'Prices for your open positions are unavailable right now. Please try again shortly.' };
  if (result.reason === 'no_user') return { status: 404, error: 'User not found.' };
  if (result.reason === 'check') return { status: result.status || 400, error: result.error };
  return { status: 400, error: `Not enough free margin. You can use $${Math.max(0, result.spendable).toFixed(2)} USDT right now. ${what} needs more.` };
}
