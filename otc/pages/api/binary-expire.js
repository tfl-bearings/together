import { connectToDatabase } from '../../lib/mongodb';
import { getAllPrices, isExecutableEntry } from '../../lib/prices';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { db } = await connectToDatabase();

    const now = new Date();

    // Find all expired binary trades that are still open — from both
    // real (binary_trades) and demo (demo_trades where tradeType='binary').
    const [realTrades, demoTrades] = await Promise.all([
      db.collection('binary_trades')
        .find({ status: 'open', expiresAt: { $lte: now } })
        .toArray(),
      db.collection('demo_trades')
        .find({ status: 'open', tradeType: 'binary', expiresAt: { $lte: now } })
        .toArray(),
    ]);

    // Get current market prices for settlement
    const prices = await getAllPrices(db);

    let settled = 0;
    let wins = 0;
    let losses = 0;

    // Settle a single trade. Wrapped in try/catch so one failure doesn't
    // block the rest of the batch.
    async function settleTrade(trade, collection, balanceField) {
      try {
        // Only settle on a price trades could execute at (e.g. never on the
        // delayed COMEX fallback for gold); otherwise retry on the next run.
        const entry = prices[trade.symbol];
        if (!isExecutableEntry(trade.symbol, entry)) {
          console.error(`[binary-expire] No executable price for ${trade.symbol}, retrying trade ${trade._id} next run`);
          return;
        }
        const currentPrice = entry.price;

        // Determine win/lose
        const isWin =
          (trade.direction === 'buy' && currentPrice > trade.strikePrice) ||
          (trade.direction === 'sell' && currentPrice < trade.strikePrice);

        const result = isWin ? 'win' : 'lose';
        const pnl = isWin
          ? trade.investment * (trade.payoutPercent / 100)
          : -trade.investment;

        // Atomic conditional update — { _id, status: 'open' } ensures a trade
        // can't be settled twice even if two cron invocations overlap.
        const update = await db.collection(collection).updateOne(
          { _id: trade._id, status: 'open' },
          {
            $set: {
              status: 'settled',
              closedAt: new Date(),
              exitPrice: currentPrice,
              pnl,
              result,
            },
          }
        );

        // If modifiedCount is 0, another invocation already settled this trade.
        if (update.modifiedCount !== 1) return;

        // Credit the winner: investment + profit
        if (isWin) {
          const credit = trade.investment + trade.investment * (trade.payoutPercent / 100);
          await db.collection('users').updateOne(
            { walletAddress: trade.walletAddress },
            { $inc: { [balanceField]: credit } }
          );
          wins++;
        } else {
          losses++;
        }

        settled++;
      } catch (err) {
        console.error(`[binary-expire] Error settling trade ${trade._id}:`, err);
      }
    }

    // Process all expired trades
    await Promise.all([
      ...realTrades.map(t => settleTrade(t, 'binary_trades', 'balanceUsdt')),
      ...demoTrades.map(t => settleTrade(t, 'demo_trades', 'demoBalance')),
    ]);

    return res.status(200).json({ settled, wins, losses });
  } catch (e) {
    console.error('[binary-expire]', e);
    return res.status(500).json({ error: e.message });
  }
}
