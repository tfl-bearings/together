import { connectToDatabase } from '../../lib/mongodb';
import { isRateLimited } from '../../lib/security';
import { getSessionWallet } from '../../lib/userAuth';

const BSCSCAN_API_KEY = process.env.BSCSCAN_API_KEY || '';

// USDT BEP-20 contract address on BSC
const USDT_CONTRACT = '0x55d398326f99059ff775485246999027b3197955';

// Allowed amount tolerance: 1% — handles minor fee deductions
const AMOUNT_TOLERANCE = 0.01;

async function verifyBscTransaction(txHash, expectedAmountUsdt, masterWallet) {
  const result = { verified: false, reason: '', actualAmount: 0 };

  try {
    // Step 1 — Check tx receipt status (confirmed or not)
    const receiptUrl = `https://api.bscscan.com/api?module=transaction&action=gettxreceiptstatus&txhash=${txHash}${BSCSCAN_API_KEY ? `&apikey=${BSCSCAN_API_KEY}` : ''}`;
    const receiptRes = await fetch(receiptUrl, { signal: AbortSignal.timeout(8000) });
    const receiptData = await receiptRes.json();

    if (receiptData.result?.status !== '1') {
      result.reason = 'Transaction failed or not yet confirmed on BSC. Please wait for confirmation.';
      return result;
    }

    // Step 2 — Get BEP-20 token transfer logs for this tx
    const transferUrl = `https://api.bscscan.com/api?module=account&action=tokentx&contractaddress=${USDT_CONTRACT}&address=${masterWallet}&txhash=${txHash}&apikey=${BSCSCAN_API_KEY || 'YourApiKeyToken'}`;
    const transferRes = await fetch(transferUrl, { signal: AbortSignal.timeout(8000) });
    const transferData = await transferRes.json();

    const transfers = transferData.result;

    if (!Array.isArray(transfers) || transfers.length === 0) {
      // Fallback: check by tx hash directly
      const txUrl = `https://api.bscscan.com/api?module=proxy&action=eth_getTransactionByHash&txhash=${txHash}${BSCSCAN_API_KEY ? `&apikey=${BSCSCAN_API_KEY}` : ''}`;
      const txRes = await fetch(txUrl, { signal: AbortSignal.timeout(8000) });
      const txData = await txRes.json();

      if (!txData.result) {
        result.reason = 'Transaction not found on BSC. Please check the tx hash and try again.';
        return result;
      }

      // Check if it's going to master wallet at least
      const toAddr = (txData.result.to || '').toLowerCase();
      if (toAddr !== USDT_CONTRACT.toLowerCase()) {
        result.reason = 'Transaction is not a USDT transfer. Please send USDT (BEP-20) only.';
        return result;
      }

      result.reason = 'Could not verify USDT amount automatically. Deposit submitted for manual review.';
      result.needsManualReview = true;
      result.verified = false;
      return result;
    }

    // Step 3 — Find transfer going to our master wallet
    const relevantTransfer = transfers.find(t =>
      t.to?.toLowerCase() === masterWallet &&
      t.contractAddress?.toLowerCase() === USDT_CONTRACT.toLowerCase()
    );

    if (!relevantTransfer) {
      result.reason = `No USDT transfer to our wallet found in this transaction. Make sure you sent to: ${masterWallet}`;
      return result;
    }

    // Record who actually sent the funds on-chain. This is the only signal
    // that ties a shared-address deposit to a real person, and the handler
    // uses it to decide whether the deposit can be auto-credited or must go to
    // manual review (see the sender check below).
    result.fromAddress = (relevantTransfer.from || '').toLowerCase();

    // Step 4 — Check amount (USDT has 18 decimals on BSC)
    const actualAmount = parseFloat(relevantTransfer.value) / 1e18;
    result.actualAmount = actualAmount;

    const minAccepted = expectedAmountUsdt * (1 - AMOUNT_TOLERANCE);
    const maxAccepted = expectedAmountUsdt * (1 + AMOUNT_TOLERANCE);

    if (actualAmount < minAccepted) {
      result.reason = `Amount mismatch. You claimed $${expectedAmountUsdt} USDT but we detected $${actualAmount.toFixed(2)} USDT. Please enter the correct amount.`;
      return result;
    }

    if (actualAmount > maxAccepted * 2) {
      // User sent more than claimed — credit what was actually sent
      result.actualAmount = actualAmount;
    }

    result.verified = true;
    result.reason = 'Verified';
    return result;

  } catch (e) {
    console.error('[deposit] verification error:', e.message); // real detail stays server-side only
    result.reason = 'Automated verification is temporarily unavailable. Your deposit was submitted for manual review.';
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
      const addrDoc = await db.collection('platform_config').findOne({ key: 'deposit_addresses' });
      const masterWallet = addrDoc?.value?.BSC || '';

      const deposits = await db.collection('deposits')
        .find({ walletAddress: wallet })
        .sort({ createdAt: -1 })
        .limit(20)
        .toArray();

      return res.status(200).json({ masterWallet, deposits });
    } catch (e) {
      return res.status(500).json({ error: e.message });
    }
  }

  if (req.method === 'POST') {
    if (isRateLimited(req, res, 'deposit', 5)) return;

    const { txHash, amountUsdt, network = 'BNB Smart Chain (BEP-20)', screenshot } = req.body;
    if (!txHash || !amountUsdt)
      return res.status(400).json({ error: 'txHash and amountUsdt required' });

    // Validate screenshot if provided (base64 data URL, max ~5MB)
    let screenshotData = null;
    if (screenshot && typeof screenshot === 'string') {
      if (!screenshot.startsWith('data:image/')) {
        return res.status(400).json({ error: 'Invalid screenshot format. Must be an image.' });
      }
      if (screenshot.length > 7 * 1024 * 1024) {
        return res.status(400).json({ error: 'Screenshot too large. Max 5 MB.' });
      }
      screenshotData = screenshot;
    }

    if (!txHash.startsWith('0x') || txHash.length < 60)
      return res.status(400).json({ error: 'Invalid transaction hash format. BSC tx hashes start with 0x.' });

    const amount = parseFloat(amountUsdt);
    if (isNaN(amount) || amount <= 0)
      return res.status(400).json({ error: 'Invalid amount' });

    try {
      const { db } = await connectToDatabase();

      // Which account gets credited — from the session cookie, not the body.
      const walletAddress = await getSessionWallet(req, db);
      if (!walletAddress) return res.status(401).json({ error: 'Please log in first.' });

      const addrDoc = await db.collection('platform_config').findOne({ key: 'deposit_addresses' });
      const masterWallet = (addrDoc?.value?.BSC || '').toLowerCase();
      if (!masterWallet)
        return res.status(503).json({ error: 'Deposits are temporarily unavailable — no deposit address configured yet. Please try again shortly.' });

      // Duplicate check
      const existing = await db.collection('deposits').findOne({ txHash: txHash.toLowerCase() });
      if (existing) return res.status(400).json({ error: 'This transaction has already been submitted.' });

      const user = await db.collection('users').findOne({ walletAddress });
      if (!user) return res.status(404).json({ error: 'User not found. Please connect your wallet first.' });

      // Verify on BSC
      const verification = await verifyBscTransaction(txHash.toLowerCase(), amount, masterWallet);

      // A deposit is auto-credited ONLY when the on-chain sender provably
      // belongs to this account — the tx's `from` must equal the wallet the
      // user authenticated with. Without this check, anyone could paste another
      // person's BscScan tx hash and have those funds credited to their own
      // balance. Accounts with no on-chain identity (email sign-ups), and
      // deposits sent from a different wallet, can't be auto-attributed, so they
      // go to manual review where an admin checks the recorded sender address.
      const senderMatches = Boolean(
        verification.fromAddress &&
        user.evmAddress &&
        verification.fromAddress === user.evmAddress.toLowerCase()
      );
      const autoCredit = verification.verified && senderMatches;

      let reason = verification.reason;
      let needsManualReview = verification.needsManualReview || false;
      if (verification.verified && !senderMatches) {
        needsManualReview = true;
        reason = user.evmAddress
          ? 'Funds were sent from an address that is not your account wallet — held for manual review.'
          : 'Automatic sender verification is not available for this account type — held for manual review.';
      }

      const depositDoc = {
        walletAddress,
        txHash: txHash.toLowerCase(),
        amountUsdt: verification.actualAmount || amount,
        claimedAmount: amount,
        network,
        fromAddress: verification.fromAddress || null,
        senderMatches,
        bscVerified: verification.verified,
        verificationReason: reason,
        screenshot: screenshotData,
        status: autoCredit ? 'approved' : 'pending',
        needsManualReview,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      await db.collection('deposits').insertOne(depositDoc);

      // Auto-credit only when verified AND the sender matches this account.
      if (autoCredit) {
        const creditAmount = verification.actualAmount || amount;
        await db.collection('users').updateOne(
          { walletAddress },
          { $inc: { balanceUsdt: creditAmount }, $set: { updatedAt: new Date() } }
        );

        return res.status(200).json({
          success: true,
          autoVerified: true,
          credited: creditAmount,
          message: `✓ Deposit verified and $${creditAmount.toFixed(2)} USDT credited to your balance instantly!`,
        });
      }

      // Not auto-credited — pending manual review
      return res.status(200).json({
        success: true,
        autoVerified: false,
        message: needsManualReview
          ? `Deposit submitted for manual review. Reason: ${reason}. Usually credited within 30 minutes.`
          : `Deposit could not be verified: ${reason}`,
      });

    } catch (e) {
      console.error('[deposit]', e);
      return res.status(500).json({ error: e.message });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
}

export const config = { api: { bodyParser: { sizeLimit: '8mb' } } };
