import { connectToDatabase } from '../../lib/mongodb';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { db } = await connectToDatabase();
    const doc = await db.collection('platform_config').findOne({ key: 'deposit_addresses' });
    return res.status(200).json({ addresses: doc?.value || {} });
  } catch (e) {
    return res.status(500).json({ error: 'Could not load deposit addresses.' });
  }
}
