import { connectToDatabase } from '../../lib/mongodb';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const token = req.cookies?.session;
  if (token) {
    try {
      const { db } = await connectToDatabase();
      await db.collection('user_sessions').deleteOne({ token });
    } catch (_) {}
  }
  res.setHeader('Set-Cookie', 'session=; Path=/; HttpOnly; SameSite=Strict; Secure; Max-Age=0');
  return res.status(200).json({ success: true });
}
