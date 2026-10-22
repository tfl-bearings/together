import { SPOT_METALS, fetchSpotQuote, isSpotQuoteCurrent } from '../../lib/spotMetals';

// GET ?symbol=GOLD|SILVER -> the live spot mid the trade page ticks with.
// Same feed and same freshness rule as execution (lib/prices
// getFreshExecutionPrice), so the price on screen is the one orders get.
// The feed allows no browser calls (no CORS), hence this proxy; a 1-second
// CDN cache keeps many viewers from multiplying requests to it.
export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const symbol = String(req.query.symbol || '').toUpperCase();
  if (!SPOT_METALS[symbol]) return res.status(400).json({ error: 'Unknown metal.' });

  try {
    const q = await fetchSpotQuote(symbol);
    res.setHeader('Cache-Control', 'public, s-maxage=1, stale-while-revalidate=1');
    return res.status(200).json({ symbol, price: q.price, quoteTime: q.quoteTime, live: isSpotQuoteCurrent(q.quoteTime) });
  } catch (e) {
    console.error('[metal-quote]', e.message);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(503).json({ symbol, live: false, error: 'Spot price unavailable.' });
  }
}
