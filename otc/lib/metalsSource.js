// Gold and silver candles from Binance USD-M futures (XAUUSDT / XAGUSDT), for
// the candle cron and /api/metals-relay.
//
// NOT the trading price: gold and silver now trade on spot XAU/USD and XAG/USD
// (lib/spotMetals), which the perpetuals sat about $7 above.
//
// FAIL-CLOSED RULE: every function here either returns a validated, positive,
// finite price / a clean candle list, or THROWS. Nothing in this file ever
// invents, estimates, or hardcodes a price. Callers must treat a throw as
// "price unavailable" and refuse to trade — never substitute a number.
//
// NOTE: fapi.binance.com refuses US IPs, and the app's functions run in iad1
// next to the database. When METALS_RELAY_URL and METALS_RELAY_SECRET are set,
// requests go through /api/metals-relay instead, which vercel.json pins to a
// non-US region. Without them (local dev, previews) Binance is called directly.

export const FAPI_HOST = 'https://fapi.binance.com';

// Our symbol -> Binance futures symbol.
export const METAL_FUTURES = { GOLD: 'XAUUSDT', SILVER: 'XAGUSDT' };

export const METAL_INTERVALS = ['1m', '5m', '15m', '30m', '1h', '4h', '1d'];

const TIMEOUT_MS = 6000;

async function getJson(path, fetchFn) {
  const relayUrl = process.env.METALS_RELAY_URL;
  const relaySecret = process.env.METALS_RELAY_SECRET;
  const viaRelay = Boolean(relayUrl && relaySecret);
  const url = viaRelay ? `${relayUrl}?path=${encodeURIComponent(path)}` : `${FAPI_HOST}${path}`;
  const init = { signal: AbortSignal.timeout(TIMEOUT_MS) };
  if (viaRelay) init.headers = { 'x-relay-secret': relaySecret };
  const via = viaRelay ? 'via metals relay' : 'direct';

  let res;
  try {
    res = await fetchFn(url, init);
  } catch (e) {
    throw new Error(`Binance futures request failed (${via}): ${e.message}`);
  }
  if (!res.ok) {
    const geo = res.status === 451 || res.status === 403
      ? ' (Binance is blocking this region — check /api/metals-relay?health)'
      : '';
    throw new Error(`Binance futures returned HTTP ${res.status} (${via})${geo}`);
  }
  try {
    return await res.json();
  } catch (_) {
    throw new Error('Binance futures returned an unreadable response');
  }
}

function positive(v, what) {
  const n = typeof v === 'string' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0) throw new Error(`Binance futures returned an invalid ${what}`);
  return n;
}

// Latest traded price — used at the moment a trade settles.
export async function fetchFuturesLastPrice(futuresSymbol, fetchFn = fetch) {
  const data = await getJson(`/fapi/v1/ticker/price?symbol=${encodeURIComponent(futuresSymbol)}`, fetchFn);
  if (!data || data.symbol !== futuresSymbol) throw new Error('Binance futures returned data for the wrong symbol');
  return positive(data.price, 'price');
}

// Price + 24h change — used for the asset list / display cache.
export async function fetchFuturesTicker24h(futuresSymbol, fetchFn = fetch) {
  const data = await getJson(`/fapi/v1/ticker/24hr?symbol=${encodeURIComponent(futuresSymbol)}`, fetchFn);
  if (!data || data.symbol !== futuresSymbol) throw new Error('Binance futures returned data for the wrong symbol');
  const price = positive(data.lastPrice, 'price');
  const change = Number(data.priceChangePercent);
  return { price, change24h: Number.isFinite(change) ? change : 0 };
}

// Candles in the shape lightweight-charts wants: time in SECONDS, strictly
// ascending and unique (setData throws otherwise), OHLC all finite numbers.
export async function fetchFuturesKlines(futuresSymbol, interval, limit = 200, fetchFn = fetch) {
  const data = await getJson(
    `/fapi/v1/klines?symbol=${encodeURIComponent(futuresSymbol)}&interval=${encodeURIComponent(interval)}&limit=${limit}`,
    fetchFn
  );
  if (!Array.isArray(data)) throw new Error('Binance futures returned an unexpected candle format');
  const byTime = new Map();
  for (const k of data) {
    if (!Array.isArray(k) || k.length < 5) continue;
    const time = Math.floor(Number(k[0]) / 1000);
    const open = Number(k[1]); const high = Number(k[2]); const low = Number(k[3]); const close = Number(k[4]);
    if (![time, open, high, low, close].every(Number.isFinite) || open <= 0 || high <= 0 || low <= 0 || close <= 0) continue;
    byTime.set(time, { time, open, high, low, close });
  }
  const candles = [...byTime.values()].sort((a, b) => a.time - b.time);
  if (!candles.length) throw new Error('Binance futures returned no usable candles');
  return candles;
}

// Everything the candle cron needs, with per-item errors instead of one
// failure hiding the rest. Nothing here touches the database.
export async function collectMetalCandles(fetchFn = fetch, symbols = METAL_FUTURES, intervals = METAL_INTERVALS) {
  const jobs = [];
  for (const [symbol, futuresSymbol] of Object.entries(symbols)) {
    for (const interval of intervals) {
      jobs.push(
        fetchFuturesKlines(futuresSymbol, interval, 200, fetchFn)
          .then(candles => ({ ok: true, symbol, interval, candles }))
          .catch(e => ({ ok: false, symbol, interval, error: e.message }))
      );
    }
  }
  const results = await Promise.all(jobs);
  return { ok: results.filter(r => r.ok), errors: results.filter(r => !r.ok) };
}
