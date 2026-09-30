import { connectToDatabase } from '../../lib/mongodb';
import { isRateLimited } from '../../lib/security';
import { getSessionWallet } from '../../lib/userAuth';

// Manages a user's optional withdrawal allow-list. When the list is non-empty,
// withdraw.js only lets funds go to an address on it — so a stolen session can't
// send the balance to an attacker's own address. Always scoped to the logged-in
// account from the session cookie, never a body-supplied wallet.

const EVM = /^0x[a-fA-F0-9]{40}$/;
const MAX_ADDRESSES = 20;

export default async function handler(req, res) {
  try {
    const { db } = await connectToDatabase();
    const walletAddress = await getSessionWallet(req, db);
    if (!walletAddress) return res.status(401).json({ error: 'Please log in first.' });

    if (req.method === 'GET') {
      const user = await db.collection('users').findOne({ walletAddress }, { projection: { withdrawalAllowlist: 1 } });
      return res.status(200).json({ allowlist: Array.isArray(user?.withdrawalAllowlist) ? user.withdrawalAllowlist : [] });
    }

    if (req.method === 'POST') {
      if (isRateLimited(req, res, 'withdraw-allowlist', 20)) return;
      const { action, address } = req.body;
      const addr = String(address || '').trim();
      if (!['add', 'remove'].includes(action)) return res.status(400).json({ error: 'action must be add or remove' });
      if (!EVM.test(addr)) return res.status(400).json({ error: 'Enter a valid BEP-20 (BSC) address (0x + 40 hex).' });

      const user = await db.collection('users').findOne({ walletAddress }, { projection: { withdrawalAllowlist: 1 } });
      const current = Array.isArray(user?.withdrawalAllowlist) ? user.withdrawalAllowlist : [];

      if (action === 'add') {
        if (current.map(a => String(a).toLowerCase()).includes(addr.toLowerCase()))
          return res.status(400).json({ error: 'That address is already on your allow-list.' });
        if (current.length >= MAX_ADDRESSES)
          return res.status(400).json({ error: `You can have at most ${MAX_ADDRESSES} allow-listed addresses.` });
        await db.collection('users').updateOne(
          { walletAddress },
          { $push: { withdrawalAllowlist: addr }, $set: { updatedAt: new Date() } }
        );
      } else {
        await db.collection('users').updateOne(
          { walletAddress },
          { $pull: { withdrawalAllowlist: addr }, $set: { updatedAt: new Date() } }
        );
      }

      const updated = await db.collection('users').findOne({ walletAddress }, { projection: { withdrawalAllowlist: 1 } });
      return res.status(200).json({ success: true, allowlist: updated?.withdrawalAllowlist || [] });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (e) {
    console.error('[withdraw-allowlist]', e.message);
    return res.status(500).json({ error: 'Could not update your withdrawal allow-list right now.' });
  }
}
