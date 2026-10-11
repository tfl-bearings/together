// The ONE place a trade is closed and a user is credited. Every close path
// (manual close, stop-loss/take-profit cron, overnight-fee force close, admin
// force close, bot signal flips) goes through here so the settlement math and
// the payout-floor rule live in exactly one spot instead of being copied — and
// subtly diverging — across seven files.
//
// Two guarantees this module enforces that the old copied code did not:
//
//  1. A trade is closed and credited AT MOST ONCE. The status flip open->closed
//     is a single conditional update; whoever loses the race (a double-click, or
//     a manual close landing at the same instant as the stop-loss cron) sees the
//     update match zero rows and does NOT credit again.
//
//  2. A user is NEVER credited a negative amount. A loss larger than the margin
//     put up caps the user's loss at that margin (credit floored to 0); it never
//     silently claws back unrelated balance and never drives a balance negative.

import { ObjectId } from 'mongodb';

// A P&L we are willing to settle against. A corrupt trade (e.g. entryPrice 0,
// which makes calculatePnL return Infinity/NaN) must NEVER reach a balance:
// Infinity credited would mint unlimited funds, and a NaN stored on the trade
// poisons every $sum over pnl (dashboard totals, and the referral cron, which
// would then $inc a referrer's balance by NaN). Non-finite settles flat: the
// stake is returned, no phantom profit or loss.
export function finitePnl(pnl) {
  return Number.isFinite(pnl) ? pnl : 0;
}

// Payout = margin back + P&L, floored at 0. The floor is the whole point:
// with leverage, a big adverse move can make (amount + pnl) negative, and
// crediting that negative number is exactly how balances went below zero.
export function computeCredit(marginAmount, pnl) {
  const credit = (marginAmount || 0) + finitePnl(pnl);
  return credit > 0 ? credit : 0;
}

function toObjectId(id) {
  return id instanceof ObjectId ? id : new ObjectId(id);
}

// Atomic close for an INTERNAL-book trade — one that settles against our own
// pool with no external exchange order to place. The open->closed flip and the
// credit happen only on the winning call. Returns:
//   { closed: true, pnl, credited }  — this call settled the trade
//   { closed: false }                — it was already closed by someone else
export async function closeInternalTrade({
  db,
  collection = 'trades',
  trade,
  exitPrice,
  pnl,
  marketPrice = null,
  closeReason = 'manual',
  balanceField = 'balanceUsdt',
  extraSet = {},
  now = new Date(),
}) {
  const setFields = {
    status: 'closed',
    exitPrice,
    pnl: finitePnl(pnl),
    closedAt: now,
    updatedAt: now,
    closeReason,
    ...extraSet,
  };
  if (marketPrice !== null) setFields.marketPriceAtExit = marketPrice;

  // Conditional on status:'open' — this is what makes the close idempotent.
  const result = await db.collection(collection).updateOne(
    { _id: toObjectId(trade._id), status: 'open' },
    { $set: setFields }
  );
  if (result.modifiedCount !== 1) return { closed: false };

  const credited = computeCredit(trade.amount, pnl);
  if (credited > 0) {
    await db.collection('users').updateOne(
      { walletAddress: trade.walletAddress },
      { $inc: { [balanceField]: credited }, $set: { updatedAt: now } }
    );
  }
  return { closed: true, pnl, credited };
}

// For trades that must place EXACTLY ONE external exchange order to close
// (AI-routed / bot-managed positions). Splitting claim from finalize means the
// external order is attempted by only one caller, and a failed order can put
// the trade back to 'open' to retry next cycle instead of stranding it.
//
// claimTradeForClose: open -> closing, atomically. Returns the trade as it was
// (still status 'open') if this caller won the claim, or null if another
// caller already claimed/closed it.
export async function claimTradeForClose(db, collection, tradeId, now = new Date()) {
  const res = await db.collection(collection).findOneAndUpdate(
    { _id: toObjectId(tradeId), status: 'open' },
    { $set: { status: 'closing', updatedAt: now } },
    { returnDocument: 'before' }
  );
  // mongodb driver v6 returns the document directly; older/metadata mode wraps
  // it in { value }. Handle both.
  return res?.value ?? res ?? null;
}

// External order succeeded: closing -> closed, then credit (floored at 0).
export async function finalizeClaimedClose({
  db,
  collection,
  trade,
  exitPrice,
  pnl,
  marketPrice = null,
  closeReason,
  balanceField = 'balanceUsdt',
  extraSet = {},
  now = new Date(),
}) {
  const setFields = {
    status: 'closed',
    exitPrice,
    pnl: finitePnl(pnl),
    closedAt: now,
    updatedAt: now,
    closeReason,
    ...extraSet,
  };
  if (marketPrice !== null) setFields.marketPriceAtExit = marketPrice;

  await db.collection(collection).updateOne(
    { _id: toObjectId(trade._id) },
    { $set: setFields }
  );

  const credited = computeCredit(trade.amount, pnl);
  if (credited > 0) {
    await db.collection('users').updateOne(
      { walletAddress: trade.walletAddress },
      { $inc: { [balanceField]: credited }, $set: { updatedAt: now } }
    );
  }
  return { closed: true, pnl, credited };
}

// External order failed: closing -> open, so the position isn't stranded and
// will be retried on the next cycle.
export async function releaseClaim(db, collection, tradeId, now = new Date()) {
  await db.collection(collection).updateOne(
    { _id: toObjectId(tradeId), status: 'closing' },
    { $set: { status: 'open', updatedAt: now } }
  );
}
