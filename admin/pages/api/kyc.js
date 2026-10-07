import { connectToDatabase } from '../../lib/mongodb';
import { requireAdmin } from '../../lib/middleware';
import { ObjectId } from 'mongodb';
import crypto from 'crypto';

// Inlined here (not a separate lib file) so this route has zero local-file
// dependencies beyond itself — one less thing that can fail to upload.
// Must mirror otc/lib/security.js's encrypt() exactly, and ENCRYPTION_KEY
// must be set to the SAME value on both the otc and admin Vercel projects.
function getEncryptionKey() {
  const key = process.env.ENCRYPTION_KEY;
  if (!key || key.length < 32) {
    throw new Error('ENCRYPTION_KEY env var is missing or too short (32+ chars required).');
  }
  return key;
}
function decrypt(encryptedData) {
  const [ivHex, authTagHex, encryptedHex] = encryptedData.split(':');
  const key = crypto.createHash('sha256').update(getEncryptionKey()).digest();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));
  return Buffer.concat([
    decipher.update(Buffer.from(encryptedHex, 'hex')),
    decipher.final(),
  ]).toString('utf8');
}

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
    // Attach each customer's email so the reviewer sees who it is (one query for the whole page).
    const wallets = [...new Set(pending.map(s => s.walletAddress))];
    const emailBy = new Map(
      (wallets.length ? await db.collection('users').find({ walletAddress: { $in: wallets } }).project({ walletAddress: 1, email: 1 }).toArray() : [])
        .map(u => [u.walletAddress, u.email || null])
    );
    return res.status(200).json({ submissions: pending.map(s => ({ ...s, email: emailBy.get(s.walletAddress) || null })) });
  }

  if (req.method === 'POST') {
    const { action, submissionId } = req.body;
    if (!submissionId) return res.status(400).json({ error: 'submissionId required' });

    const submission = await db.collection('kyc_submissions').findOne({ _id: new ObjectId(submissionId) });
    if (!submission) return res.status(404).json({ error: 'Submission not found' });

    if (action === 'view') {
      // Decrypt only on explicit, logged, admin-initiated view — not on list.
      let image;
      try {
        image = decrypt(submission.docImageEncrypted);
      } catch (e) {
        console.error('[kyc view] decrypt failed for', submissionId, ':', e.message);
        // Most likely cause: this document was encrypted before ENCRYPTION_KEY
        // was set to its current value — the old ciphertext can't be read with
        // a different key, and there's no way to recover it. A re-submission
        // is the only fix for THAT specific document going forward.
        return res.status(500).json({ error: 'Could not decrypt this document. If it was submitted before ENCRYPTION_KEY was configured, it may need to be re-submitted — the old data cannot be recovered with a different key.' });
      }
      await db.collection('admin_logs').insertOne({
        adminEmail: session.email, action: 'kyc_view_document', walletAddress: submission.walletAddress, timestamp: new Date(),
      }).catch(() => {});
      const owner = await db.collection('users').findOne({ walletAddress: submission.walletAddress }, { projection: { email: 1 } });
      return res.status(200).json({ docImageBase64: image, docType: submission.docType, phone: submission.phone, walletAddress: submission.walletAddress, email: owner?.email || null });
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
