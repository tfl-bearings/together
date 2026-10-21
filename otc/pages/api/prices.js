import { connectToDatabase } from '../../lib/mongodb';
import { getAllPrices, ASSETS, isPriceStale, applySpread } from '../../lib/prices';
import { getConfig } from '../../lib/platformConfig';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { db } = await connectToDatabase();
    const [prices, { spread_percent }] = await Promise.all([
      getAllPrices(db),
      getConfig(db, 'spread_percent'),
    ]);

    const result = {};
    for (const [symbol, asset] of Object.entries(ASSETS)) {
      const p = prices[symbol];
      const mid = p?.price || 0;
      result[symbol] = {
        ...asset,
        price: mid,
        bid: mid > 0 ? applySpread(mid, 'sell', spread_percent) : 0,
        ask: mid > 0 ? applySpread(mid, 'buy', spread_percent) : 0,
        change24h: p?.change24h ?? null,
        source: p?.source || null,
        stale: p ? isPriceStale(p) : true,
        fetchedAt: p?.fetchedAt || null,
      };
    }

    res.setHeader('Cache-Control', 's-maxage=30, stale-while-revalidate=10');
    return res.status(200).json({ assets: result, spreadPercent: spread_percent, updatedAt: new Date().toISOString() });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
