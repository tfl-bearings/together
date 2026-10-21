import { connectToDatabase } from '../../lib/mongodb';
import { getAllPrices, ASSETS, isPriceStale, isExecutableEntry, applySpread, spreadPercentFor } from '../../lib/prices';
import { getConfig } from '../../lib/platformConfig';
import { isForex } from '../../lib/forexSpecs';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { db } = await connectToDatabase();
    const [prices, spreads] = await Promise.all([
      getAllPrices(db),
      getConfig(db, ['spread_percent', 'lot_spread_percent']),
    ]);

    const result = {};
    for (const [symbol, asset] of Object.entries(ASSETS)) {
      const p = prices[symbol];
      const mid = p?.price || 0;
      const spreadPercent = spreadPercentFor(symbol, spreads);
      const executable = isExecutableEntry(symbol, p);
      result[symbol] = {
        ...asset,
        price: mid,
        spreadPercent,
        bid: mid > 0 ? applySpread(mid, 'sell', spreadPercent) : 0,
        ask: mid > 0 ? applySpread(mid, 'buy', spreadPercent) : 0,
        change24h: p?.change24h ?? null,
        source: p?.source || null,
        stale: !p || isPriceStale(p) || !!p.fallback || (isForex(symbol) && !executable),
        executable,
        fetchedAt: p?.fetchedAt || null,
      };
    }

    res.setHeader('Cache-Control', 's-maxage=30, stale-while-revalidate=10');
    return res.status(200).json({ assets: result, spreadPercent: spreads.spread_percent, updatedAt: new Date().toISOString() });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
