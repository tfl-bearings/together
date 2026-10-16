import { connectToDatabase } from '../../lib/mongodb';
import { verifyMessage } from 'ethers';
import { generateAccountId, generateSessionToken } from '../../lib/userAuth';
import { isRateLimited } from '../../lib/security';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (isRateLimited(req, res, 'wallet-login', 10)) return;

  const { address, signature } = req.body;
  if (!address || !signature) return res.status(400).json({ error: 'address and signature required' });

  try {
    const { db } = await connectToDatabase();
    const lowerAddress = address.toLowerCase();

    const nonceDoc = await db.collection('wallet_nonces').findOne({ address: lowerAddress });
    if (!nonceDoc || nonceDoc.expiresAt < new Date())
      return res.status(400).json({ error: 'Sign-in request expired. Please try again.' });

    const message = `Sign in to Bitget FX Markets\n\nThis signature does not cost gas and does not authorize any transaction.\n\nAddress: ${address}\nNonce: ${nonceDoc.nonce}`;

    let recovered;
    try {
      recovered = verifyMessage(message, signature);
    } catch (_) {
      return res.status(401).json({ error: 'Invalid signature.' });
    }
    if (recovered.toLowerCase() !== lowerAddress)
      return res.status(401).json({ error: 'Signature does not match the provided address.' });

    // Nonce is single-use — burn it immediately so the signature can't be replayed.
    await db.collection('wallet_nonces').deleteOne({ address: lowerAddress });

    let user = await db.collection('users').findOne({ evmAddress: lowerAddress });
    const now = new Date();

    if (!user) {
      const walletAddress = generateAccountId(); // internal account id — separate from the EVM address itself
      user = {
        walletAddress,
        evmAddress: lowerAddress,
        balanceUsdt: 0,
        frozen: false, tradingFrozen: false, withdrawalFrozen: false, banned: false,
        kycStatus: 'none',
        createdAt: now, updatedAt: now, lastSeenAt: now,
      };
      await db.collection('users').insertOne(user);
    } else {
      if (user.banned) return res.status(403).json({ error: 'This account has been banned. Contact support if you believe this is a mistake.' });
      await db.collection('users').updateOne({ walletAddress: user.walletAddress }, { $set: { lastSeenAt: now } });
    }

    const token = generateSessionToken();
    await db.collection('user_sessions').insertOne({
      token, walletAddress: user.walletAddress, evmAddress: lowerAddress,
      createdAt: now, expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
    });

    res.setHeader('Set-Cookie', `session=${token}; Path=/; HttpOnly; SameSite=Strict; Secure; Max-Age=${30*24*60*60}`);
    return res.status(200).json({ success: true, walletAddress: user.walletAddress, evmAddress: lowerAddress });

  } catch (e) {
    console.error('[wallet-login]', e.message);
    return res.status(500).json({ error: 'Could not sign in with wallet right now. Please try again.' });
  }
}
