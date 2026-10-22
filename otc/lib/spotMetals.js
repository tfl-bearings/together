// Spot gold and silver (XAU/USD, XAG/USD): the prices MT5 brokers such as Exness
// quote, and what the OANDA:XAUUSD / OANDA:XAGUSD charts show.
//
// Source: Swissquote's public quote feed (bid/ask from the Swiss bank's dealing
// platforms). It is free and unauthenticated, but not an official API with a
// service guarantee, so everything here fails closed.
//
// FAIL-CLOSED RULE: fetchSpotQuote returns a validated quote or THROWS; it never
// estimates. Each quote carries the time the market last updated it
// (quoteTime). A quote that hasn't updated recently (weekend, the daily break,
// a stalled feed) is still returned for display, but isSpotQuoteCurrent()
// says no, so nothing trades on it.

const FEED = 'https://forex-data-feed.swissquote.com/public-quotes/bboquotes/instrument';

// Our symbol -> instrument on the feed.
export const SPOT_METALS = { GOLD: 'XAU/USD', SILVER: 'XAG/USD' };

// Gold and silver quotes tick every few seconds while the market is open.
export const SPOT_MAX_QUOTE_AGE_MS = 90 * 1000;
const MAX_SPREAD_FRACTION = 0.005;   // a 0.5%+ wide quote is broken, not a price
const TIMEOUT_MS = 6000;

export function isSpotQuoteCurrent(quoteTime, now = Date.now()) {
  if (!quoteTime) return false;
  const age = now - new Date(quoteTime).getTime();
  return Number.isFinite(age) && age >= -60 * 1000 && age <= SPOT_MAX_QUOTE_AGE_MS;
}

const finitePositive = v => typeof v === 'number' && Number.isFinite(v) && v > 0;

// { price (mid), bid, ask, quoteTime (ISO) } from the newest quote on the feed.
export async function fetchSpotQuote(symbol, fetchFn = fetch) {
  const instrument = SPOT_METALS[symbol];
  if (!instrument) throw new Error(`No spot feed for ${symbol}`);

  let res;
  try {
    res = await fetchFn(`${FEED}/${instrument}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (e) {
    throw new Error(`Spot ${instrument} request failed: ${e.message}`);
  }
  if (!res.ok) throw new Error(`Spot ${instrument} feed returned HTTP ${res.status}`);
  let data;
  try { data = await res.json(); } catch (_) { throw new Error(`Spot ${instrument} feed returned an unreadable response`); }
  if (!Array.isArray(data) || !data.length) throw new Error(`Spot ${instrument} feed returned no quotes`);

  // Every platform x spread profile is a quote; keep the valid ones.
  const quotes = [];
  for (const platform of data) {
    const ts = Number(platform?.ts);
    if (!Number.isFinite(ts) || ts <= 0) continue;
    for (const p of platform.spreadProfilePrices || []) {
      const bid = Number(p?.bid);
      const ask = Number(p?.ask);
      if (!finitePositive(bid) || !finitePositive(ask) || ask < bid) continue;
      const mid = (bid + ask) / 2;
      if ((ask - bid) / mid > MAX_SPREAD_FRACTION) continue;
      quotes.push({ bid, ask, mid, ts });
    }
  }
  if (!quotes.length) throw new Error(`Spot ${instrument} feed returned no usable quote`);

  // The newest update wins; the median of its quotes guards against one odd profile.
  const newest = Math.max(...quotes.map(q => q.ts));
  const latest = quotes.filter(q => newest - q.ts <= 2000).sort((a, b) => a.mid - b.mid);
  const pick = latest[Math.floor(latest.length / 2)];
  return { price: pick.mid, bid: pick.bid, ask: pick.ask, quoteTime: new Date(newest).toISOString() };
}
