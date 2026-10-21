import { connectToDatabase } from '../../lib/mongodb';
import { getSessionWallet } from '../../lib/userAuth';
import crypto from 'crypto';

function generateReferralCode() {
  return crypto.randomBytes(4).toString('hex').toUpperCase();
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { db } = await connectToDatabase();
    // Session account only; ?wallet= is ignored (see dashboard.js).
    const wallet = await getSessionWallet(req, db);
    if (!wallet) return res.status(401).json({ error: 'Please log in.' });
    let user = await db.collection('users').findOne({ walletAddress: wallet });
    if (!user) return res.status(404).json({ error: 'User not found.' });

    // Accounts created before the referral system existed never got a code —
    // generate one now, the same lazy pattern used for deposit addresses.
    // Every user gets a code regardless of application status; it just isn't
    // usable or shown until they're approved (checked below and in signup.js).
    if (!user.referralCode) {
      let code = generateReferralCode();
      while (await db.collection('users').findOne({ referralCode: code })) code = generateReferralCode();
      await db.collection('users').updateOne({ walletAddress: wallet }, { $set: { referralCode: code, updatedAt: new Date() } });
      user.referralCode = code;
    }

    const referralStatus = user.referralStatus || 'none';
    if (referralStatus !== 'approved') {
      return res.status(200).json({ referralStatus, application: user.referralApplication || null });
    }

    const [referredUsers, recentEarnings, cfgDoc] = await Promise.all([
      db.collection('users').find({ referredBy: wallet })
        .project({ email: 1, createdAt: 1, balanceUsdt: 1 }).sort({ createdAt: -1 }).toArray(),
      db.collection('referral_earnings').find({ walletAddress: wallet }).sort({ creditedAt: -1 }).limit(20).toArray(),
      db.collection('platform_config').findOne({ key: 'referral_commission_percent' }),
    ]);

    return res.status(200).json({
      referralStatus: 'approved',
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
