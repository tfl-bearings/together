import { connectToDatabase } from '../../lib/mongodb';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const token = req.cookies?.session;
  if (!token) return res.status(200).json({ loggedIn: false });

  try {
    const { db } = await connectToDatabase();
    const session = await db.collection('user_sessions').findOne({ token, expiresAt: { $gt: new Date() } });
    if (!session) return res.status(200).json({ loggedIn: false });

    return res.status(200).json({ loggedIn: true, walletAddress: session.walletAddress, email: session.email, evmAddress: session.evmAddress });
  } catch (e) {
    return res.status(200).json({ loggedIn: false });
  }
}
