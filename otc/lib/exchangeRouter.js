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

export function isExchangeConfigured() {
  return Boolean(API_KEY && API_SECRET);
}

function sign(queryString) {
  return crypto.createHmac('sha256', API_SECRET).update(queryString).digest('hex');
}

// Places a market order on the configured exchange. Throws on failure —
// callers must not treat a thrown error as "fall back to internal book."
export async function placeMarketOrder({ symbol, side, quantity }) {
  if (!isExchangeConfigured()) {
    throw new Error('Exchange API not configured. Set EXCHANGE_API_KEY and EXCHANGE_API_SECRET.');
  }

  // Binance spot pairs are like BTCUSDT, ETHUSDT — adjust mapping for
  // symbols that don't trade 1:1 on Binance (e.g. GOLD, AAPL) before going live;
  // those need a different venue or should be excluded from AI routing for now.
  const pair = `${symbol}USDT`;
  const timestamp = Date.now();
  const params = new URLSearchParams({
    symbol: pair,
    side: side.toUpperCase(), // BUY or SELL
    type: 'MARKET',
    quantity: quantity.toString(),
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

  return {
    orderId: data.orderId,
    executedQty: parseFloat(data.executedQty || quantity),
    // Binance fills return fills[]; average price if not directly provided
    avgPrice: data.fills?.length
      ? data.fills.reduce((s, f) => s + parseFloat(f.price) * parseFloat(f.qty), 0) / data.fills.reduce((s, f) => s + parseFloat(f.qty), 0)
      : parseFloat(data.price || 0),
    raw: data,
  };
}
