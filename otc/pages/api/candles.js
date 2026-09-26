import { connectToDatabase } from '../../lib/mongodb';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const { symbol, interval = '1h' } = req.query;
  if (!symbol) return res.status(400).json({ error: 'symbol required' });

  try {
    const { db } = await connectToDatabase();
    const doc = await db.collection('price_candles').findOne({ symbol: symbol.toUpperCase(), interval });

    if (!doc) return res.status(200).json({ candles: [], available: false });

    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=30');
    return res.status(200).json({ candles: doc.candles, updatedAt: doc.updatedAt, available: true });
  } catch (e) {
    return res.status(500).json({ error: 'Could not load chart data.' });
  }
}
