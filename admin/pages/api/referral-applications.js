import { connectToDatabase } from '../../lib/mongodb';
import { requireAdmin } from '../../lib/middleware';

export default async function handler(req, res) {
  const session = await requireAdmin(req, res);
  if (!session) return;

  const { db } = await connectToDatabase();

  if (req.method === 'GET') {
    const pending = await db.collection('users')
      .find({ referralStatus: 'pending' })
      .project({ walletAddress: 1, email: 1, referralApplication: 1 })
      .sort({ 'referralApplication.submittedAt': 1 })
      .toArray();
    return res.status(200).json({ pending });
  }

  if (req.method === 'POST') {
    const { walletAddress, action } = req.body; // action: 'approve' | 'reject'
    if (!walletAddress || !['approve', 'reject'].includes(action))
      return res.status(400).json({ error: 'walletAddress and a valid action required' });

    const newStatus = action === 'approve' ? 'approved' : 'rejected';
    await db.collection('users').updateOne(
      { walletAddress },
      { $set: { referralStatus: newStatus, updatedAt: new Date() } }
    );
    await db.collection('admin_logs').insertOne({
      adminEmail: session.email, action: `referral_${action}`, walletAddress, timestamp: new Date(),
    }).catch(() => {});

    return res.status(200).json({ success: true, referralStatus: newStatus });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
