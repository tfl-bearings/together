import { connectToDatabase } from '../../../lib/mongodb';
import { validateAdminToken } from '../../../lib/security';

export default async function handler(req, res) {
  try {
    const { db } = await connectToDatabase();
    const admin = await validateAdminToken(req, db);
    if (!admin) return res.status(401).json({ error: 'Unauthorized' });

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
        { $set: { key, value, updatedBy: admin.email, updatedAt: new Date() } },
        { upsert: true }
      );

      await db.collection('admin_logs').insertOne({
        adminEmail: admin.email,
        action: 'update_setting',
        key, value,
        timestamp: new Date(),
      }).catch(() => {});

      return res.status(200).json({ success: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
