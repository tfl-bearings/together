// Fresh execution price for the ADMIN app, which has no price feed of its own.
//
//  - Crypto: live Binance ticker at the moment of the call.
//  - Everything else: the merged prices the OTC app most recently cached in
//    Mongo (price_cache collection). Those entries carry a `stale` flag for
//    hardcoded/synthetic fallbacks, which we respect here too.
//
// A stale or absent price returns 0, and the caller must refuse to settle
// against 0 — an admin market-close must never book a trade at a made-up price,
// exactly like the user-facing engine (see otc/lib/prices.getFreshExecutionPrice).
const CRYPTO = new Set(['BTC', 'ETH', 'SOL', 'BNB', 'XRP']);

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
  if (!entry || entry.stale || !(entry.price > 0)) return 0;
  return entry.price;
}
