import { connectToDatabase } from '../../lib/mongodb';
import { isRateLimited } from '../../lib/security';
import { getSessionWallet } from '../../lib/userAuth';

const BSCSCAN_API_KEY = process.env.BSCSCAN_API_KEY || '';

// USDT BEP-20 contract address on BSC
const USDT_CONTRACT = '0x55d398326f99059ff775485246999027b3197955';

// Allowed amount tolerance: 1% — handles minor fee deductions
const AMOUNT_TOLERANCE = 0.01;

// Payment screenshot: a real PNG/JPEG/WebP, sent as a data URL. The wallet
// page shrinks photos before upload; this cap keeps the request under
// Vercel's 4.5 MB body limit with room to spare.
const MAX_SCREENSHOT_CHARS = 4 * 1024 * 1024;
const IMAGE_SIGNATURES = {
  png: b => b.length > 8 && b.readUInt32BE(0) === 0x89504e47,
  jpeg: b => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  webp: b => b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP',
};
// Returns { data } for a valid image, { error } for a bad one, {} for none.
function parseScreenshot(screenshot) {
  if (screenshot === undefined || screenshot === null || screenshot === '') return {};
  if (typeof screenshot !== 'string') return { error: 'Invalid screenshot. Please upload a PNG or JPG image.' };
  if (screenshot.length > MAX_SCREENSHOT_CHARS) return { error: 'Screenshot too large. Please upload a smaller image.' };
  const m = /^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/]+=*)$/.exec(screenshot);
  if (!m) return { error: 'Invalid screenshot. Please upload a PNG or JPG image.' };
  const kind = m[1] === 'jpg' ? 'jpeg' : m[1];
  if (!IMAGE_SIGNATURES[kind](Buffer.from(m[2], 'base64'))) return { error: 'That file is not a readable image. Please upload a PNG or JPG screenshot.' };
  return { data: screenshot };
}

// Deposits sent with a screenshot but no tx hash can't be matched or
// de-duplicated automatically, so each account may have only a few waiting.
const MAX_PENDING_WITHOUT_HASH = 3;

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

      // Screenshots stay out of the history list (they can be MBs each).
      const deposits = await db.collection('deposits').aggregate([
        { $match: { walletAddress: wallet } },
        { $sort: { createdAt: -1 } },
        { $limit: 20 },
        { $addFields: { hasScreenshot: { $eq: [{ $type: '$screenshot' }, 'string'] } } },
        { $project: { screenshot: 0 } },
      ]).toArray();

      return res.status(200).json({ masterWallet: bsc, tronWallet: tron, deposits });
    } catch (e) {
      return res.status(500).json({ error: e.message });
    }
  }

  if (req.method === 'POST') {
    if (isRateLimited(req, res, 'deposit', 5)) return;

    const { amountUsdt, network = 'BNB Smart Chain (BEP-20)', screenshot } = req.body;
    // Proof of payment: the tx hash, a screenshot, or both. Without a hash the
    // deposit can only be checked by hand, so it always goes to manual review.
    const txHash = typeof req.body.txHash === 'string' ? req.body.txHash.trim() : '';

    const amount = parseFloat(amountUsdt);
    if (isNaN(amount) || amount <= 0)
      return res.status(400).json({ error: 'Enter the amount of USDT you sent.' });

    const shot = parseScreenshot(screenshot);
    if (shot.error) return res.status(400).json({ error: shot.error });
    const screenshotData = shot.data || null;
    if (!txHash && !screenshotData)
      return res.status(400).json({ error: 'Add the transaction hash or upload a payment screenshot, so we can find your payment.' });

    const isTron = network === 'TRON (TRC-20)';
    if (txHash) {
      if (isTron) {
        if (!/^[a-fA-F0-9]{64}$/.test(txHash))
          return res.status(400).json({ error: 'Invalid TRC-20 transaction hash. It should be a 64-character hex string. You can leave it empty and upload a screenshot instead.' });
      } else if (!/^0x[a-fA-F0-9]{64}$/.test(txHash)) {
        return res.status(400).json({ error: 'Invalid BSC transaction hash. It starts with 0x followed by 64 letters/numbers. You can leave it empty and upload a screenshot instead.' });
      }
    }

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

      const normalizedHash = txHash.toLowerCase();
      if (normalizedHash) {
        // Duplicate check (only a hash identifies a payment).
        const existing = await db.collection('deposits').findOne({ txHash: normalizedHash });
        if (existing) return res.status(400).json({ error: 'This transaction has already been submitted.' });
      } else {
        const waiting = await db.collection('deposits').countDocuments({ walletAddress, status: 'pending', txHash: null });
        if (waiting >= MAX_PENDING_WITHOUT_HASH)
          return res.status(429).json({ error: `You already have ${waiting} deposits without a transaction hash waiting for review. Please wait for them to be checked, or add the transaction hash.` });
      }

      const user = await db.collection('users').findOne({ walletAddress });
      if (!user) return res.status(404).json({ error: 'User not found. Please connect your wallet first.' });

      let verification, senderMatches, autoCredit, reason, needsManualReview;

      if (!normalizedHash) {
        // Screenshot only: nothing to look up on-chain. An admin checks the
        // screenshot against the deposit wallet before crediting anything.
        verification = { verified: false };
        senderMatches = false;
        autoCredit = false;
        reason = 'No transaction hash given: payment screenshot to be checked by hand.';
        needsManualReview = true;
      } else if (isTron) {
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

      // Anything not credited automatically but sent with a screenshot gets a
      // person to look at it.
      if (!autoCredit && screenshotData) needsManualReview = true;

      const depositDoc = {
        walletAddress,
        ...(normalizedHash ? { txHash: normalizedHash } : {}),
        amountUsdt: verification.actualAmount || amount,
        claimedAmount: amount,
        network,
        fromAddress: verification.fromAddress || null,
        senderMatches,
        bscVerified: !isTron && !!verification.verified,
        verificationReason: reason,
        screenshot: screenshotData,
        status: autoCredit ? 'approved' : 'pending',
        needsManualReview,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      try {
        await db.collection('deposits').insertOne(depositDoc);
      } catch (e) {
        if (e?.code === 11000 && normalizedHash) return res.status(400).json({ error: 'This transaction has already been submitted.' });
        throw e;
      }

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
        message: !normalizedHash
          ? 'Deposit submitted. We will check your payment screenshot against our wallet and credit your balance once the USDT has arrived.'
          : needsManualReview
            ? `Deposit submitted for manual review. ${reason} Usually credited within 30 minutes.`
            : `Deposit could not be verified: ${reason}`,
      });

    } catch (e) {
      console.error('[deposit]', e);
      return res.status(500).json({ error: 'Your deposit could not be submitted right now. Please try again.' });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
}

export const config = { api: { bodyParser: { sizeLimit: '8mb' } } };
