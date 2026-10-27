import { SPOT_METALS, fetchSpotQuote, isSpotQuoteCurrent } from '../../lib/spotMetals';
import { connectToDatabase } from '../../lib/mongodb';
import { getConfig } from '../../lib/platformConfig';
import { closeTriggeredStops } from '../../lib/stopMonitor';

// GET ?symbol=GOLD|SILVER -> the live spot mid the trade page ticks with.
// Same feed and same freshness rule as execution (lib/prices
// getFreshExecutionPrice), so the price on screen is the one orders get.
// The feed allows no browser calls (no CORS), hence this proxy; a 1-second
// CDN cache keeps many viewers from multiplying requests to it.
//
// Each live quote is also checked against open stop losses / take profits on
// that metal, so a level is hit on the price people see, not only when the
// 1-minute cron happens to look. At most one check per metal every 2 seconds
// per server instance; closes are atomic, so overlapping checks are harmless.

const STOP_CHECK_EVERY_MS = 2000;
const lastStopCheck = {};

async function checkStops(symbol, mid) {
  const now = Date.now();
  if (now - (lastStopCheck[symbol] || 0) < STOP_CHECK_EVERY_MS) return;
  lastStopCheck[symbol] = now;
  try {
    const { db } = await connectToDatabase();
    const spreads = await getConfig(db, ['spread_percent', 'lot_spread_percent', 'gold_spread_usd']);
    const closed = await closeTriggeredStops(db, { symbol, mid, spreads, now: new Date(now) });
    if (closed) console.log(`[metal-quote] ${symbol} closed ${closed} position(s) at SL/TP, mid ${mid}`);
  } catch (e) {
    console.error('[metal-quote] stop check', symbol, e.message);
  }
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const symbol = String(req.query.symbol || '').toUpperCase();
  if (!SPOT_METALS[symbol]) return res.status(400).json({ error: 'Unknown metal.' });

  let q;
  try {
    q = await fetchSpotQuote(symbol);
  } catch (e) {
    console.error('[metal-quote]', e.message);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(503).json({ symbol, live: false, error: 'Spot price unavailable.' });
  }
  const live = isSpotQuoteCurrent(q.quoteTime);
  if (live) await checkStops(symbol, q.price);
  res.setHeader('Cache-Control', 'public, s-maxage=1, stale-while-revalidate=1');
  return res.status(200).json({ symbol, price: q.price, quoteTime: q.quoteTime, live });
}
