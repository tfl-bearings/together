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
    try {
      const { db } = await connectToDatabase();
      // Session account only; ?wallet= is ignored (see dashboard.js).
      const wallet = await getSessionWallet(req, db);
      if (!wallet) return res.status(401).json({ error: 'Please log in.' });
      const addrDoc = await db.collection('platform_config').findOne({ key: 'deposit_addresses' });
      const addresses = addrDoc?.value || {};
      const bsc = addresses.BSC || '0x58333fc3cf69aca50b5911bb4b6a4593fc7c5971';
      const tron = addresses.TRON || 'TVAoqNSwPNXqqp6GXXyWWx2PZuMFcPKPnX';

      const deposits = await db.collection('deposits')
        .find({ walletAddress: wallet })
        .sort({ createdAt: -1 })
        .limit(20)
        .toArray();

      return res.status(200).json({ masterWallet: bsc, tronWallet: tron, deposits });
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

    const isTron = network === 'TRON (TRC-20)';
    if (isTron) {
      if (!/^[a-fA-F0-9]{64}$/.test(txHash.trim()))
        return res.status(400).json({ error: 'Invalid TRC-20 transaction hash. It should be a 64-character hex string.' });
    } else {
      if (!txHash.startsWith('0x') || txHash.length < 60)
        return res.status(400).json({ error: 'Invalid transaction hash format. BSC tx hashes start with 0x.' });
    }

    const amount = parseFloat(amountUsdt);
    if (isNaN(amount) || amount <= 0)
      return res.status(400).json({ error: 'Invalid amount' });

    try {
      const { db } = await connectToDatabase();

      // Which account gets credited — from the session cookie, not the body.
      const walletAddress = await getSessionWallet(req, db);
      if (!walletAddress) return res.status(401).json({ error: 'Please log in first.' });

      const addrDoc = await db.collection('platform_config').findOne({ key: 'deposit_addresses' });
      const addresses = addrDoc?.value || {};
      const masterWallet = isTron
        ? (addresses.TRON || 'TVAoqNSwPNXqqp6GXXyWWx2PZuMFcPKPnX')
        : (addresses.BSC || '0x58333fc3cf69aca50b5911bb4b6a4593fc7c5971').toLowerCase();
      if (!masterWallet)
        return res.status(503).json({ error: 'Deposits are temporarily unavailable — no deposit address configured yet. Please try again shortly.' });

      // Duplicate check
      const normalizedHash = isTron ? txHash.trim().toLowerCase() : txHash.toLowerCase();
      const existing = await db.collection('deposits').findOne({ txHash: normalizedHash });
      if (existing) return res.status(400).json({ error: 'This transaction has already been submitted.' });

      const user = await db.collection('users').findOne({ walletAddress });
      if (!user) return res.status(404).json({ error: 'User not found. Please connect your wallet first.' });

      let verification, senderMatches, autoCredit, reason, needsManualReview;

      if (isTron) {
        // TRC-20 deposits always go to manual review (no TronScan auto-verify yet)
        verification = { verified: false, reason: 'TRC-20 deposits require manual verification.' };
        senderMatches = false;
        autoCredit = false;
        reason = 'TRC-20 deposits require manual verification.';
        needsManualReview = true;
      } else {
        verification = await verifyBscTransaction(normalizedHash, amount, masterWallet);
        senderMatches = Boolean(
          verification.fromAddress &&
          user.evmAddress &&
          verification.fromAddress === user.evmAddress.toLowerCase()
        );
        autoCredit = verification.verified && senderMatches;
        reason = verification.reason;
        needsManualReview = verification.needsManualReview || false;
        if (verification.verified && !senderMatches) {
          needsManualReview = true;
          reason = user.evmAddress
            ? 'Funds were sent from an address that is not your account wallet — held for manual review.'
            : 'Automatic sender verification is not available for this account type — held for manual review.';
        }
      }

      const depositDoc = {
        walletAddress,
        txHash: normalizedHash,
        amountUsdt: verification.actualAmount || amount,
        claimedAmount: amount,
        network,
        fromAddress: verification.fromAddress || null,
        senderMatches,
        bscVerified: !isTron && verification.verified,
        verificationReason: reason,
        screenshot: screenshotData,
        status: autoCredit ? 'approved' : 'pending',
        needsManualReview,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      await db.collection('deposits').insertOne(depositDoc);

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
          message: `Deposit verified and $${creditAmount.toFixed(2)} USDT credited to your balance instantly!`,
        });
      }

      return res.status(200).json({
        success: true,
        autoVerified: false,
        message: needsManualReview
          ? `Deposit submitted for manual review. ${reason} Usually credited within 30 minutes.`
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
