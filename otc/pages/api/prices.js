import { connectToDatabase } from '../../lib/mongodb';
import { getAllPrices, ASSETS, isPriceStale } from '../../lib/prices';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { db } = await connectToDatabase();
    const prices = await getAllPrices(db);

    const result = {};
    for (const [symbol, asset] of Object.entries(ASSETS)) {
      const p = prices[symbol];
      result[symbol] = {
        ...asset,
        price: p?.price || 0,
        change24h: p?.change24h ?? null,
        source: p?.source || null,
        stale: p ? isPriceStale(p) : true,
        fetchedAt: p?.fetchedAt || null,
      };
    }

    res.setHeader('Cache-Control', 's-maxage=30, stale-while-revalidate=10');
    return res.status(200).json({ assets: result, updatedAt: new Date().toISOString() });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
