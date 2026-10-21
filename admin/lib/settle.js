// Mirror of closeInternalTrade in otc/lib/settleTrade.js (the admin app is
// deployed separately and can't import it) — keep the two in sync.
//
// Closes an open trade and settles it in ONE transaction: margin + pnl goes to
// the balance. While the account has other open positions the balance may go
// negative (their equity backs it); only the account's last close is floored at
// zero, the shortfall recorded as uncoveredLoss and the stored pnl made the
// realised loss. Returns { closed: false } if the trade was already closed.
export async function closeTradeAndSettle(db, client, { trade, setFields, rawPnl }) {
  const session = client.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      const trades = db.collection('trades');
      const users = db.collection('users');
      const flip = await trades.updateOne({ _id: trade._id, status: 'open' }, { $set: { ...setFields, pnl: rawPnl } }, { session });
      if (flip.modifiedCount !== 1) { result = { closed: false }; return; }

      const user = await users.findOne({ walletAddress: trade.walletAddress }, { session });
      const before = user?.balanceUsdt || 0;
      const amount = (trade.amount || 0) + rawPnl;
      let after = before + amount;
      let uncovered = 0;
      if (after < 0) {
        const othersOpen = await trades.countDocuments(
          { walletAddress: trade.walletAddress, status: 'open', viaAiSignal: { $ne: true }, tradeType: { $ne: 'binary' } },
          { session }
        );
        if (othersOpen === 0) { uncovered = -after; after = 0; }
      }
      await users.updateOne({ walletAddress: trade.walletAddress }, { $set: { balanceUsdt: after, updatedAt: new Date() } }, { session });

      const pnl = rawPnl + uncovered;
      if (uncovered > 0) {
        await trades.updateOne({ _id: trade._id }, { $set: { pnl, rawPnl, uncoveredLoss: uncovered } }, { session });
      }
      result = {
        closed: true, pnl,
        credited: amount > 0 ? amount : 0,
        debited: amount < 0 ? -amount - uncovered : 0,
        uncovered,
      };
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } });
    return result;
  } finally {
    await session.endSession();
  }
}
