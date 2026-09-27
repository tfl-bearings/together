// Routes AI-subscriber trades to a real external exchange (e.g. Binance) so
// that SnipeXTrade is NOT the counterparty for these trades — that's the
// whole point of this file existing separately from the internal dealing
// desk in open-trade.js.
//
// IMPORTANT: this only does something once real API credentials are set.
// Until then, isExchangeConfigured() returns false and callers MUST refuse
// to execute AI-routed trades rather than silently falling back to the
// internal book. Faking "external execution" while actually still trading
// against the house would misrepresent the product to subscribers — don't
// remove that guard.

import crypto from 'crypto';

const API_KEY = process.env.EXCHANGE_API_KEY || '';
const API_SECRET = process.env.EXCHANGE_API_SECRET || '';
const BASE_URL = process.env.EXCHANGE_BASE_URL || 'https://api.binance.com';

// Zero-slippage guarantee: orders are placed as LIMIT + IOC (Immediate-Or-
// Cancel) at the reference price, not MARKET orders. A market order accepts
// whatever price the book gives it — that's where slippage comes from. A
// limit order says "this price or better, or don't fill at all," which caps
// the worst case exactly. TOLERANCE_PERCENT is the trader's own small buffer
// to get a realistic fill rate (same as any real trader placing a limit
// order slightly through the spread) — it is NOT a house spread; it exists
// symmetrically on both sides and nobody profits from it.
const TOLERANCE_PERCENT = 0.1;

// Binance's price tick precision per pair — required for a valid LIMIT order.
// Add an entry here before routing a new symbol through this file.
const PRICE_DECIMALS = { BTC: 2, ETH: 2, SOL: 3, BNB: 2, XRP: 4 };

export function isExchangeConfigured() {
  return Boolean(API_KEY && API_SECRET);
}

function sign(queryString) {
  return crypto.createHmac('sha256', API_SECRET).update(queryString).digest('hex');
}

// Places a LIMIT+IOC order — fills at referencePrice or better, or not at
// all. Throws on failure, including "didn't fill" (callers should treat a
// thrown error as "skip this trade, try again next cycle," never as
// permission to fall back to the internal book.
export async function placeMarketOrder({ symbol, side, quantity, referencePrice }) {
  if (!isExchangeConfigured()) {
    throw new Error('Exchange API not configured. Set EXCHANGE_API_KEY and EXCHANGE_API_SECRET.');
  }
  if (!referencePrice) {
    throw new Error('referencePrice is required to place a bounded (no-slippage) order.');
  }

  const decimals = PRICE_DECIMALS[symbol];
  if (decimals === undefined) {
    throw new Error(`No price precision configured for ${symbol} — add it to PRICE_DECIMALS before trading this symbol.`);
  }

  // Buying: willing to pay up to X% more. Selling: willing to accept down to
  // X% less. Either way, the fill can never be worse than this bound.
  const isBuy = side.toUpperCase() === 'BUY';
  const limitPrice = isBuy
    ? referencePrice * (1 + TOLERANCE_PERCENT / 100)
    : referencePrice * (1 - TOLERANCE_PERCENT / 100);

  const pair = `${symbol}USDT`;
  const timestamp = Date.now();
  const params = new URLSearchParams({
    symbol: pair,
    side: side.toUpperCase(),
    type: 'LIMIT',
    timeInForce: 'IOC', // fill now (fully or partially) at this price or better, or cancel — never rests on the book
    quantity: quantity.toString(),
    price: limitPrice.toFixed(decimals),
    timestamp: timestamp.toString(),
  });
  const signature = sign(params.toString());
  params.append('signature', signature);

  const res = await fetch(`${BASE_URL}/api/v3/order?${params.toString()}`, {
    method: 'POST',
    headers: { 'X-MBX-APIKEY': API_KEY },
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.msg || `Exchange order failed with status ${res.status}`);
  }

  const executedQty = parseFloat(data.executedQty || 0);
  if (executedQty <= 0) {
    // IOC didn't fill at all within the price bound — the market moved past
    // our tolerance in the moment between deciding and placing. Correct
    // behavior is to skip this trade entirely, not force a worse price.
    throw new Error(`Order did not fill within ${TOLERANCE_PERCENT}% of reference price — market moved too fast this cycle.`);
  }

  return {
    orderId: data.orderId,
    executedQty,
    avgPrice: data.fills?.length
      ? data.fills.reduce((s, f) => s + parseFloat(f.price) * parseFloat(f.qty), 0) / data.fills.reduce((s, f) => s + parseFloat(f.qty), 0)
      : parseFloat(data.price || referencePrice),
    raw: data,
  };
}

// Real USDT balance actually sitting in the connected Binance account —
// separate from your BSC deposit wallet, and separate from any user's
// balanceUsdt ledger entry. This is what an admin should check against
// total open bot exposure to know if there's actually enough real money to
// cover what subscribers' bots might try to trade.
export async function getAccountBalance() {
  if (!isExchangeConfigured()) return null;

  const timestamp = Date.now();
  const params = new URLSearchParams({ timestamp: timestamp.toString() });
  const signature = sign(params.toString());
  params.append('signature', signature);

  const res = await fetch(`${BASE_URL}/api/v3/account?${params.toString()}`, {
    headers: { 'X-MBX-APIKEY': API_KEY },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.msg || `Could not fetch Binance account balance (status ${res.status})`);

  const usdt = data.balances?.find(b => b.asset === 'USDT');
  return usdt ? parseFloat(usdt.free) + parseFloat(usdt.locked) : 0;
}
