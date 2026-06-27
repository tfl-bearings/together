import { connectToDatabase } from '../../lib/mongodb';
import { isRateLimited } from '../../lib/security';

// Master USDT wallet address where all deposits go
const MASTER_WALLET = process.env.MASTER_USDT_WALLET || '0xd09eb9c7f1b160755de8cabb76216034cd5b42fb';

export default async function handler(req, res) {
  if (req.method === 'GET') {
    // Return deposit address and pending deposits
    const { wallet } = req.query;
    if (!wallet) return res.status(400).json({ error: 'wallet required' });

    try {
      const { db } = await connectToDatabase();
      const pending = await db.collection('deposits')
        .find({ walletAddress: wallet })
        .sort({ createdAt: -1 })
        .limit(20)
        .toArray();

      return res.status(200).json({ masterWallet: MASTER_WALLET, deposits: pending });
    } catch (e) {
      return res.status(500).json({ error: e.message });
    }
  }

  if (req.method === 'POST') {
    // User submits deposit notification (tx hash they sent)
    if (isRateLimited(req, res, 'deposit', 5)) return;

    const { walletAddress, txHash, amountUsdt, network = 'BNB Smart Chain (BEP-20)' } = req.body;
    if (!walletAddress || !txHash || !amountUsdt)
      return res.status(400).json({ error: 'walletAddress, txHash, amountUsdt required' });

    const amount = parseFloat(amountUsdt);
    if (isNaN(amount) || amount <= 0)
      return res.status(400).json({ error: 'Invalid amount' });

    try {
      const { db } = await connectToDatabase();

      // Check for duplicate tx hash
      const existing = await db.collection('deposits').findOne({ txHash });
      if (existing) return res.status(400).json({ error: 'This transaction has already been submitted.' });

      // Ensure user exists
      const user = await db.collection('users').findOne({ walletAddress });
      if (!user) return res.status(404).json({ error: 'User not found. Please connect your wallet first.' });

      // Record deposit as pending — admin confirms and credits balance
      await db.collection('deposits').insertOne({
        walletAddress,
        txHash,
        amountUsdt: amount,
        network,
        status: 'pending',
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      return res.status(200).json({
        success: true,
        message: 'Deposit submitted. Your balance will be credited after verification (usually within 30 minutes).',
      });

    } catch (e) {
      return res.status(500).json({ error: e.message });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
