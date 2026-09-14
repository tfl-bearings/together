import { connectToDatabase } from '../../lib/mongodb';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=30');
  try {
    const { db } = await connectToDatabase();
    const doc = await db.collection('platform_config').findOne({ key: 'maintenance_mode' });
    return res.status(200).json({ enabled: doc?.value || false, message: doc?.message || '' });
  } catch (_) {
    return res.status(200).json({ enabled: false, message: '' });
  }
}
