import { connectToDatabase } from '../../lib/mongodb';
import { requireAdmin } from '../../lib/middleware';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const session = await requireAdmin(req, res);
  if (!session) return;

  const { db } = await connectToDatabase();
  const logs = await db.collection('admin_logs').find({}).sort({ timestamp: -1 }).limit(200).toArray();
  return res.status(200).json({ logs });
}
