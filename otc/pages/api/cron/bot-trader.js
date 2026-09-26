import { connectToDatabase } from '../../../lib/mongodb';
import { getAllPrices } from '../../../lib/prices';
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
  const summary = { opened: 0, closed: 0, skippedUsers: 0, skippedSymbols: 0, noFill: 0, errors: 0 };

  try {
    if (!isExchangeConfigured()) {
      await db.collection('admin_logs').insertOne({ action: 'bot_trading_cycle', adminEmail: 'system', note: 'skipped — exchange not configured', timestamp: now }).catch(() => {});
      return res.status(200).json({ skipped: true, reason: 'Exchange not configured' });
    }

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

    const prices = await getAllPrices(db);
    const allSignals = await generateAllSignals(prices);
    const signalsBySymbol = {};
    for (const s of allSignals) signalsBySymbol[s.symbol] = s;

    const activeSubscribers = await db.collection('users').find({
      aiSubscriptionActive: true,
      aiSubscriptionExpiresAt: { $gt: now },
      banned: { $ne: true },
      tradingFrozen: { $ne: true },
    }).toArray();

    for (const user of activeSubscribers) {
      for (const symbol of AI_ROUTABLE_SYMBOLS) {
        if (haltedSymbols.includes(symbol)) { summary.skippedSymbols++; continue; }

        const signal = signalsBySymbol[symbol];
        if (!signal || signal.direction === 'hold' || signal.confidence < confidenceThreshold) continue;

        const marketPrice = prices[symbol]?.price;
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
              { $inc: { balanceUsdt: existingTrade.amount + pnl } }
            );
            summary.closed++;
          } else if (!existingTrade) {
            // No position yet and a real directional signal — size and open one.
            const balance = user.balanceUsdt || 0;
            const amt = Math.min(balance, Math.max(MIN_TRADE_USDT, balance * (positionSizePercent / 100)));
            if (amt < MIN_TRADE_USDT || amt > balance) continue;

            const quantity = (amt / marketPrice).toFixed(6);
            const order = await placeMarketOrder({ symbol, side: signal.direction, quantity, referencePrice: marketPrice });
            const entryPrice = order.avgPrice || marketPrice;

            await db.collection('users').updateOne({ walletAddress: user.walletAddress }, { $inc: { balanceUsdt: -amt } });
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

    await db.collection('admin_logs').insertOne({
      action: 'bot_trading_cycle', adminEmail: 'system', timestamp: now,
      subscriberCount: activeSubscribers.length, ...summary,
    }).catch(() => {});

    return res.status(200).json({ success: true, subscriberCount: activeSubscribers.length, ...summary });

  } catch (e) {
    console.error('[bot-trader]', e.message);
    return res.status(500).json({ error: e.message });
  }
}
