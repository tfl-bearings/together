import { connectToDatabase } from '../../lib/mongodb';
import { getAllPrices, ASSETS } from '../../lib/prices';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { db } = await connectToDatabase();
    const prices = await getAllPrices(db);

    // Return prices with asset metadata
    const result = {};
    for (const [symbol, asset] of Object.entries(ASSETS)) {
      result[symbol] = {
        ...asset,
        price: prices[symbol]?.price || 0,
        change24h: prices[symbol]?.change24h || 0,
      };
    }

    res.setHeader('Cache-Control', 's-maxage=30, stale-while-revalidate=10');
    return res.status(200).json({ assets: result, updatedAt: new Date().toISOString() });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
