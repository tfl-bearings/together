import { connectToDatabase } from '../../../lib/mongodb';
import { getFreshExecutionPrice, applySpread, ASSETS } from '../../../lib/prices';
import { getConfig } from '../../../lib/platformConfig';
import { isForex, amountToLots } from '../../../lib/forexSpecs';

// Checks all pending orders and triggers them when their price condition is met.
// When triggered, the order is executed as a market trade at the current price
// (with spread), following the same margin/balance logic as open-trade.js.
//
// vercel.json: { "path": "/api/cron/check-pending-orders", "schedule": "*/2 * * * *" }

const CRON_SECRET = process.env.CRON_SECRET || '';
const STUCK_THRESHOLD_MS = 5 * 60 * 1000; // 5 minutes

function shouldTrigger(orderType, triggerPrice, currentPrice) {
  switch (orderType) {
    case 'buy_stop':   return currentPrice >= triggerPrice;
    case 'sell_stop':  return currentPrice <= triggerPrice;
    case 'buy_limit':  return currentPrice <= triggerPrice;
    case 'sell_limit': return currentPrice >= triggerPrice;
    default: return false;
  }
}

async function recoverStuckOrders(db) {
  const cutoff = new Date(Date.now() - STUCK_THRESHOLD_MS);
  const stuck = await db.collection('pending_orders')
    .find({ status: 'executing', claimedAt: { $lt: cutoff } })
    .toArray();

  let recovered = 0;
  for (const order of stuck) {
    const existingTrade = await db.collection('trades').findOne({
      viaPendingOrder: order._id,
    });

    if (existingTrade) {
      // Trade was created before the crash — finalize the order
      await db.collection('pending_orders').updateOne(
        { _id: order._id, status: 'executing' },
        { $set: {
          status: 'triggered',
          triggeredAt: order.claimedAt,
          resultTradeId: existingTrade._id,
          executionPrice: existingTrade.entryPrice,
          updatedAt: new Date(),
          recoveredAt: new Date(),
        } }
      );
    } else {
      // No trade was created — check if balance was debited
      // Refund if debited, then release the order back to pending
      if (order.balanceDebited) {
        const margin = order.debitedMargin || order.estimatedMargin || 0;
        if (margin > 0) {
          await db.collection('users').updateOne(
            { walletAddress: order.walletAddress },
            { $inc: { balanceUsdt: margin }, $set: { updatedAt: new Date() } }
          );
        }
      }
      await db.collection('pending_orders').updateOne(
        { _id: order._id, status: 'executing' },
        { $set: { status: 'pending', updatedAt: new Date(), recoveredAt: new Date(), balanceDebited: false } }
      );
    }
    recovered++;
    console.log(`[check-pending-orders] recovered stuck order ${order._id} (trade ${existingTrade ? 'existed' : 'missing'})`);
  }
  return recovered;
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const authHeader = req.headers['authorization'];
  if (CRON_SECRET && authHeader !== `Bearer ${CRON_SECRET}`) return res.status(401).json({ error: 'Unauthorized' });

  const { db } = await connectToDatabase();
  let triggered = 0, failed = 0, recovered = 0;

  try {
    recovered = await recoverStuckOrders(db);

    const { spread_percent, max_leverage } = await getConfig(db, ['spread_percent', 'max_leverage']);

    const pendingOrders = await db.collection('pending_orders')
      .find({ status: 'pending' })
      .toArray();

    if (pendingOrders.length === 0) {
      return res.status(200).json({ success: true, triggered: 0, failed: 0, recovered });
    }

    const priceCache = {};
    const getPrice = async (symbol) => {
      if (!(symbol in priceCache)) priceCache[symbol] = await getFreshExecutionPrice(db, symbol);
      return priceCache[symbol];
    };

    for (const order of pendingOrders) {
      const marketPrice = await getPrice(order.symbol);
      if (!marketPrice) continue;

      if (!shouldTrigger(order.orderType, order.triggerPrice, marketPrice)) continue;

      // Claim the order atomically — prevents double-execution across concurrent cron runs
      const now = new Date();
      const claim = await db.collection('pending_orders').updateOne(
        { _id: order._id, status: 'pending' },
        { $set: { status: 'executing', claimedAt: now, updatedAt: now } }
      );
      if (claim.modifiedCount !== 1) continue;

      const direction = order.direction;
      const effectiveLeverage = Math.min(order.leverage || 1, max_leverage);
      const entryPrice = applySpread(marketPrice, direction, spread_percent);

      const forexPair = isForex(order.symbol);
      const margin = order.amount || order.estimatedMargin || 0;
      if (margin <= 0) {
        await db.collection('pending_orders').updateOne(
          { _id: order._id, status: 'executing' },
          { $set: { status: 'failed', failReason: 'Missing trade amount', updatedAt: new Date() } }
        );
        failed++;
        continue;
      }
      const totalExposure = margin * effectiveLeverage;
      const lotSize = forexPair ? amountToLots(margin) : (order.lots || null);

      // Atomic balance debit
      const debit = await db.collection('users').updateOne(
        { walletAddress: order.walletAddress, balanceUsdt: { $gte: margin } },
        { $inc: { balanceUsdt: -margin }, $set: { updatedAt: new Date() } }
      );

      if (debit.modifiedCount !== 1) {
        await db.collection('pending_orders').updateOne(
          { _id: order._id, status: 'executing' },
          { $set: { status: 'failed', failReason: 'Insufficient balance', updatedAt: new Date() } }
        );
        failed++;
        continue;
      }

      // Mark that balance was debited so recovery can refund if trade creation fails
      await db.collection('pending_orders').updateOne(
        { _id: order._id, status: 'executing' },
        { $set: { balanceDebited: true, debitedMargin: margin } }
      );

      const trade = {
        walletAddress: order.walletAddress,
        symbol: order.symbol,
        direction,
        amount: margin,
        lots: lotSize || undefined,
        leverage: effectiveLeverage,
        exposure: totalExposure,
        entryPrice,
        marketPriceAtEntry: marketPrice,
        spreadPercent: spread_percent,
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

      // Check for existing trade first (idempotency guard against partial retries)
      const existingTrade = await db.collection('trades').findOne({ viaPendingOrder: order._id });
      let tradeId;
      if (existingTrade) {
        tradeId = existingTrade._id;
      } else {
        const result = await db.collection('trades').insertOne(trade);
        tradeId = result.insertedId;
      }

      await db.collection('pending_orders').updateOne(
        { _id: order._id, status: 'executing' },
        {
          $set: {
            status: 'triggered',
            triggeredAt: new Date(),
            resultTradeId: tradeId,
            executionPrice: entryPrice,
            updatedAt: new Date(),
          },
        }
      );

      triggered++;
    }

    return res.status(200).json({ success: true, triggered, failed, recovered });

  } catch (e) {
    console.error('[check-pending-orders]', e.message);
    return res.status(500).json({ error: e.message });
  }
}
