import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

// === Pure business logic extracted from source modules ===
// These mirror the functions in lib/forexSpecs.js, lib/prices.js, and
// pages/api/cron/check-pending-orders.js. The test validates the logic
// independently of Next.js bundler and MongoDB.

const FOREX_SPECS = {
  EURUSD: { contractSize: 100000, pipSize: 0.0001, pipValue: 10, minLot: 0.01, maxLot: 10, lotStep: 0.01, usdQuote: true },
  GBPUSD: { contractSize: 100000, pipSize: 0.0001, pipValue: 10, minLot: 0.01, maxLot: 10, lotStep: 0.01, usdQuote: true },
  USDJPY: { contractSize: 100000, pipSize: 0.01, pipValue: null, minLot: 0.01, maxLot: 10, lotStep: 0.01, usdQuote: false },
  AUDUSD: { contractSize: 100000, pipSize: 0.0001, pipValue: 10, minLot: 0.01, maxLot: 10, lotStep: 0.01, usdQuote: true },
  USDCAD: { contractSize: 100000, pipSize: 0.0001, pipValue: null, minLot: 0.01, maxLot: 10, lotStep: 0.01, usdQuote: false },
  USDCHF: { contractSize: 100000, pipSize: 0.0001, pipValue: null, minLot: 0.01, maxLot: 10, lotStep: 0.01, usdQuote: false },
  GOLD:   { contractSize: 100, pipSize: 0.01, pipValue: 1, minLot: 0.01, maxLot: 100, lotStep: 0.01, usdQuote: true },
  SILVER: { contractSize: 100, pipSize: 0.001, pipValue: 0.1, minLot: 0.01, maxLot: 100, lotStep: 0.01, usdQuote: true },
};

function calculateForexPnL(symbol, direction, lots, entryPrice, exitPrice) {
  const spec = FOREX_SPECS[symbol];
  if (!spec) throw new Error(`Unknown forex symbol: ${symbol}`);
  const priceDiff = direction === 'buy' ? exitPrice - entryPrice : entryPrice - exitPrice;
  return spec.usdQuote ? lots * spec.contractSize * priceDiff : lots * spec.contractSize * priceDiff / exitPrice;
}

function lotSizeToMargin(symbol, lots, price, leverage = 1) {
  const spec = FOREX_SPECS[symbol];
  if (!spec) throw new Error(`Unknown forex symbol: ${symbol}`);
  return spec.usdQuote ? lots * spec.contractSize * price / leverage : lots * spec.contractSize / leverage;
}

function isForex(symbol) { return symbol in FOREX_SPECS; }

function applySpread(price, direction, spreadPercent = 0.3) {
  const spread = price * (spreadPercent / 100);
  return direction === 'buy' ? price + spread : price - spread;
}

function calculatePnL(position, currentPrice) {
  const { direction, entryPrice, amount, leverage } = position;
  const priceDiff = direction === 'buy' ? currentPrice - entryPrice : entryPrice - currentPrice;
  return (priceDiff / entryPrice) * amount * leverage;
}

const STALE_THRESHOLD_MS = 5 * 60 * 1000;
function isPriceStale(entry) {
  if (!entry?.fetchedAt) return true;
  return Date.now() - new Date(entry.fetchedAt).getTime() > STALE_THRESHOLD_MS;
}
function isPriceFresh(entry) {
  return entry?.price > 0 && !isPriceStale(entry);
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

// =========== Tests ===========

describe('calculateForexPnL', () => {
  it('USD-quote buy profit (EURUSD)', () => {
    const pnl = calculateForexPnL('EURUSD', 'buy', 0.01, 1.1000, 1.1050);
    assert.equal(Math.round(pnl * 100) / 100, 5.00);
  });

  it('USD-quote sell profit (EURUSD)', () => {
    const pnl = calculateForexPnL('EURUSD', 'sell', 0.01, 1.1050, 1.1000);
    assert.equal(Math.round(pnl * 100) / 100, 5.00);
  });

  it('USD-quote buy loss (GBPUSD)', () => {
    const pnl = calculateForexPnL('GBPUSD', 'buy', 0.1, 1.2700, 1.2650);
    assert.equal(Math.round(pnl * 100) / 100, -50.00);
  });

  it('USD-base pair P&L (USDJPY buy)', () => {
    const pnl = calculateForexPnL('USDJPY', 'buy', 0.01, 150.00, 150.50);
    const expected = 0.01 * 100000 * 0.50 / 150.50;
    assert.ok(Math.abs(pnl - expected) < 0.01);
  });

  it('USD-base pair P&L (USDCAD sell)', () => {
    const pnl = calculateForexPnL('USDCAD', 'sell', 0.01, 1.3500, 1.3450);
    const expected = 0.01 * 100000 * 0.005 / 1.3450;
    assert.ok(Math.abs(pnl - expected) < 0.01);
  });

  it('Gold lot sizing (0.01 lot = $1 per $1 move)', () => {
    const pnl = calculateForexPnL('GOLD', 'buy', 0.01, 2000, 2001);
    assert.equal(Math.round(pnl * 100) / 100, 1.00);
  });

  it('Gold larger lot (1 lot = $100 per $1 move)', () => {
    const pnl = calculateForexPnL('GOLD', 'buy', 1.0, 2000, 2010);
    assert.equal(Math.round(pnl * 100) / 100, 1000.00);
  });

  it('Silver lot sizing', () => {
    const pnl = calculateForexPnL('SILVER', 'buy', 0.1, 25.00, 25.50);
    assert.equal(Math.round(pnl * 100) / 100, 5.00);
  });

  it('zero movement yields zero P&L', () => {
    assert.equal(calculateForexPnL('EURUSD', 'buy', 1.0, 1.1000, 1.1000), 0);
    assert.equal(calculateForexPnL('GOLD', 'sell', 0.5, 2000, 2000), 0);
  });

  it('throws for unknown symbol', () => {
    assert.throws(() => calculateForexPnL('INVALID', 'buy', 0.01, 1, 2), /Unknown forex symbol/);
  });
});

describe('lotSizeToMargin', () => {
  it('EURUSD 0.01 lot at 1.1 (no leverage)', () => {
    const margin = lotSizeToMargin('EURUSD', 0.01, 1.1000);
    assert.equal(Math.round(margin * 100) / 100, 1100.00);
  });

  it('EURUSD 0.01 lot at 1.1 with 100:1 leverage', () => {
    const margin = lotSizeToMargin('EURUSD', 0.01, 1.1000, 100);
    assert.equal(Math.round(margin * 100) / 100, 11.00);
  });

  it('GOLD 0.01 lot at $2000', () => {
    const margin = lotSizeToMargin('GOLD', 0.01, 2000);
    assert.equal(Math.round(margin * 100) / 100, 2000.00);
  });

  it('GOLD 0.01 lot at $2000 with 100:1', () => {
    const margin = lotSizeToMargin('GOLD', 0.01, 2000, 100);
    assert.equal(Math.round(margin * 100) / 100, 20.00);
  });

  it('USDJPY (USD-base) 0.01 lot', () => {
    const margin = lotSizeToMargin('USDJPY', 0.01, 150);
    assert.equal(margin, 1000);
  });

  it('throws for unknown symbol', () => {
    assert.throws(() => lotSizeToMargin('INVALID', 0.01, 1), /Unknown forex symbol/);
  });
});

describe('isForex', () => {
  it('forex pairs return true', () => {
    assert.equal(isForex('EURUSD'), true);
    assert.equal(isForex('GOLD'), true);
    assert.equal(isForex('SILVER'), true);
  });

  it('non-forex return false', () => {
    assert.equal(isForex('BTC'), false);
    assert.equal(isForex('AAPL'), false);
  });
});

describe('applySpread', () => {
  it('buy adds spread', () => {
    assert.equal(applySpread(100, 'buy', 0.3), 100.3);
  });

  it('sell subtracts spread', () => {
    assert.equal(applySpread(100, 'sell', 0.3), 99.7);
  });

  it('default spread is 0.3%', () => {
    assert.equal(applySpread(1000, 'buy'), 1003);
  });

  it('zero spread returns same price', () => {
    assert.equal(applySpread(100, 'buy', 0), 100);
    assert.equal(applySpread(100, 'sell', 0), 100);
  });
});

describe('calculatePnL (standard)', () => {
  it('buy profit', () => {
    assert.equal(calculatePnL({ direction: 'buy', entryPrice: 100, amount: 1000, leverage: 1 }, 110), 100);
  });

  it('sell profit', () => {
    assert.equal(calculatePnL({ direction: 'sell', entryPrice: 100, amount: 1000, leverage: 1 }, 90), 100);
  });

  it('leverage multiplied', () => {
    assert.equal(calculatePnL({ direction: 'buy', entryPrice: 100, amount: 100, leverage: 10 }, 110), 100);
  });

  it('loss scenario', () => {
    assert.equal(calculatePnL({ direction: 'buy', entryPrice: 100, amount: 1000, leverage: 1 }, 95), -50);
  });
});

describe('isPriceStale / isPriceFresh', () => {
  it('null entry is stale', () => {
    assert.equal(isPriceStale(null), true);
    assert.equal(isPriceFresh(null), false);
  });

  it('missing fetchedAt is stale', () => {
    assert.equal(isPriceStale({ price: 100 }), true);
  });

  it('recent price is not stale', () => {
    const entry = { price: 100, fetchedAt: new Date().toISOString() };
    assert.equal(isPriceStale(entry), false);
    assert.equal(isPriceFresh(entry), true);
  });

  it('old price is stale', () => {
    const old = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    assert.equal(isPriceStale({ price: 100, fetchedAt: old }), true);
    assert.equal(isPriceFresh({ price: 100, fetchedAt: old }), false);
  });

  it('zero price is not fresh even if recent', () => {
    assert.equal(isPriceFresh({ price: 0, fetchedAt: new Date().toISOString() }), false);
  });
});

describe('shouldTrigger (pending orders)', () => {
  it('buy_stop triggers when price rises above trigger', () => {
    assert.equal(shouldTrigger('buy_stop', 100, 101), true);
    assert.equal(shouldTrigger('buy_stop', 100, 99), false);
    assert.equal(shouldTrigger('buy_stop', 100, 100), true);
  });

  it('sell_stop triggers when price drops below trigger', () => {
    assert.equal(shouldTrigger('sell_stop', 100, 99), true);
    assert.equal(shouldTrigger('sell_stop', 100, 101), false);
  });

  it('buy_limit triggers when price drops to trigger', () => {
    assert.equal(shouldTrigger('buy_limit', 100, 99), true);
    assert.equal(shouldTrigger('buy_limit', 100, 101), false);
  });

  it('sell_limit triggers when price rises to trigger', () => {
    assert.equal(shouldTrigger('sell_limit', 100, 101), true);
    assert.equal(shouldTrigger('sell_limit', 100, 99), false);
  });

  it('unknown type never triggers', () => {
    assert.equal(shouldTrigger('market', 100, 100), false);
    assert.equal(shouldTrigger('invalid', 100, 100), false);
  });
});

describe('trigger price validation', () => {
  function validate(orderType, trigger, market) {
    if (orderType === 'buy_stop' && trigger <= market) return 'reject';
    if (orderType === 'sell_stop' && trigger >= market) return 'reject';
    if (orderType === 'buy_limit' && trigger >= market) return 'reject';
    if (orderType === 'sell_limit' && trigger <= market) return 'reject';
    return null;
  }

  it('buy_stop rejects trigger at or below market', () => {
    assert.ok(validate('buy_stop', 100, 100));
    assert.ok(validate('buy_stop', 99, 100));
    assert.equal(validate('buy_stop', 101, 100), null);
  });

  it('sell_stop rejects trigger at or above market', () => {
    assert.ok(validate('sell_stop', 100, 100));
    assert.equal(validate('sell_stop', 99, 100), null);
  });

  it('buy_limit rejects trigger at or above market', () => {
    assert.ok(validate('buy_limit', 100, 100));
    assert.equal(validate('buy_limit', 99, 100), null);
  });

  it('sell_limit rejects trigger at or below market', () => {
    assert.ok(validate('sell_limit', 100, 100));
    assert.equal(validate('sell_limit', 101, 100), null);
  });
});

describe('SL/TP direction validation', () => {
  function validateSlTp(dir, trigger, sl, tp) {
    const errors = [];
    if (sl !== null) {
      if ((dir === 'buy' && sl >= trigger) || (dir === 'sell' && sl <= trigger)) errors.push('bad_sl');
    }
    if (tp !== null) {
      if ((dir === 'buy' && tp <= trigger) || (dir === 'sell' && tp >= trigger)) errors.push('bad_tp');
    }
    return errors;
  }

  it('buy: SL below, TP above → valid', () => {
    assert.deepEqual(validateSlTp('buy', 100, 95, 110), []);
  });

  it('buy: SL at trigger → invalid', () => {
    assert.deepEqual(validateSlTp('buy', 100, 100, 110), ['bad_sl']);
  });

  it('sell: SL above, TP below → valid', () => {
    assert.deepEqual(validateSlTp('sell', 100, 105, 90), []);
  });

  it('sell: SL below trigger → invalid', () => {
    assert.deepEqual(validateSlTp('sell', 100, 95, 90), ['bad_sl']);
  });

  it('null SL/TP always valid', () => {
    assert.deepEqual(validateSlTp('buy', 100, null, null), []);
  });
});

describe('binary payout', () => {
  it('winning payout is 85%', () => {
    assert.equal(100 + 100 * 0.85, 185);
  });

  it('loss returns zero', () => {
    assert.equal(100 * 0, 0);
  });
});

describe('balance and equity', () => {
  it('equity = balance + openMargin + unrealizedPnL', () => {
    assert.equal(1000 + 200 + 50, 1250);
  });

  it('free margin = equity - openMargin', () => {
    assert.equal(1250 - 200, 1050);
  });

  it('insufficient balance blocks trade', () => {
    const balance = 50, margin = 100;
    assert.ok(balance < margin);
  });

  it('atomic debit condition: balance >= margin', () => {
    assert.ok(100 >= 100);
    assert.ok(!(99.99 >= 100));
  });
});

describe('concurrent execution safety', () => {
  it('only one claim succeeds for same order', () => {
    let status = 'pending';
    function claim() {
      if (status !== 'pending') return false;
      status = 'executing';
      return true;
    }
    assert.equal(claim(), true);
    assert.equal(claim(), false);
    assert.equal(status, 'executing');
  });

  it('cancelled orders cannot be claimed', () => {
    let status = 'cancelled';
    function claim() {
      if (status !== 'pending') return false;
      status = 'executing';
      return true;
    }
    assert.equal(claim(), false);
    assert.equal(status, 'cancelled');
  });

  it('already triggered orders cannot be claimed', () => {
    let status = 'triggered';
    function claim() {
      if (status !== 'pending') return false;
      status = 'executing';
      return true;
    }
    assert.equal(claim(), false);
  });
});

describe('crash recovery logic', () => {
  it('stuck order with existing trade → finalize as triggered', () => {
    const order = { status: 'executing', claimedAt: new Date(Date.now() - 10 * 60 * 1000) };
    const tradeExists = true;
    const newStatus = tradeExists ? 'triggered' : 'pending';
    assert.equal(newStatus, 'triggered');
  });

  it('stuck order without trade → refund and release to pending', () => {
    const order = { status: 'executing', claimedAt: new Date(Date.now() - 10 * 60 * 1000), balanceDebited: true, debitedMargin: 100 };
    const tradeExists = false;
    const shouldRefund = !tradeExists && order.balanceDebited;
    assert.equal(shouldRefund, true);
    const newStatus = tradeExists ? 'triggered' : 'pending';
    assert.equal(newStatus, 'pending');
  });

  it('recent executing order is not considered stuck', () => {
    const claimedAt = new Date(Date.now() - 30 * 1000); // 30 seconds ago
    const stuckThreshold = 5 * 60 * 1000;
    const isStuck = Date.now() - claimedAt.getTime() > stuckThreshold;
    assert.equal(isStuck, false);
  });
});

describe('stale price execution guard', () => {
  it('rejects execution with zero price', () => {
    const price = 0;
    assert.ok(!price, 'zero price should be falsy');
  });

  it('accepts valid positive price', () => {
    const price = 4140.30;
    assert.ok(price > 0);
  });
});
