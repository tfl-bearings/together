import { connectToDatabase } from '../../lib/mongodb';
import { encrypt, isRateLimited } from '../../lib/security';
import { getSessionWallet } from '../../lib/userAuth';

// Accepts a base64 image, so the default 1MB body limit needs raising.
export const config = { api: { bodyParser: { sizeLimit: '8mb' } } };

const VALID_DOC_TYPES = ['passport', 'drivers_license', 'national_id'];

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (isRateLimited(req, res, 'kyc-submit', 5)) return;

  const { docType, docImageBase64, phone } = req.body;
  if (!docType || !docImageBase64 || !phone)
    return res.status(400).json({ error: 'docType, docImageBase64 and phone are all required' });
  if (!VALID_DOC_TYPES.includes(docType))
    return res.status(400).json({ error: `docType must be one of: ${VALID_DOC_TYPES.join(', ')}` });
  if (!/^\+?[0-9\s\-()]{7,20}$/.test(phone))
    return res.status(400).json({ error: 'Please provide a valid phone number.' });

  try {
    const { db } = await connectToDatabase();

    // Whose KYC this is — from the session cookie, not the body.
    const walletAddress = await getSessionWallet(req, db);
    if (!walletAddress) return res.status(401).json({ error: 'Please log in first.' });

    const user = await db.collection('users').findOne({ walletAddress });
    if (!user) return res.status(404).json({ error: 'User not found.' });
    if (user.kycStatus === 'approved')
      return res.status(400).json({ error: 'You are already KYC-verified.' });

    const now = new Date();

    // Document image is encrypted at rest and lives in its own collection —
    // never embedded in the main users document, never returned by any
    // general user-listing endpoint.
    await db.collection('kyc_submissions').insertOne({
      walletAddress,
      docType,
      docImageEncrypted: encrypt(docImageBase64),
      phone, // collected, not OTP-verified — for support contact only
      status: 'pending',
      submittedAt: now,
    });

    await db.collection('users').updateOne(
      { walletAddress },
      { $set: { kycStatus: 'pending', kycPhone: phone, updatedAt: now } }
    );

    return res.status(200).json({ success: true, kycStatus: 'pending', message: 'Submitted for review. This is required once, before your first withdrawal.' });

  } catch (e) {
    console.error('[kyc-submit]', e.message);
    return res.status(500).json({ error: 'Could not submit KYC right now. Please try again.' });
  }
}
