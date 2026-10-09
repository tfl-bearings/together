import { connectToDatabase } from '../../lib/mongodb';
import { encrypt, isRateLimited } from '../../lib/security';
import { getSessionWallet } from '../../lib/userAuth';

// A past AlgoBot subscriber asks for their free month back. This endpoint only RECORDS the claim —
// it never grants anything. The owner checks the evidence in the admin panel and grants it there.
//
// The screenshot is encrypted at rest with the same key as KYC images, because it is a customer's
// personal wallet/payment evidence.

export const config = { api: { bodyParser: { sizeLimit: '8mb' } } };

const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;      // base58, no 0 O I l
const SOLANA_TX      = /^[1-9A-HJ-NP-Za-km-z]{64,90}$/;      // base58 signature
const EVM_TX         = /^0x[0-9a-fA-F]{64}$/;                // in case they paid on BSC instead
const IMAGE_PREFIX   = /^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=\s]+$/;
const MAX_IMAGE_CHARS = 7_000_000;                            // ~5 MB of image

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (isRateLimited(req, res, 'bot-claim', 5)) return;

  // The account is taken from the session cookie, never the body — otherwise
  // anyone could file (and use up) a free-month claim on someone else's account.
  const { solanaAddress, txHash, screenshotBase64, note } = req.body || {};
  if (typeof solanaAddress !== 'string' || !SOLANA_ADDRESS.test(solanaAddress.trim()))
    return res.status(400).json({ error: 'That does not look like a Solana wallet address. Copy it from Phantom.' });
  if (typeof txHash !== 'string' || !(SOLANA_TX.test(txHash.trim()) || EVM_TX.test(txHash.trim())))
    return res.status(400).json({ error: 'That does not look like a transaction hash. Copy it from your wallet or the explorer.' });
  if (typeof screenshotBase64 !== 'string' || !IMAGE_PREFIX.test(screenshotBase64))
    return res.status(400).json({ error: 'Please attach a screenshot (PNG, JPG or WebP).' });
  if (screenshotBase64.length > MAX_IMAGE_CHARS)
    return res.status(400).json({ error: 'That image is too large. Please send one under about 5 MB.' });

  try {
    const { db } = await connectToDatabase();
    const walletAddress = await getSessionWallet(req, db);
    if (!walletAddress) return res.status(401).json({ error: 'Please sign in first.' });
    const user = await db.collection('users').findOne({ walletAddress });
    if (!user) return res.status(404).json({ error: 'Account not found. Please sign in again.' });

    const now = new Date();
    const claims = db.collection('bot_claims');

    // One open claim per account, and a granted claim is final: the free month is once per customer.
    const mine = await claims.findOne({ walletAddress, status: { $in: ['pending', 'approved'] } });
    if (mine) {
      return res.status(409).json({
        error: mine.status === 'approved'
          ? 'Your free month has already been granted on this account.'
          : 'You already have a claim waiting to be reviewed. We will get to it shortly.',
      });
    }
    // The same proof cannot be reused on a second account.
    const used = await claims.findOne({ txHash: txHash.trim(), status: 'approved' });
    if (used) return res.status(409).json({ error: 'That transaction has already been used for a free month.' });

    await claims.insertOne({
      walletAddress,
      email: user.email || null,                 // copied at submit time so the review queue reads in one query
      solanaAddress: solanaAddress.trim(),
      txHash: txHash.trim(),
      proofImageEncrypted: encrypt(screenshotBase64),
      note: typeof note === 'string' ? note.trim().slice(0, 300) : '',
      status: 'pending',
      submittedAt: now,
    });

    return res.status(200).json({ success: true, message: 'Thanks — your claim is with us. We will review it and your free month will appear on this page once approved.' });
  } catch (e) {
    console.error('[bot-claim]', e.message);
    return res.status(500).json({ error: 'Could not send your claim right now. Please try again.' });
  }
}
