import { connectToDatabase } from '../../../lib/mongodb';
import { getAllPrices, getFreshExecutionPrice, applySpread, calculatePnL } from '../../../lib/prices';
import { generateAllSignals } from '../../../lib/aiSignals';
import { getConfig } from '../../../lib/platformConfig';
import { closeInternalTrade } from '../../../lib/settleTrade';
import { spendFreeMargin } from '../../../lib/accountMargin';

// The auto-trading bot for subscribers. It acts on the same real momentum signal
// anyone can see on the signals endpoint, sized to a % of the user's balance,
// and executes on Bitway FX Markets's INTERNAL (OTC) dealing book — the same book the
// manual /trade page uses — settled at the live market price plus the standard
// spread. It does NOT place orders on any external exchange and needs no
// exchange API keys or exchange funding. Bitway FX Markets is the counterparty to
// these trades (disclosed on the AlgoBot page and in the Risk Disclaimer),
// exactly like every other internal-book trade on the platform.
//
// Demo accounts run the identical logic on simulated balances, kept in their own
// collection (demo_trades) and balance field (demoBalance) — they never touch
// real trades or real funds, and the two can't cross.
//
// Schedule: "*/30 * * * *" (UTC). Run by an external scheduler, not vercel.json: Vercel
// Hobby only allows daily crons. See SCHEDULED-JOBS.md in the repo root.
// Note: frequent cron schedules (<= 30 min) require a Vercel Pro plan.

const CRON_SECRET = process.env.CRON_SECRET || '';
const BOT_SYMBOLS = ['BTC', 'ETH', 'SOL', 'BNB', 'XRP']; // crypto with a live price feed
const MIN_TRADE_USDT = 10;

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const authHeader = req.headers['authorization'];
  if (CRON_SECRET && authHeader !== `Bearer ${CRON_SECRET}`) return res.status(401).json({ error: 'Unauthorized' });

  const { db } = await connectToDatabase();
  const now = new Date();
  const summary = { opened: 0, closed: 0, errors: 0, demoOpened: 0, demoClosed: 0, demoErrors: 0 };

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
    // Same spread the manual internal book charges — bot trades settle identically.
    const { spread_percent } = await getConfig(db, 'spread_percent');

    const prices = await getAllPrices(db); // 24h-change signal logic doesn't need sub-30s freshness
    const allSignals = await generateAllSignals(prices);
    const signalsBySymbol = {};
    for (const s of allSignals) signalsBySymbol[s.symbol] = s;

    // Execution price IS fresh — same reasoning as every other settlement path.
    const executionPriceCache = {};
    const getExecPrice = async (symbol) => {
      if (!(symbol in executionPriceCache)) executionPriceCache[symbol] = await getFreshExecutionPrice(db, symbol);
      return executionPriceCache[symbol];
    };

    // --- Real subscribers — internal book, funded from the user's balanceUsdt ---
    const activeSubscribers = await db.collection('users').find({
      aiSubscriptionActive: true,
      aiSubscriptionExpiresAt: { $gt: now },
      banned: { $ne: true },
      frozen: { $ne: true },
      tradingFrozen: { $ne: true },
      botRunning: true, // manual start/stop — subscribed alone is not enough to trade
    }).toArray();

    for (const user of activeSubscribers) {
      for (const symbol of BOT_SYMBOLS) {
        if (haltedSymbols.includes(symbol)) continue;

        const signal = signalsBySymbol[symbol];
        if (!signal || signal.direction === 'hold' || signal.confidence < confidenceThreshold) continue;

        const marketPrice = await getExecPrice(symbol);
        if (!marketPrice) continue;

        const existingTrade = await db.collection('trades').findOne({
          walletAddress: user.walletAddress, symbol, status: 'open', botManaged: true,
        });

        try {
          if (existingTrade && existingTrade.direction !== signal.direction) {
            // Signal flipped — close the bot's position on the internal book,
            // atomically (closeInternalTrade settles once, in one transaction).
            const closeDirection = existingTrade.direction === 'buy' ? 'sell' : 'buy';
            const exitPrice = applySpread(marketPrice, closeDirection, spread_percent);
            const pnl = calculatePnL(existingTrade, exitPrice);
            const r = await closeInternalTrade({
              db, collection: 'trades', trade: existingTrade, exitPrice, pnl, marketPrice,
              closeReason: 'bot_signal_flip', balanceField: 'balanceUsdt', now,
            });
            if (r.closed) summary.closed++;
          } else if (!existingTrade) {
            // No position yet and a real directional signal — size and open one.
            const balance = user.balanceUsdt || 0;
            const amt = Math.min(balance, Math.max(MIN_TRADE_USDT, balance * (positionSizePercent / 100)));
            if (amt < MIN_TRADE_USDT || amt > balance) continue;

            const entryPrice = applySpread(marketPrice, signal.direction, spread_percent);

            // Spent from free margin atomically with the trade insert, so the bot
            // can't overdraw a balance that changed since we read it or spend
            // cash that is covering open positions' floating loss.
            const spent = await spendFreeMargin(db, {
              walletAddress: user.walletAddress, amount: amt, prices,
              after: (session) => db.collection('trades').insertOne({
                walletAddress: user.walletAddress, symbol, direction: signal.direction,
                amount: amt, leverage: 1, exposure: amt, entryPrice, marketPriceAtEntry: marketPrice,
                spreadPercent: spread_percent, executionVenue: 'internal_book',
                viaAiSignal: false, botManaged: true, signalConfidence: signal.confidence, signalReason: signal.reason,
                status: 'open', pnl: 0, openedAt: now, updatedAt: now,
              }, { session }),
            });
            if (spent.ok) summary.opened++;
          }
          // else: existing position already matches the signal direction — leave it.
        } catch (e) {
          console.error(`[bot-trader] ${user.walletAddress} ${symbol}:`, e.message);
          summary.errors++;
        }
      }
    }

    // --- Demo accounts — identical logic, simulated at current market price,
    // in a separate collection (demo_trades) and balance (demoBalance). Never
    // touches real trades or real funds. ---
    const demoUsers = await db.collection('users').find({
      demoModeEnabled: true, demoBotEnabled: true, banned: { $ne: true },
    }).toArray();

    for (const user of demoUsers) {
      for (const symbol of BOT_SYMBOLS) {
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

            const r = await closeInternalTrade({
              db, collection: 'demo_trades', trade: existingDemo, exitPrice: marketPrice, pnl, marketPrice,
              closeReason: 'bot_signal_flip', balanceField: 'demoBalance', now,
            });
            if (r.closed) summary.demoClosed++;
          } else if (!existingDemo) {
            const balance = user.demoBalance || 0;
            const amt = Math.min(balance, Math.max(MIN_TRADE_USDT, balance * (positionSizePercent / 100)));
            if (amt < MIN_TRADE_USDT || amt > balance) continue;

            const spent = await spendFreeMargin(db, {
              walletAddress: user.walletAddress, amount: amt, prices,
              balanceField: 'demoBalance', collection: 'demo_trades',
              after: (session) => db.collection('demo_trades').insertOne({
                walletAddress: user.walletAddress, symbol, direction: signal.direction,
                amount: amt, leverage: 1, exposure: amt, entryPrice: marketPrice, marketPriceAtEntry: marketPrice,
                spreadPercent: 0, botManaged: true, signalConfidence: signal.confidence, signalReason: signal.reason,
                status: 'open', pnl: 0, openedAt: now, updatedAt: now,
              }, { session }),
            });
            if (spent.ok) summary.demoOpened++;
          }
        } catch (e) {
          console.error(`[bot-trader demo] ${user.walletAddress} ${symbol}:`, e.message);
          summary.demoErrors++;
        }
      }
    }

    await db.collection('admin_logs').insertOne({
      action: 'bot_trading_cycle', adminEmail: 'system', timestamp: now,
      subscriberCount: activeSubscribers.length, demoCount: demoUsers.length, ...summary,
    }).catch(() => {});

    return res.status(200).json({ success: true, demoCount: demoUsers.length, ...summary });

  } catch (e) {
    console.error('[bot-trader]', e.message);
    return res.status(500).json({ error: e.message });
  }
}
