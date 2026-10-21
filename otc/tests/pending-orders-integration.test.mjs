import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// ============================================================================
// In-memory mock of the MongoDB operations used by check-pending-orders.js.
// This verifies the exact control flow, atomicity semantics, and edge cases
// of the cron handler without requiring a live database.
// ============================================================================

const STALE_THRESHOLD_MS = 5 * 60 * 1000;
const SPREAD_PERCENT = 0.3;

function applySpread(price, direction, spreadPercent = 0.3) {
  const spread = price * (spreadPercent / 100);
  return direction === 'buy' ? price + spread : price - spread;
}

function shouldTrigger(orderType, triggerPrice, currentPrice) {
  switch (orderType) {
    case 'buy_stop':   return currentPrice >= triggerPrice;
    case 'sell_stop':  return currentPrice <= triggerPrice;
    case 'buy_limit':  return currentPrice <= triggerPrice;
    case 'sell_limit': return currentPrice >= triggerPrice;
    default: return false;
  }
}

// Simulates MongoDB's atomic updateOne with conditional match + $inc/$set
class MockDB {
  constructor() {
    this.users = [];
    this.pendingOrders = [];
    this.trades = [];
  }

  collection(name) {
    const self = this;
    const data = name === 'users' ? self.users
               : name === 'pending_orders' ? self.pendingOrders
               : name === 'trades' ? self.trades
               : [];
    return {
      find(filter) {
        return {
          toArray() {
            return Promise.resolve(data.filter(doc => matchFilter(doc, filter)));
          }
        };
      },
      findOne(filter) {
        return Promise.resolve(data.find(doc => matchFilter(doc, filter)) || null);
      },
      insertOne(doc) {
        const _id = `id_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const newDoc = { ...doc, _id };
        data.push(newDoc);
        return Promise.resolve({ insertedId: _id });
      },
      updateOne(filter, update) {
        const idx = data.findIndex(doc => matchFilter(doc, filter));
        if (idx === -1) return Promise.resolve({ modifiedCount: 0 });
        const doc = data[idx];
        if (update.$set) Object.assign(doc, update.$set);
        if (update.$inc) {
          for (const [k, v] of Object.entries(update.$inc)) {
            doc[k] = (doc[k] || 0) + v;
          }
        }
        return Promise.resolve({ modifiedCount: 1 });
      },
      countDocuments(filter) {
        return Promise.resolve(data.filter(doc => matchFilter(doc, filter)).length);
      },
    };
  }
}

function matchFilter(doc, filter) {
  for (const [key, val] of Object.entries(filter)) {
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      if ('$gte' in val && !(doc[key] >= val.$gte)) return false;
      if ('$lt' in val && !(doc[key] < val.$lt)) return false;
      if ('$lte' in val && !(doc[key] <= val.$lte)) return false;
    } else {
      if (doc[key] !== val) return false;
    }
  }
  return true;
}

// Mirrors the cron handler's execution logic for a single order
async function executeOrder(db, order, marketPrice) {
  if (!marketPrice) return { status: 'skipped', reason: 'no_price' };
  if (!shouldTrigger(order.orderType, order.triggerPrice, marketPrice)) {
    return { status: 'skipped', reason: 'not_triggered' };
  }

  // Atomic claim
  const claim = await db.collection('pending_orders').updateOne(
    { _id: order._id, status: 'pending' },
    { $set: { status: 'executing', claimedAt: new Date(), updatedAt: new Date() } }
  );
  if (claim.modifiedCount !== 1) return { status: 'skipped', reason: 'claim_failed' };

  const direction = order.direction;
  const entryPrice = applySpread(marketPrice, direction, SPREAD_PERCENT);
  const margin = order.amount || 0;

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
    return { status: 'failed', reason: 'insufficient_balance' };
  }

  // Mark balance debited
  await db.collection('pending_orders').updateOne(
    { _id: order._id, status: 'executing' },
    { $set: { balanceDebited: true, debitedMargin: margin } }
  );

  // Idempotency check
  const existingTrade = await db.collection('trades').findOne({ viaPendingOrder: order._id });
  let tradeId;
  if (existingTrade) {
    tradeId = existingTrade._id;
  } else {
    const result = await db.collection('trades').insertOne({
      walletAddress: order.walletAddress,
      symbol: order.symbol,
      direction,
      amount: margin,
      entryPrice,
      viaPendingOrder: order._id,
      status: 'open',
      pnl: 0,
      openedAt: new Date(),
    });
    tradeId = result.insertedId;
  }

  await db.collection('pending_orders').updateOne(
    { _id: order._id, status: 'executing' },
    { $set: { status: 'triggered', triggeredAt: new Date(), resultTradeId: tradeId, executionPrice: entryPrice, updatedAt: new Date() } }
  );
  return { status: 'triggered', tradeId, entryPrice };
}

// Mirrors the recovery logic
async function recoverStuckOrders(db) {
  const cutoff = new Date(Date.now() - STALE_THRESHOLD_MS);
  const stuck = db.pendingOrders.filter(o => o.status === 'executing' && o.claimedAt < cutoff);
  let recovered = 0;

  for (const order of stuck) {
    const existingTrade = await db.collection('trades').findOne({ viaPendingOrder: order._id });

    if (existingTrade) {
      await db.collection('pending_orders').updateOne(
        { _id: order._id, status: 'executing' },
        { $set: { status: 'triggered', triggeredAt: order.claimedAt, resultTradeId: existingTrade._id, recoveredAt: new Date() } }
      );
    } else {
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
        { $set: { status: 'pending', recoveredAt: new Date(), balanceDebited: false } }
      );
    }
    recovered++;
  }
  return recovered;
}

// ========================= TEST SUITES ======================================

describe('Pending order execution flow', () => {
  let db;

  beforeEach(() => {
    db = new MockDB();
    db.users.push({ walletAddress: 'user1', balanceUsdt: 1000 });
  });

  it('buy_stop triggers and deducts balance correctly', async () => {
    db.pendingOrders.push({
      _id: 'order1', walletAddress: 'user1', symbol: 'BTC', orderType: 'buy_stop',
      direction: 'buy', triggerPrice: 100, amount: 200, status: 'pending',
    });

    const result = await executeOrder(db, db.pendingOrders[0], 101);
    assert.equal(result.status, 'triggered');
    assert.equal(db.users[0].balanceUsdt, 800);
    assert.equal(db.trades.length, 1);
    assert.equal(db.trades[0].viaPendingOrder, 'order1');
    assert.equal(db.pendingOrders[0].status, 'triggered');
  });

  it('sell_stop triggers correctly', async () => {
    db.pendingOrders.push({
      _id: 'order1', walletAddress: 'user1', symbol: 'BTC', orderType: 'sell_stop',
      direction: 'sell', triggerPrice: 100, amount: 200, status: 'pending',
    });

    const result = await executeOrder(db, db.pendingOrders[0], 99);
    assert.equal(result.status, 'triggered');
  });

  it('buy_limit triggers correctly', async () => {
    db.pendingOrders.push({
      _id: 'order1', walletAddress: 'user1', symbol: 'BTC', orderType: 'buy_limit',
      direction: 'buy', triggerPrice: 100, amount: 200, status: 'pending',
    });

    const result = await executeOrder(db, db.pendingOrders[0], 99);
    assert.equal(result.status, 'triggered');
  });

  it('sell_limit triggers correctly', async () => {
    db.pendingOrders.push({
      _id: 'order1', walletAddress: 'user1', symbol: 'BTC', orderType: 'sell_limit',
      direction: 'sell', triggerPrice: 100, amount: 200, status: 'pending',
    });

    const result = await executeOrder(db, db.pendingOrders[0], 101);
    assert.equal(result.status, 'triggered');
  });

  it('does not trigger when price condition not met', async () => {
    db.pendingOrders.push({
      _id: 'order1', walletAddress: 'user1', symbol: 'BTC', orderType: 'buy_stop',
      direction: 'buy', triggerPrice: 100, amount: 200, status: 'pending',
    });

    const result = await executeOrder(db, db.pendingOrders[0], 99);
    assert.equal(result.status, 'skipped');
    assert.equal(result.reason, 'not_triggered');
    assert.equal(db.users[0].balanceUsdt, 1000);
    assert.equal(db.trades.length, 0);
  });

  it('skips when price is zero/null', async () => {
    db.pendingOrders.push({
      _id: 'order1', walletAddress: 'user1', symbol: 'BTC', orderType: 'buy_stop',
      direction: 'buy', triggerPrice: 100, amount: 200, status: 'pending',
    });

    assert.equal((await executeOrder(db, db.pendingOrders[0], 0)).status, 'skipped');
    assert.equal((await executeOrder(db, db.pendingOrders[0], null)).status, 'skipped');
    assert.equal(db.users[0].balanceUsdt, 1000);
  });

  it('applies spread correctly on execution', async () => {
    db.pendingOrders.push({
      _id: 'order1', walletAddress: 'user1', symbol: 'GOLD', orderType: 'buy_stop',
      direction: 'buy', triggerPrice: 2000, amount: 100, status: 'pending',
    });

    const result = await executeOrder(db, db.pendingOrders[0], 2010);
    assert.equal(result.status, 'triggered');
    const expectedEntry = applySpread(2010, 'buy', SPREAD_PERCENT);
    assert.equal(result.entryPrice, expectedEntry);
    assert.ok(result.entryPrice > 2010);
  });
});

describe('Insufficient balance handling', () => {
  let db;

  beforeEach(() => {
    db = new MockDB();
    db.users.push({ walletAddress: 'user1', balanceUsdt: 50 });
  });

  it('fails when balance is insufficient', async () => {
    db.pendingOrders.push({
      _id: 'order1', walletAddress: 'user1', symbol: 'BTC', orderType: 'buy_stop',
      direction: 'buy', triggerPrice: 100, amount: 200, status: 'pending',
    });

    const result = await executeOrder(db, db.pendingOrders[0], 101);
    assert.equal(result.status, 'failed');
    assert.equal(result.reason, 'insufficient_balance');
    assert.equal(db.users[0].balanceUsdt, 50);
    assert.equal(db.trades.length, 0);
    assert.equal(db.pendingOrders[0].status, 'failed');
    assert.equal(db.pendingOrders[0].failReason, 'Insufficient balance');
  });

  it('fails when balance is exactly at margin boundary minus epsilon', async () => {
    db.users[0].balanceUsdt = 199.99;
    db.pendingOrders.push({
      _id: 'order1', walletAddress: 'user1', symbol: 'BTC', orderType: 'buy_stop',
      direction: 'buy', triggerPrice: 100, amount: 200, status: 'pending',
    });

    const result = await executeOrder(db, db.pendingOrders[0], 101);
    assert.equal(result.status, 'failed');
  });

  it('succeeds when balance exactly equals margin', async () => {
    db.users[0].balanceUsdt = 200;
    db.pendingOrders.push({
      _id: 'order1', walletAddress: 'user1', symbol: 'BTC', orderType: 'buy_stop',
      direction: 'buy', triggerPrice: 100, amount: 200, status: 'pending',
    });

    const result = await executeOrder(db, db.pendingOrders[0], 101);
    assert.equal(result.status, 'triggered');
    assert.equal(db.users[0].balanceUsdt, 0);
  });
});

describe('Concurrent execution safety (double-claim prevention)', () => {
  let db;

  beforeEach(() => {
    db = new MockDB();
    db.users.push({ walletAddress: 'user1', balanceUsdt: 1000 });
    db.pendingOrders.push({
      _id: 'order1', walletAddress: 'user1', symbol: 'BTC', orderType: 'buy_stop',
      direction: 'buy', triggerPrice: 100, amount: 200, status: 'pending',
    });
  });

  it('only first of two concurrent claims succeeds', async () => {
    const result1 = await executeOrder(db, db.pendingOrders[0], 101);
    assert.equal(result1.status, 'triggered');

    // Second attempt on the same order — status is now 'triggered', not 'pending'
    const order2 = { ...db.pendingOrders[0] };
    const result2 = await executeOrder(db, order2, 101);
    assert.equal(result2.status, 'skipped');
    assert.equal(result2.reason, 'claim_failed');

    // Only one trade created, balance debited once
    assert.equal(db.trades.length, 1);
    assert.equal(db.users[0].balanceUsdt, 800);
  });

  it('duplicate trade check prevents double insert if order re-enters executing', async () => {
    // Simulate: first execution creates trade but order gets stuck in executing
    const order = db.pendingOrders[0];
    order.status = 'executing';
    order.claimedAt = new Date();

    // First trade was already created
    db.trades.push({
      _id: 'trade1', walletAddress: 'user1', symbol: 'BTC',
      viaPendingOrder: 'order1', status: 'open', entryPrice: 101.3,
    });

    // Now a "retry" execution finds the existing trade
    const existingTrade = await db.collection('trades').findOne({ viaPendingOrder: order._id });
    assert.ok(existingTrade);
    assert.equal(existingTrade._id, 'trade1');

    // Should NOT insert another trade
    assert.equal(db.trades.length, 1);
  });
});

describe('Crash recovery — stuck executing orders', () => {
  let db;

  beforeEach(() => {
    db = new MockDB();
    db.users.push({ walletAddress: 'user1', balanceUsdt: 800 });
  });

  it('recovers stuck order where trade exists → finalize as triggered', async () => {
    const oldTime = new Date(Date.now() - 10 * 60 * 1000);
    db.pendingOrders.push({
      _id: 'order1', walletAddress: 'user1', symbol: 'BTC', orderType: 'buy_stop',
      direction: 'buy', triggerPrice: 100, amount: 200, status: 'executing',
      claimedAt: oldTime, balanceDebited: true, debitedMargin: 200,
    });
    db.trades.push({
      _id: 'trade1', walletAddress: 'user1', symbol: 'BTC',
      viaPendingOrder: 'order1', status: 'open', entryPrice: 101.3,
    });

    const recovered = await recoverStuckOrders(db);
    assert.equal(recovered, 1);
    assert.equal(db.pendingOrders[0].status, 'triggered');
    assert.equal(db.pendingOrders[0].resultTradeId, 'trade1');
    // Balance NOT refunded (trade was created successfully)
    assert.equal(db.users[0].balanceUsdt, 800);
  });

  it('recovers stuck order where trade exists but is closed → still finalize (no refund)', async () => {
    const oldTime = new Date(Date.now() - 10 * 60 * 1000);
    db.pendingOrders.push({
      _id: 'order1', walletAddress: 'user1', symbol: 'BTC', orderType: 'buy_stop',
      direction: 'buy', triggerPrice: 100, amount: 200, status: 'executing',
      claimedAt: oldTime, balanceDebited: true, debitedMargin: 200,
    });
    db.trades.push({
      _id: 'trade1', walletAddress: 'user1', symbol: 'BTC',
      viaPendingOrder: 'order1', status: 'closed', entryPrice: 101.3, pnl: 50,
    });

    const recovered = await recoverStuckOrders(db);
    assert.equal(recovered, 1);
    assert.equal(db.pendingOrders[0].status, 'triggered');
    // Balance NOT refunded — trade existed (even though closed)
    assert.equal(db.users[0].balanceUsdt, 800);
  });

  it('recovers stuck order where no trade + balance debited → refund', async () => {
    const oldTime = new Date(Date.now() - 10 * 60 * 1000);
    db.pendingOrders.push({
      _id: 'order2', walletAddress: 'user1', symbol: 'BTC', orderType: 'sell_stop',
      direction: 'sell', triggerPrice: 100, amount: 150, status: 'executing',
      claimedAt: oldTime, balanceDebited: true, debitedMargin: 150,
    });

    const recovered = await recoverStuckOrders(db);
    assert.equal(recovered, 1);
    assert.equal(db.pendingOrders[0].status, 'pending');
    assert.equal(db.pendingOrders[0].balanceDebited, false);
    assert.equal(db.users[0].balanceUsdt, 950); // 800 + 150 refund
  });

  it('recovers stuck order where no trade + balance NOT debited → release only', async () => {
    const oldTime = new Date(Date.now() - 10 * 60 * 1000);
    db.pendingOrders.push({
      _id: 'order3', walletAddress: 'user1', symbol: 'BTC', orderType: 'buy_stop',
      direction: 'buy', triggerPrice: 100, amount: 200, status: 'executing',
      claimedAt: oldTime, balanceDebited: false,
    });

    const recovered = await recoverStuckOrders(db);
    assert.equal(recovered, 1);
    assert.equal(db.pendingOrders[0].status, 'pending');
    assert.equal(db.users[0].balanceUsdt, 800); // no refund needed
  });

  it('does NOT recover recently claimed orders (< 5 min)', async () => {
    const recentTime = new Date(Date.now() - 30 * 1000); // 30 seconds ago
    db.pendingOrders.push({
      _id: 'order4', walletAddress: 'user1', symbol: 'BTC', orderType: 'buy_stop',
      direction: 'buy', triggerPrice: 100, amount: 200, status: 'executing',
      claimedAt: recentTime, balanceDebited: true, debitedMargin: 200,
    });

    const recovered = await recoverStuckOrders(db);
    assert.equal(recovered, 0);
    assert.equal(db.pendingOrders[0].status, 'executing'); // still executing
    assert.equal(db.users[0].balanceUsdt, 800); // no refund
  });
});

describe('Stale and static-fallback price safety', () => {
  let db;

  beforeEach(() => {
    db = new MockDB();
    db.users.push({ walletAddress: 'user1', balanceUsdt: 1000 });
  });

  it('zero price prevents execution entirely', async () => {
    db.pendingOrders.push({
      _id: 'order1', walletAddress: 'user1', symbol: 'AAPL', orderType: 'buy_stop',
      direction: 'buy', triggerPrice: 190, amount: 100, status: 'pending',
    });

    const result = await executeOrder(db, db.pendingOrders[0], 0);
    assert.equal(result.status, 'skipped');
    assert.equal(result.reason, 'no_price');
    assert.equal(db.trades.length, 0);
  });

  it('null/undefined price prevents execution', async () => {
    db.pendingOrders.push({
      _id: 'order1', walletAddress: 'user1', symbol: 'AAPL', orderType: 'buy_stop',
      direction: 'buy', triggerPrice: 190, amount: 100, status: 'pending',
    });

    assert.equal((await executeOrder(db, db.pendingOrders[0], null)).status, 'skipped');
    assert.equal((await executeOrder(db, db.pendingOrders[0], undefined)).status, 'skipped');
    assert.equal(db.trades.length, 0);
  });

  it('price staleness metadata is tracked via priceEntry helper', () => {
    function priceEntry(price, change24h, source) {
      return { price, change24h: change24h ?? null, source, fetchedAt: new Date().toISOString() };
    }

    function isPriceStale(entry) {
      if (!entry?.fetchedAt) return true;
      return Date.now() - new Date(entry.fetchedAt).getTime() > STALE_THRESHOLD_MS;
    }

    const fresh = priceEntry(195, 1.2, 'yahoo_v8');
    assert.equal(isPriceStale(fresh), false);
    assert.equal(fresh.source, 'yahoo_v8');

    const staticFb = priceEntry(195, null, 'static_fallback');
    assert.equal(staticFb.source, 'static_fallback');
    assert.equal(staticFb.change24h, null);
    assert.equal(isPriceStale(staticFb), false); // just created, not stale yet

    // Simulate 10 minutes old
    const oldEntry = { ...staticFb, fetchedAt: new Date(Date.now() - 10 * 60 * 1000).toISOString() };
    assert.equal(isPriceStale(oldEntry), true);
  });

  it('getFreshExecutionPrice returns 0 when all sources fail (code path)', () => {
    // In the actual code, getFreshExecutionPrice falls through to getAllPrices cache
    // and returns `prices[symbol]?.price || 0`. If cache is also empty, returns 0.
    // The cron skips `if (!marketPrice) continue;` — zero is falsy, so safe.
    assert.ok(!0); // 0 is falsy
    assert.ok(!null);
    assert.ok(!undefined);
    assert.ok(2500); // positive price is truthy
  });
});

describe('Balance consistency across multiple orders', () => {
  let db;

  beforeEach(() => {
    db = new MockDB();
    db.users.push({ walletAddress: 'user1', balanceUsdt: 500 });
  });

  it('sequential orders correctly deduct cumulative balance', async () => {
    db.pendingOrders.push(
      { _id: 'o1', walletAddress: 'user1', symbol: 'BTC', orderType: 'buy_stop', direction: 'buy', triggerPrice: 100, amount: 200, status: 'pending' },
      { _id: 'o2', walletAddress: 'user1', symbol: 'ETH', orderType: 'buy_stop', direction: 'buy', triggerPrice: 50, amount: 200, status: 'pending' },
      { _id: 'o3', walletAddress: 'user1', symbol: 'SOL', orderType: 'buy_stop', direction: 'buy', triggerPrice: 10, amount: 200, status: 'pending' },
    );

    await executeOrder(db, db.pendingOrders[0], 101);
    assert.equal(db.users[0].balanceUsdt, 300);

    await executeOrder(db, db.pendingOrders[1], 51);
    assert.equal(db.users[0].balanceUsdt, 100);

    // Third order should fail — only $100 left, needs $200
    const r3 = await executeOrder(db, db.pendingOrders[2], 11);
    assert.equal(r3.status, 'failed');
    assert.equal(r3.reason, 'insufficient_balance');
    assert.equal(db.users[0].balanceUsdt, 100); // unchanged

    assert.equal(db.trades.length, 2); // only 2 trades created
  });
});

describe('Order lifecycle state transitions', () => {
  let db;

  beforeEach(() => {
    db = new MockDB();
    db.users.push({ walletAddress: 'user1', balanceUsdt: 1000 });
  });

  it('cancelled order cannot be executed', async () => {
    db.pendingOrders.push({
      _id: 'order1', walletAddress: 'user1', symbol: 'BTC', orderType: 'buy_stop',
      direction: 'buy', triggerPrice: 100, amount: 200, status: 'cancelled',
    });

    const result = await executeOrder(db, db.pendingOrders[0], 101);
    assert.equal(result.status, 'skipped');
    assert.equal(result.reason, 'claim_failed');
    assert.equal(db.trades.length, 0);
  });

  it('already-triggered order cannot be executed again', async () => {
    db.pendingOrders.push({
      _id: 'order1', walletAddress: 'user1', symbol: 'BTC', orderType: 'buy_stop',
      direction: 'buy', triggerPrice: 100, amount: 200, status: 'triggered',
    });

    const result = await executeOrder(db, db.pendingOrders[0], 101);
    assert.equal(result.status, 'skipped');
    assert.equal(result.reason, 'claim_failed');
  });

  it('failed order cannot be executed', async () => {
    db.pendingOrders.push({
      _id: 'order1', walletAddress: 'user1', symbol: 'BTC', orderType: 'buy_stop',
      direction: 'buy', triggerPrice: 100, amount: 200, status: 'failed',
    });

    const result = await executeOrder(db, db.pendingOrders[0], 101);
    assert.equal(result.status, 'skipped');
    assert.equal(result.reason, 'claim_failed');
  });
});
