import { connectToDatabase } from '../../lib/mongodb';
import { requireAdmin } from '../../lib/middleware';
import { decrypt } from '../lib/crypto';
import { ObjectId } from 'mongodb';

export default async function handler(req, res) {
  const session = await requireAdmin(req, res);
  if (!session) return;

  const { db } = await connectToDatabase();

  if (req.method === 'GET') {
    // List pending submissions — never return the raw encrypted/decrypted image here,
    // only enough to pick which one to open.
    const pending = await db.collection('kyc_submissions')
      .find({ status: 'pending' })
      .project({ docImageEncrypted: 0 })
      .sort({ submittedAt: 1 })
      .toArray();
    return res.status(200).json({ submissions: pending });
  }

  if (req.method === 'POST') {
    const { action, submissionId } = req.body;
    if (!submissionId) return res.status(400).json({ error: 'submissionId required' });

    const submission = await db.collection('kyc_submissions').findOne({ _id: new ObjectId(submissionId) });
    if (!submission) return res.status(404).json({ error: 'Submission not found' });

    if (action === 'view') {
      // Decrypt only on explicit, logged, admin-initiated view — not on list.
      const image = decrypt(submission.docImageEncrypted);
      await db.collection('admin_logs').insertOne({
        adminEmail: session.email, action: 'kyc_view_document', walletAddress: submission.walletAddress, timestamp: new Date(),
      }).catch(() => {});
      return res.status(200).json({ docImageBase64: image, docType: submission.docType, phone: submission.phone, walletAddress: submission.walletAddress });
    }

    if (action === 'approve') {
      const now = new Date();
      await db.collection('kyc_submissions').updateOne({ _id: submission._id }, { $set: { status: 'approved', reviewedAt: now, reviewedBy: session.email } });
      await db.collection('users').updateOne({ walletAddress: submission.walletAddress }, { $set: { kycStatus: 'approved', updatedAt: now } });
      await db.collection('admin_logs').insertOne({ adminEmail: session.email, action: 'kyc_approve', walletAddress: submission.walletAddress, timestamp: now }).catch(() => {});
      return res.status(200).json({ success: true });
    }

    if (action === 'reject') {
      const { reason } = req.body;
      const now = new Date();
      await db.collection('kyc_submissions').updateOne({ _id: submission._id }, { $set: { status: 'rejected', reviewedAt: now, reviewedBy: session.email, rejectionReason: reason || '' } });
      await db.collection('users').updateOne({ walletAddress: submission.walletAddress }, { $set: { kycStatus: 'rejected', updatedAt: now } });
      await db.collection('admin_logs').insertOne({ adminEmail: session.email, action: 'kyc_reject', walletAddress: submission.walletAddress, reason: reason || '', timestamp: now }).catch(() => {});
      return res.status(200).json({ success: true });
    }

    return res.status(400).json({ error: 'Unknown action' });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
