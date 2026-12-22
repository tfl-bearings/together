import { connectToDatabase } from '../../../lib/mongodb';
import { getFreshExecutionPrice, applySpread, spreadPercentFor } from '../../../lib/prices';
import { getConfig } from '../../../lib/platformConfig';
import { isForex, amountToLots, lotSizeToMargin } from '../../../lib/forexSpecs';
import { loadGateConfig, platformGate, userGate, lotGate, exposureGate } from '../../../lib/tradingGates';
import { spendFreeMargin } from '../../../lib/accountMargin';
import { inTransaction } from '../../../lib/txn';

// Checks all pending orders and triggers them when their price condition is met.
// A triggered order executes as a market trade under the same rules as
// open-trade.js: platform/symbol halts, account freeze/ban, size and lot limits,
// exposure caps, the daily trade limit and Exness-style free margin. Conditions
// on the platform's side (halts, buffer, symbol cap, daily limit, unpriced
// positions) postpone the fill; problems with the order or account fail it.
//
// Crash safety: a fill's free-margin check, margin debit, trade insert and the
// order's 'triggered' status commit in one transaction, so a run that dies at
// any point either filled the order completely or left no trace. An order left
// 'executing' by a dead run simply goes back to 'pending'. Orders stuck by the
// pre-transaction version after it had already taken margin (balanceDebited)
// are refunded exactly once.
//
// Schedule: "*/2 * * * *" (UTC). Run by an external scheduler, not vercel.json: Vercel
// Hobby only allows daily crons. See SCHEDULED-JOBS.md in the repo root.

const CRON_SECRET = process.env.CRON_SECRET || '';
const STUCK_THRESHOLD_MS = 5 * 60 * 1000; // 5 minutes

function shouldTrigger(orderType, triggerPrice, executablePrice) {
  switch (orderType) {
    case 'buy_stop':   return executablePrice >= triggerPrice;
    case 'sell_stop':  return executablePrice <= triggerPrice;
    case 'buy_limit':  return executablePrice <= triggerPrice;
    case 'sell_limit': return executablePrice >= triggerPrice;
    default: return false;
  }
}

async function recoverStuckOrders(db) {
  const cutoff = new Date(Date.now() - STUCK_THRESHOLD_MS);
  const orders = db.collection('pending_orders');
  const stuck = await orders.find({ status: 'executing', claimedAt: { $lt: cutoff } }).toArray();

  let recovered = 0;
  for (const order of stuck) {
    const stillStuck = { _id: order._id, status: 'executing', claimedAt: { $lt: cutoff } };
    const existingTrade = await db.collection('trades').findOne({ viaPendingOrder: order._id });
    if (existingTrade) {
      // Pre-transaction version: the trade was created but the order never finalised.
      const r = await orders.updateOne(stillStuck, { $set: {
        status: 'triggered', triggeredAt: order.claimedAt, resultTradeId: existingTrade._id,
        executionPrice: existingTrade.entryPrice, updatedAt: new Date(), recoveredAt: new Date(),
      } });
      if (r.modifiedCount === 1) recovered++;
      continue;
    }

    if (order.balanceDebited) {
      // Pre-transaction version took margin but created no trade: refund it,
      // atomically with clearing the flag, so it can only ever be paid back once.
      const margin = order.debitedMargin || order.amount || 0;
      await inTransaction(async (session) => {
        const flip = await orders.updateOne({ ...stillStuck, balanceDebited: true }, { $set: { balanceDebited: false, refundedAt: new Date() } }, { session });
        if (flip.modifiedCount === 1 && margin > 0) {
          await db.collection('users').updateOne(
            { walletAddress: order.walletAddress },
            { $inc: { balanceUsdt: margin }, $set: { updatedAt: new Date() } },
            { session }
          );
        }
      });
    }

    const reset = await orders.updateOne(stillStuck, {
      $set: { status: 'pending', updatedAt: new Date(), recoveredAt: new Date() },
      $unset: { claimedAt: '', debitedMargin: '' },
    });
    if (reset.modifiedCount === 1) recovered++;
    console.log(`[check-pending-orders] recovered stuck order ${order._id} (trade ${existingTrade ? 'existed' : 'missing'})`);
  }
  return recovered;
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const authHeader = req.headers['authorization'];
  if (CRON_SECRET && authHeader !== `Bearer ${CRON_SECRET}`) return res.status(401).json({ error: 'Unauthorized' });

  const { db } = await connectToDatabase();
  const orders = db.collection('pending_orders');
  let triggered = 0, failed = 0, recovered = 0, deferred = 0;

  try {
    recovered = await recoverStuckOrders(db);

    const limits = await getConfig(db, [
      'spread_percent', 'lot_spread_percent', 'gold_spread_usd', 'max_leverage', 'min_trade_usdt', 'max_trade_usdt',
      'max_symbol_exposure_usdt', 'max_user_exposure_usdt', 'lot_equity_ratio', 'max_trades_per_day',
    ]);
    const gateCfg = await loadGateConfig(db);

    const pendingOrders = await orders.find({ status: 'pending' }).toArray();
    if (pendingOrders.length === 0) {
      return res.status(200).json({ success: true, triggered: 0, failed: 0, recovered, deferred: 0 });
    }

    const priceCache = {};
    const getPrice = async (symbol) => {
      if (!(symbol in priceCache)) priceCache[symbol] = await getFreshExecutionPrice(db, symbol);
      return priceCache[symbol];
    };
    const nowTs = new Date();
    const dayStart = new Date(Date.UTC(nowTs.getUTCFullYear(), nowTs.getUTCMonth(), nowTs.getUTCDate()));

    for (const order of pendingOrders) {
      const marketPrice = await getPrice(order.symbol);
      if (!marketPrice) continue;

      // Buy orders trigger and fill on the ask, sell orders on the bid, so a limit
      // order can never fill worse than its limit price.
      const spread = spreadPercentFor(order.symbol, limits, marketPrice);
      const entryPrice = applySpread(marketPrice, order.direction, spread);
      if (!shouldTrigger(order.orderType, order.triggerPrice, entryPrice)) continue;

      // A platform or symbol halt only postpones the order; it stays pending.
      if (platformGate(gateCfg, order.symbol)) { deferred++; continue; }

      // Same daily limit as market orders (manual opens per UTC day); reaching
      // it postpones the fill rather than letting pending orders bypass it.
      if (limits.max_trades_per_day > 0) {
        const openedToday = await db.collection('trades').countDocuments({
          walletAddress: order.walletAddress, botManaged: { $ne: true }, openedAt: { $gte: dayStart },
        });
        if (openedToday >= limits.max_trades_per_day) { deferred++; continue; }
      }

      // Claim the order atomically — prevents double-execution across concurrent cron runs
      const now = new Date();
      const claim = await orders.updateOne(
        { _id: order._id, status: 'pending' },
        { $set: { status: 'executing', claimedAt: now, updatedAt: now } }
      );
      if (claim.modifiedCount !== 1) continue;

      const fail = async (reason, status = 'failed') => {
        await orders.updateOne({ _id: order._id, status: 'executing' }, { $set: { status, failReason: reason, updatedAt: new Date() } });
        failed++;
      };
      const postpone = async () => {
        await orders.updateOne({ _id: order._id, status: 'executing' }, { $set: { status: 'pending', updatedAt: new Date() }, $unset: { claimedAt: '' } });
        deferred++;
      };

      const forexPair = isForex(order.symbol);
      const margin = order.amount;
      if (!(margin > 0)) { await fail('Order has no trade amount (old order format). Please place it again.'); continue; }
      const lotSize = forexPair ? amountToLots(margin) : null;
      if (forexPair && order.lots && order.lots !== lotSize) { await fail(`Stored lot size ${order.lots} does not match the order amount. Please place it again.`); continue; }
      // Gold/forex minimum is the instrument's 0.01 lot (lotGate); min_trade_usdt is for the rest.
      if (!forexPair && margin < limits.min_trade_usdt) { await fail(`Below the minimum trade of $${limits.min_trade_usdt} USDT`); continue; }
      if (margin > limits.max_trade_usdt) { await fail(`Above the maximum trade of $${limits.max_trade_usdt} USDT per order`); continue; }
      const lotBlocked = forexPair && lotGate(order.symbol, lotSize);
      if (lotBlocked) { await fail(lotBlocked.error); continue; }

      const user = await db.collection('users').findOne({ walletAddress: order.walletAddress });
      const userBlocked = userGate(user);
      if (userBlocked) { await fail(userBlocked.error, 'cancelled'); continue; }

      const effectiveLeverage = Math.min(order.leverage || 1, limits.max_leverage);
      const totalExposure = margin * effectiveLeverage;
      const overExposed = await exposureGate(db, {
        symbol: order.symbol, walletAddress: order.walletAddress, addExposure: totalExposure,
        maxSymbol: limits.max_symbol_exposure_usdt, maxUser: limits.max_user_exposure_usdt, minBufferPercent: gateCfg.min_buffer_percent,
      });
      if (overExposed) {
        // Symbol cap / buffer are platform-side and may clear; the user's own cap fails the order.
        if (overExposed.status === 503) await postpone(); else await fail(overExposed.error);
        continue;
      }

      const trade = {
        walletAddress: order.walletAddress,
        symbol: order.symbol,
        direction: order.direction,
        amount: margin,
        lots: lotSize || undefined,
        leverage: effectiveLeverage,
        exposure: totalExposure,
        notional: forexPair ? lotSizeToMargin(order.symbol, lotSize, marketPrice, 1) : totalExposure,
        entryPrice,
        marketPriceAtEntry: marketPrice,
        spreadPercent: spread,
        executionVenue: 'internal_book',
        exchangeOrderId: null,
        viaAiSignal: false,
        viaPendingOrder: order._id,
        stopLoss: order.stopLoss || null,
        takeProfit: order.takeProfit || null,
        status: 'open',
        pnl: 0,
        openedAt: new Date(),
        updatedAt: new Date(),
      };

      let spent;
      try {
        spent = await spendFreeMargin(db, {
          walletAddress: order.walletAddress, amount: margin,
          check: (session, { equity }) => {
            if (!forexPair || !(limits.lot_equity_ratio > 0)) return null;
            const maxLots = Math.floor(equity / limits.lot_equity_ratio) / 100;
            return lotSize > maxLots ? { error: `Lot size ${lotSize} exceeds your max of ${maxLots.toFixed(2)} lots at fill time` } : null;
          },
          after: async (session) => {
            const { insertedId } = await db.collection('trades').insertOne(trade, { session });
            const done = await orders.updateOne(
              { _id: order._id, status: 'executing' },
              { $set: { status: 'triggered', triggeredAt: new Date(), resultTradeId: insertedId, executionPrice: entryPrice, updatedAt: new Date() } },
              { session }
            );
            // Recovered by another run meanwhile: abort, so nothing is debited or inserted.
            if (done.modifiedCount !== 1) throw new Error('ORDER_NOT_EXECUTING');
            return insertedId;
          },
        });
      } catch (e) {
        if (e.message === 'ORDER_NOT_EXECUTING') continue;
        throw e;
      }

      if (!spent.ok) {
        if (spent.reason === 'unpriced') { await postpone(); continue; }
        await fail(spent.reason === 'insufficient' ? 'Insufficient free margin' : (spent.error || 'Account not found'));
        continue;
      }
      triggered++;
    }

    return res.status(200).json({ success: true, triggered, failed, recovered, deferred });

  } catch (e) {
    console.error('[check-pending-orders]', e.message);
    return res.status(500).json({ error: e.message });
  }
}
