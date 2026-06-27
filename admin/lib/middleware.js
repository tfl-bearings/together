import { connectToDatabase } from '../lib/mongodb';

export async function requireAdmin(req, res) {
  const token = req.cookies?.admin_session || req.headers['x-admin-token'];
  if (!token) {
    res.status(401).json({ error: 'Unauthorized' });
    return null;
  }
  try {
    const { db } = await connectToDatabase();
    const session = await db.collection('admin_sessions').findOne({
      token,
      expiresAt: { $gt: new Date() },
    });
    if (!session) {
      res.status(401).json({ error: 'Session expired. Please log in again.' });
      return null;
    }
    return session;
  } catch (e) {
    res.status(500).json({ error: e.message });
    return null;
  }
}
