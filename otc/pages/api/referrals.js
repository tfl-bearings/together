import { connectToDatabase } from '../../lib/mongodb';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const { wallet } = req.query;
  if (!wallet) return res.status(400).json({ error: 'wallet required' });

  try {
    const { db } = await connectToDatabase();
    const user = await db.collection('users').findOne({ walletAddress: wallet });
    if (!user) return res.status(404).json({ error: 'User not found.' });

    const [referredUsers, recentEarnings, cfgDoc] = await Promise.all([
      db.collection('users').find({ referredBy: wallet })
        .project({ email: 1, createdAt: 1, balanceUsdt: 1 }).sort({ createdAt: -1 }).toArray(),
      db.collection('referral_earnings').find({ walletAddress: wallet }).sort({ creditedAt: -1 }).limit(20).toArray(),
      db.collection('platform_config').findOne({ key: 'referral_commission_percent' }),
    ]);

    return res.status(200).json({
      referralCode: user.referralCode || null,
      referralEarningsTotal: user.referralEarningsTotal || 0,
      commissionPercent: typeof cfgDoc?.value === 'number' ? cfgDoc.value : 40,
      referredCount: referredUsers.length,
      referredUsers: referredUsers.map(u => ({ email: u.email, joinedAt: u.createdAt })),
      recentEarnings,
    });
  } catch (e) {
    console.error('[referrals]', e.message);
    return res.status(500).json({ error: 'Could not load referral data.' });
  }
}
