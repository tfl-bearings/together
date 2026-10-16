import { connectToDatabase } from '../../lib/mongodb';
import crypto from 'crypto';
import { isRateLimited } from '../../lib/security';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (isRateLimited(req, res, 'wallet-nonce', 10)) return;

  const { address } = req.body;
  if (!address || !/^0x[a-fA-F0-9]{40}$/.test(address))
    return res.status(400).json({ error: 'Valid EVM address required' });

  try {
    const { db } = await connectToDatabase();
    const nonce = crypto.randomBytes(16).toString('hex');
    const now = new Date();

    // One nonce per address, single-use, short-lived — overwrite any previous unused one.
    await db.collection('wallet_nonces').updateOne(
      { address: address.toLowerCase() },
      { $set: { nonce, createdAt: now, expiresAt: new Date(now.getTime() + 5 * 60 * 1000) } },
      { upsert: true }
    );

    const message = `Sign in to Bitget FX Markets\n\nThis signature does not cost gas and does not authorize any transaction.\n\nAddress: ${address}\nNonce: ${nonce}`;
    return res.status(200).json({ message });
  } catch (e) {
    console.error('[wallet-nonce]', e.message);
    return res.status(500).json({ error: 'Could not start wallet sign-in. Please try again.' });
  }
}
