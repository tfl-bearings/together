import { connectToDatabase } from '../../lib/mongodb';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { walletAddress } = req.body;
  if (!walletAddress) return res.status(400).json({ error: 'walletAddress required' });

  try {
    const { db } = await connectToDatabase();

    let user = await db.collection('users').findOne({ walletAddress });

    if (!user) {
      // New user — create account
      user = {
        walletAddress,
        balanceUsdt: 0,
        frozen: false,
        tradingFrozen: false,
        withdrawalFrozen: false,
        kycStatus: 'none', // none | pending | approved | rejected
        kycDocuments: [],
        createdAt: new Date(),
        updatedAt: new Date(),
        lastSeenAt: new Date(),
      };
      await db.collection('users').insertOne(user);
    } else {
      // Update last seen
      await db.collection('users').updateOne(
        { walletAddress },
        { $set: { lastSeenAt: new Date() } }
      );
    }

    return res.status(200).json({
      success: true,
      isNew: !user.createdAt,
      frozen: user.frozen || false,
      kycStatus: user.kycStatus || 'none',
    });

  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
