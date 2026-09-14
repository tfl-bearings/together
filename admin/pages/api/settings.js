import { connectToDatabase } from '../../lib/mongodb';
import { requireAdmin } from '../../lib/middleware';

export default async function handler(req, res) {
  const session = await requireAdmin(req, res);
  if (!session) return;

  const { db } = await connectToDatabase();

  if (req.method === 'GET') {
    const configs = await db.collection('platform_config').find({}).toArray();
    const settings = {};
    for (const c of configs) settings[c.key] = c.value;
    return res.status(200).json(settings);
  }

  if (req.method === 'POST') {
    const { key, value } = req.body;
    if (!key) return res.status(400).json({ error: 'key required' });

    await db.collection('platform_config').updateOne(
      { key },
      { $set: { key, value, updatedBy: session.email, updatedAt: new Date() } },
      { upsert: true }
    );

    await db.collection('admin_logs').insertOne({
      adminEmail: session.email, action: 'update_setting',
      key, value, timestamp: new Date(),
    }).catch(() => {});

    return res.status(200).json({ success: true });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
