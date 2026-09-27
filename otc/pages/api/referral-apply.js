import { connectToDatabase } from '../../lib/mongodb';
import { isRateLimited } from '../../lib/security';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (isRateLimited(req, res, 'referral-apply', 5)) return;

  const { walletAddress, communitySize, monthlyVolume, message } = req.body;
  if (!walletAddress) return res.status(400).json({ error: 'walletAddress required' });
  if (!communitySize?.trim() || !monthlyVolume?.trim())
    return res.status(400).json({ error: 'Please fill in your community size and expected monthly volume.' });

  try {
    const { db } = await connectToDatabase();
    const user = await db.collection('users').findOne({ walletAddress });
    if (!user) return res.status(404).json({ error: 'User not found.' });

    if (user.referralStatus === 'approved') return res.status(400).json({ error: 'You already have referral access.' });
    if (user.referralStatus === 'pending') return res.status(400).json({ error: 'Your application is already under review.' });

    const now = new Date();
    await db.collection('users').updateOne(
      { walletAddress },
      {
        $set: {
          referralStatus: 'pending',
          referralApplication: {
            communitySize: communitySize.trim(),
            monthlyVolume: monthlyVolume.trim(),
            message: (message || '').trim(),
            submittedAt: now,
          },
          updatedAt: now,
        },
      }
    );

    return res.status(200).json({ success: true, message: 'Application submitted — you\'ll be notified once reviewed.' });
  } catch (e) {
    console.error('[referral-apply]', e.message);
    return res.status(500).json({ error: 'Could not submit your application right now.' });
  }
}
