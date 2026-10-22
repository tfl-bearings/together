import { isLotSymbol } from './lotPnl';

// Fresh execution price for the ADMIN app, which has no price feed of its own.
//
//  - Crypto: live Binance ticker at the moment of the call.
//  - Everything else: the merged prices the OTC app most recently cached in
//    Mongo (price_cache collection), accepted only if recent and from a live
//    feed. Gold/silver must be a spot quote the market updated in the last
//    90 seconds (otc/lib/spotMetals) and forex from Yahoo: their lot P&L
//    multiplies any price error by up to ~800x.
//
// A stale or absent price returns 0, and the caller must refuse to settle
// against 0 — an admin market-close must never book a trade at a made-up price,
// exactly like the user-facing engine (see otc/lib/prices.getFreshExecutionPrice).
const CRYPTO = new Set(['BTC', 'ETH', 'SOL', 'BNB', 'XRP']);
const METALS = new Set(['GOLD', 'SILVER']);
const MAX_CACHE_AGE_MS = 2 * 60 * 1000;
const SPOT_MAX_QUOTE_AGE_MS = 90 * 1000;   // same as otc/lib/spotMetals

export async function getAdminExecutionPrice(db, symbol) {
  if (CRYPTO.has(symbol)) {
    try {
      const res = await fetch(
        `https://data-api.binance.vision/api/v3/ticker/price?symbol=${symbol}USDT`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (res.ok) {
        const data = await res.json();
        const p = parseFloat(data.price);
        if (p > 0) return p;
      }
    } catch (_) { /* fall through to the cached price below */ }
  }

  const cached = await db.collection('price_cache').findOne({ key: 'all_prices' }).catch(() => null);
  const entry = cached?.prices?.[symbol];
  if (!entry || entry.stale || entry.fallback || !(entry.price > 0)) return 0;
  const age = Date.now() - new Date(entry.fetchedAt).getTime();
  if (!(age >= 0 && age <= MAX_CACHE_AGE_MS)) return 0;
  if (METALS.has(symbol)) {
    if (entry.source !== 'spot_swissquote') return 0;
    const quoteAge = Date.now() - new Date(entry.marketTime).getTime();
    if (!(quoteAge >= -60 * 1000 && quoteAge <= SPOT_MAX_QUOTE_AGE_MS)) return 0;
  }
  if (isLotSymbol(symbol) && !METALS.has(symbol) && entry.source !== 'yahoo_v8') return 0;
  return entry.price;
}
