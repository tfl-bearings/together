import { connectToDatabase } from '../../lib/mongodb';

export default async function handler(req, res) {
  const token = req.cookies?.admin_session;
  if (token) {
    const { db } = await connectToDatabase().catch(() => ({ db: null }));
    if (db) await db.collection('admin_sessions').deleteOne({ token }).catch(() => {});
  }
  res.setHeader('Set-Cookie', 'admin_session=; Path=/; HttpOnly; Max-Age=0');
  return res.status(200).json({ success: true });
}
