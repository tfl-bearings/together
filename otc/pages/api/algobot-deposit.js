import { connectToDatabase } from '../../lib/mongodb';
import { isRateLimited } from '../../lib/security';
import { getSessionWallet } from '../../lib/userAuth';
import { deriveWallet } from '../../lib/depositWallet';

// Completely separate from the main OTC deposit system (deposit.js), on
// purpose — this funds algoBotBalance only, which only AlgoBot ever
// touches. The regular OTC balance (balanceUsdt) stays on the simple
// shared-address model; it never needed per-user addresses.

const BSCSCAN_API_KEY = process.env.BSCSCAN_API_KEY || '';
const USDT_CONTRACT = '0x55d398326f99059ff775485246999027b3197955';
const AMOUNT_TOLERANCE = 0.01;

async function verifyBscTransaction(txHash, expectedAmountUsdt, userAddress) {
  const result = { verified: false, reason: '', actualAmount: 0 };
  try {
    const receiptUrl = `https://api.bscscan.com/api?module=transaction&action=gettxreceiptstatus&txhash=${txHash}${BSCSCAN_API_KEY ? `&apikey=${BSCSCAN_API_KEY}` : ''}`;
    const receiptRes = await fetch(receiptUrl, { signal: AbortSignal.timeout(8000) });
    const receiptData = await receiptRes.json();
    if (receiptData.result?.status !== '1') {
      result.reason = 'Transaction failed or not yet confirmed on BSC. Please wait for confirmation.';
      return result;
    }

    const transferUrl = `https://api.bscscan.com/api?module=account&action=tokentx&contractaddress=${USDT_CONTRACT}&address=${userAddress}&txhash=${txHash}&apikey=${BSCSCAN_API_KEY || 'YourApiKeyToken'}`;
    const transferRes = await fetch(transferUrl, { signal: AbortSignal.timeout(8000) });
    const transferData = await transferRes.json();
    const transfers = transferData.result;

    if (!Array.isArray(transfers) || transfers.length === 0) {
      result.reason = 'Could not verify USDT amount automatically. Submitted for manual review.';
      result.needsManualReview = true;
      return result;
    }

    const relevantTransfer = transfers.find(t =>
      t.to?.toLowerCase() === userAddress &&
      t.contractAddress?.toLowerCase() === USDT_CONTRACT.toLowerCase()
    );
    if (!relevantTransfer) {
      result.reason = `No USDT transfer to your AlgoBot deposit address found in this transaction.`;
      return result;
    }

    const actualAmount = parseFloat(relevantTransfer.value) / 1e18;
    result.actualAmount = actualAmount;
    const minAccepted = expectedAmountUsdt * (1 - AMOUNT_TOLERANCE);
    if (actualAmount < minAccepted) {
      result.reason = `Amount mismatch. You claimed $${expectedAmountUsdt} but we detected $${actualAmount.toFixed(2)}.`;
      return result;
    }

    result.verified = true;
    result.reason = 'Verified';
    return result;
  } catch (e) {
    console.error('[algobot-deposit] verification error:', e.message);
    result.reason = 'Automated verification is temporarily unavailable. Submitted for manual review.';
    result.needsManualReview = true;
    return result;
  }
}

export default async function handler(req, res) {
  if (req.method === 'GET') {
    const { wallet } = req.query;
    if (!wallet) return res.status(400).json({ error: 'wallet required' });

    try {
      const { db } = await connectToDatabase();
      const user = await db.collection('users').findOne({ walletAddress: wallet });
      if (!user) return res.status(404).json({ error: 'User not found.' });

      let algoBotDepositAddress = user.algoBotDepositAddress || '';
      if (!algoBotDepositAddress) {
        const counterDoc = await db.collection('platform_config').findOneAndUpdate(
          { key: 'next_algobot_deposit_index' },
          { $inc: { value: 1 } },
          { upsert: true, returnDocument: 'after' }
        );
        const index = counterDoc.value;
        const derived = deriveWallet(index);
        algoBotDepositAddress = derived.address;
        await db.collection('users').updateOne(
          { walletAddress: wallet },
          { $set: { algoBotDepositAddress, algoBotDepositAddressIndex: index, updatedAt: new Date() } }
        );
      }

      const deposits = await db.collection('algobot_deposits')
        .find({ walletAddress: wallet }).sort({ createdAt: -1 }).limit(20).toArray();

      return res.status(200).json({ algoBotDepositAddress, algoBotBalance: user.algoBotBalance || 0, deposits });
    } catch (e) {
      return res.status(500).json({ error: e.message });
    }
  }

  if (req.method === 'POST') {
    if (isRateLimited(req, res, 'algobot-deposit', 5)) return;

    const { txHash, amountUsdt } = req.body;
    if (!txHash || !amountUsdt)
      return res.status(400).json({ error: 'txHash and amountUsdt required' });
    if (!txHash.startsWith('0x') || txHash.length < 60)
      return res.status(400).json({ error: 'Invalid transaction hash format.' });

    const amount = parseFloat(amountUsdt);
    if (isNaN(amount) || amount <= 0) return res.status(400).json({ error: 'Invalid amount' });

    try {
      const { db } = await connectToDatabase();

      // Which account gets credited — from the session cookie, not the body.
      const walletAddress = await getSessionWallet(req, db);
      if (!walletAddress) return res.status(401).json({ error: 'Please log in first.' });

      const existing = await db.collection('algobot_deposits').findOne({ txHash: txHash.toLowerCase() });
      if (existing) return res.status(400).json({ error: 'This transaction has already been submitted.' });

      const user = await db.collection('users').findOne({ walletAddress });
      if (!user) return res.status(404).json({ error: 'User not found.' });

      const userAddress = (user.algoBotDepositAddress || '').toLowerCase();
      if (!userAddress) return res.status(400).json({ error: 'No AlgoBot deposit address on file yet — refresh the page to generate one.' });

      const verification = await verifyBscTransaction(txHash.toLowerCase(), amount, userAddress);

      await db.collection('algobot_deposits').insertOne({
        walletAddress, txHash: txHash.toLowerCase(),
        amountUsdt: verification.actualAmount || amount, claimedAmount: amount,
        bscVerified: verification.verified, verificationReason: verification.reason,
        status: verification.verified ? 'approved' : 'pending',
        needsManualReview: verification.needsManualReview || false,
        createdAt: new Date(), updatedAt: new Date(),
      });

      if (verification.verified) {
        const creditAmount = verification.actualAmount || amount;
        await db.collection('users').updateOne(
          { walletAddress },
          { $inc: { algoBotBalance: creditAmount }, $set: { updatedAt: new Date() } }
        );
        return res.status(200).json({ success: true, autoVerified: true, credited: creditAmount, message: `✓ $${creditAmount.toFixed(2)} USDT credited to your AlgoBot balance!` });
      }

      return res.status(200).json({
        success: true, autoVerified: false,
        message: verification.needsManualReview
          ? `Submitted for manual review. Reason: ${verification.reason}.`
          : `Could not verify: ${verification.reason}`,
      });
    } catch (e) {
      console.error('[algobot-deposit]', e);
      return res.status(500).json({ error: e.message });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
