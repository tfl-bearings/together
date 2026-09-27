import { connectToDatabase } from '../../../lib/mongodb';
import { getAllPrices, getFreshExecutionPrice } from '../../../lib/prices';
import { generateAllSignals } from '../../../lib/aiSignals';
import { isExchangeConfigured, placeMarketOrder } from '../../../lib/exchangeRouter';

// The auto-trading bot for $100/mo subscribers. Deliberately NOT a dial an
// admin sets to control win rate — it acts on the same real momentum signal
// anyone can see on the signals endpoint, and it executes on the real
// exchange (not our internal book), so SnipeXTrade is not the counterparty
// to these trades and has no stake in whether they win or lose. Don't
// change that without re-reading why — see the conversation this was built
// from if you're tempted to route this to the internal book instead.
//
// vercel.json: { "path": "/api/cron/bot-trader", "schedule": "*/30 * * * *" }
// Note: frequent cron schedules (every 30 min or less) require a Vercel Pro
// plan — Hobby is limited to once/day, which would make this far too slow
// to react to anything.

const CRON_SECRET = process.env.CRON_SECRET || '';
const AI_ROUTABLE_SYMBOLS = ['BTC', 'ETH', 'SOL', 'BNB', 'XRP']; // matches open-trade.js — real Binance spot pairs only
const MIN_TRADE_USDT = 10;

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const authHeader = req.headers['authorization'];
  if (CRON_SECRET && authHeader !== `Bearer ${CRON_SECRET}`) return res.status(401).json({ error: 'Unauthorized' });

  const { db } = await connectToDatabase();
  const now = new Date();
  const summary = { opened: 0, closed: 0, skippedUsers: 0, skippedSymbols: 0, noFill: 0, errors: 0, demoOpened: 0, demoClosed: 0, demoErrors: 0 };

  try {
    const configs = await db.collection('platform_config')
      .find({ key: { $in: ['maintenance_mode', 'trading_halted', 'halted_symbols', 'bot_position_size_percent', 'bot_confidence_threshold'] } })
      .toArray();
    const cfg = {};
    for (const c of configs) cfg[c.key] = c.value;

    if (cfg.maintenance_mode || cfg.trading_halted) {
      await db.collection('admin_logs').insertOne({ action: 'bot_trading_cycle', adminEmail: 'system', note: 'skipped — platform halted', timestamp: now }).catch(() => {});
      return res.status(200).json({ skipped: true, reason: 'Platform halted' });
    }

    const haltedSymbols = Array.isArray(cfg.halted_symbols) ? cfg.halted_symbols : [];
    const positionSizePercent = typeof cfg.bot_position_size_percent === 'number' ? cfg.bot_position_size_percent : 10;
    const confidenceThreshold = typeof cfg.bot_confidence_threshold === 'number' ? cfg.bot_confidence_threshold : 0.6;

    const prices = await getAllPrices(db); // fine here — 24h-change signal logic doesn't need sub-30s freshness
    const allSignals = await generateAllSignals(prices);
    const signalsBySymbol = {};
    for (const s of allSignals) signalsBySymbol[s.symbol] = s;

    // But actual EXECUTION does need to be fresh — same reasoning as every
    // other settlement path. Memoized per run so 5 symbols across many
    // users doesn't mean redundant calls for the same symbol.
    const executionPriceCache = {};
    const getExecPrice = async (symbol) => {
      if (!(symbol in executionPriceCache)) executionPriceCache[symbol] = await getFreshExecutionPrice(db, symbol);
      return executionPriceCache[symbol];
    };

    // --- Real subscribers — only runs once real exchange credentials exist ---
    if (isExchangeConfigured()) {
      const activeSubscribers = await db.collection('users').find({
        aiSubscriptionActive: true,
        aiSubscriptionExpiresAt: { $gt: now },
        banned: { $ne: true },
        tradingFrozen: { $ne: true },
        botRunning: true, // manual start/stop — subscribed alone is no longer enough to trade
      }).toArray();

      for (const user of activeSubscribers) {
        for (const symbol of AI_ROUTABLE_SYMBOLS) {
          if (haltedSymbols.includes(symbol)) { summary.skippedSymbols++; continue; }

          const signal = signalsBySymbol[symbol];
          if (!signal || signal.direction === 'hold' || signal.confidence < confidenceThreshold) continue;

          const marketPrice = await getExecPrice(symbol);
          if (!marketPrice) continue;

          const existingTrade = await db.collection('trades').findOne({
            walletAddress: user.walletAddress, symbol, status: 'open', viaAiSignal: true, botManaged: true,
          });

          try {
            if (existingTrade && existingTrade.direction !== signal.direction) {
              // Signal flipped — close the bot's position. Mirrors close-trade.js's viaAiSignal branch.
              const closeDirection = existingTrade.direction === 'buy' ? 'sell' : 'buy';
              const quantity = (existingTrade.exposure / existingTrade.entryPrice).toFixed(6);
              const order = await placeMarketOrder({ symbol, side: closeDirection, quantity, referencePrice: marketPrice });
              const exitPrice = order.avgPrice || marketPrice;
              const dirMultiplier = existingTrade.direction === 'buy' ? 1 : -1;
              const pnl = (exitPrice - existingTrade.entryPrice) * dirMultiplier * quantity;

              await db.collection('trades').updateOne(
                { _id: existingTrade._id },
                { $set: { status: 'closed', exitPrice, pnl, closedAt: now, updatedAt: now, closeReason: 'bot_signal_flip' } }
              );
              await db.collection('users').updateOne(
                { walletAddress: user.walletAddress },
                { $inc: { algoBotBalance: existingTrade.amount + pnl } }
              );
              summary.closed++;
            } else if (!existingTrade) {
              // No position yet and a real directional signal — size and open one.
              const balance = user.algoBotBalance || 0;
              const amt = Math.min(balance, Math.max(MIN_TRADE_USDT, balance * (positionSizePercent / 100)));
              if (amt < MIN_TRADE_USDT || amt > balance) continue;

              const quantity = (amt / marketPrice).toFixed(6);
              const order = await placeMarketOrder({ symbol, side: signal.direction, quantity, referencePrice: marketPrice });
              const entryPrice = order.avgPrice || marketPrice;

              await db.collection('users').updateOne({ walletAddress: user.walletAddress }, { $inc: { algoBotBalance: -amt } });
              await db.collection('trades').insertOne({
                walletAddress: user.walletAddress, symbol, direction: signal.direction,
                amount: amt, leverage: 1, exposure: amt, entryPrice, marketPriceAtEntry: marketPrice,
                spreadPercent: 0, executionVenue: 'external_exchange', exchangeOrderId: order.orderId,
                viaAiSignal: true, botManaged: true, signalConfidence: signal.confidence, signalReason: signal.reason,
                status: 'open', pnl: 0, openedAt: now, updatedAt: now,
              });
              summary.opened++;
            }
            // else: existing position already matches the current signal direction — leave it alone.
          } catch (e) {
            if (e.message.includes('did not fill within')) {
              // Expected and healthy — the no-slippage guarantee doing its job,
              // not a malfunction. The bot will reassess this symbol next cycle.
              summary.noFill++;
            } else {
              console.error(`[bot-trader] ${user.walletAddress} ${symbol}:`, e.message);
              summary.errors++;
            }
          }
        }
      }
    }

    // --- Demo accounts — real signals, simulated fill at current market price.
    // No real exchange call: demo money can't touch a real order book, there's
    // nothing to send. This runs regardless of whether real trading is
    // configured yet, since demo mode is exactly how you'd evaluate the
    // strategy before wiring up real execution. Kept in its own collection
    // (demo_trades) and its own balance field (demoBalance) — never touches
    // real trades or real funds, no way for the two to cross.
    const demoUsers = await db.collection('users').find({
      demoModeEnabled: true, demoBotEnabled: true, banned: { $ne: true },
    }).toArray();

    for (const user of demoUsers) {
      for (const symbol of AI_ROUTABLE_SYMBOLS) {
        if (haltedSymbols.includes(symbol)) continue;

        const signal = signalsBySymbol[symbol];
        if (!signal || signal.direction === 'hold' || signal.confidence < confidenceThreshold) continue;

        const marketPrice = await getExecPrice(symbol);
        if (!marketPrice) continue;

        try {
          const existingDemo = await db.collection('demo_trades').findOne({
            walletAddress: user.walletAddress, symbol, status: 'open', botManaged: true,
          });

          if (existingDemo && existingDemo.direction !== signal.direction) {
            const dirMultiplier = existingDemo.direction === 'buy' ? 1 : -1;
            const pnl = (marketPrice - existingDemo.entryPrice) * dirMultiplier * (existingDemo.exposure / existingDemo.entryPrice);

            await db.collection('demo_trades').updateOne(
              { _id: existingDemo._id },
              { $set: { status: 'closed', exitPrice: marketPrice, pnl, closedAt: now, updatedAt: now, closeReason: 'bot_signal_flip' } }
            );
            await db.collection('users').updateOne(
              { walletAddress: user.walletAddress },
              { $inc: { demoBalance: existingDemo.amount + pnl } }
            );
            summary.demoClosed++;
          } else if (!existingDemo) {
            const balance = user.demoBalance || 0;
            const amt = Math.min(balance, Math.max(MIN_TRADE_USDT, balance * (positionSizePercent / 100)));
            if (amt < MIN_TRADE_USDT || amt > balance) continue;

            await db.collection('users').updateOne({ walletAddress: user.walletAddress }, { $inc: { demoBalance: -amt } });
            await db.collection('demo_trades').insertOne({
              walletAddress: user.walletAddress, symbol, direction: signal.direction,
              amount: amt, leverage: 1, exposure: amt, entryPrice: marketPrice, marketPriceAtEntry: marketPrice,
              spreadPercent: 0, botManaged: true, signalConfidence: signal.confidence, signalReason: signal.reason,
              status: 'open', pnl: 0, openedAt: now, updatedAt: now,
            });
            summary.demoOpened++;
          }
        } catch (e) {
          console.error(`[bot-trader demo] ${user.walletAddress} ${symbol}:`, e.message);
          summary.demoErrors++;
        }
      }
    }

    await db.collection('admin_logs').insertOne({
      action: 'bot_trading_cycle', adminEmail: 'system', timestamp: now,
      demoCount: demoUsers.length, ...summary,
    }).catch(() => {});

    return res.status(200).json({ success: true, demoCount: demoUsers.length, ...summary });

  } catch (e) {
    console.error('[bot-trader]', e.message);
    return res.status(500).json({ error: e.message });
  }
}
