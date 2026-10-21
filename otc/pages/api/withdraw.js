import { connectToDatabase } from '../../lib/mongodb';
import { isRateLimited } from '../../lib/security';
import { getSessionWallet } from '../../lib/userAuth';
import { spendFreeMargin, spendRefusal } from '../../lib/accountMargin';
import { getConfig } from '../../lib/platformConfig';
import { MIN_WITHDRAWAL_USDT as MIN_WITHDRAWAL } from '../../lib/limits';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (isRateLimited(req, res, 'withdraw', 5)) return;

  const { amount, destinationAddress } = req.body;
  if (!amount || !destinationAddress)
    return res.status(400).json({ error: 'amount and destinationAddress required' });

  const withdrawAmt = parseFloat(amount);
  if (isNaN(withdrawAmt) || withdrawAmt < MIN_WITHDRAWAL)
    return res.status(400).json({ error: `Minimum withdrawal is $${MIN_WITHDRAWAL} USDT` });

  // Validate the destination address format up front. Payouts are USDT BEP-20
  // on BSC, so the destination must be a well-formed EVM address — this catches
  // typos and wrong-format addresses before funds are ever queued for release.
  const dest = String(destinationAddress).trim();
  if (!/^0x[a-fA-F0-9]{40}$/.test(dest))
    return res.status(400).json({ error: 'Enter a valid BEP-20 (BSC) address — it must start with 0x and be 42 characters long.' });

  try {
    const { db } = await connectToDatabase();

    // Whose money is being withdrawn — from the session cookie, not the body.
    // This is the account that gets debited; the destination address is where
    // the payout goes, and is the only address the caller gets to choose.
    const walletAddress = await getSessionWallet(req, db);
    if (!walletAddress) return res.status(401).json({ error: 'Please log in first.' });

    // Withdrawal fee from config. getConfig only accepts a stored number, so the
    // fee charged here is always the one /api/trading-config shows on the site.
    const { withdrawal_fee_usdt: fee } = await getConfig(db, 'withdrawal_fee_usdt');

    const user = await db.collection('users').findOne({ walletAddress });
    if (!user) return res.status(404).json({ error: 'User not found.' });
    if (user.frozen) return res.status(403).json({ error: 'Your account is frozen. Contact support.' });
    if (user.banned) return res.status(403).json({ error: 'Your account has been banned for a Terms of Service violation. Contact support if you believe this is a mistake.' });
    if (user.withdrawalFrozen) return res.status(403).json({ error: 'Withdrawals are currently restricted on your account. Please contact support.' });

    // KYC required once, before a user's very first withdrawal — after approval,
    // kycStatus stays 'approved' permanently, so this never blocks them again.
    if (user.kycStatus !== 'approved')
      return res.status(403).json({ error: 'Identity verification (KYC) is required before your first withdrawal. Please submit your ID in your profile — this is only needed once.', kycRequired: true });

    // Optional per-account withdrawal allow-list. If the user has set one, funds
    // can only go to an address on it — so a stolen session can't drain the
    // balance to an attacker's own address. If the list is empty, any valid
    // address is allowed (backward compatible).
    const allowlist = Array.isArray(user.withdrawalAllowlist) ? user.withdrawalAllowlist : [];
    if (allowlist.length > 0 && !allowlist.map(a => String(a).toLowerCase()).includes(dest.toLowerCase())) {
      return res.status(403).json({ error: 'This address is not on your withdrawal allow-list. Add it in Settings first.', notAllowlisted: true });
    }

    const total = withdrawAmt + fee;
    if ((user.balanceUsdt || 0) < total)
      return res.status(400).json({ error: `Insufficient balance. You have $${(user.balanceUsdt || 0).toFixed(2)} USDT, need $${total.toFixed(2)} USDT (includes $${fee} fee).` });

    // Count open trades for the record (informational for the admin reviewer).
    const openTrades = await db.collection('trades').countDocuments({ walletAddress, status: 'open' });

    // Open positions are backed by the whole balance (Exness-style), so only free
    // margin can leave. Decided, debited and recorded in one transaction, so a
    // concurrent close, trade or second withdrawal can't slip in between.
    const spent = await spendFreeMargin(db, {
      walletAddress, amount: total,
      after: (session) => db.collection('withdrawals').insertOne({
        walletAddress,
        destinationAddress: dest,
        amountUsdt: withdrawAmt,
        feeUsdt: fee,
        totalDeducted: total,
        status: 'pending', // admin releases actual USDT
        openTradesAtRequest: openTrades,
        createdAt: new Date(),
        updatedAt: new Date(),
      }, { session }),
    });
    if (!spent.ok) {
      if (spent.reason === 'insufficient') {
        const withdrawable = Math.max(0, spent.spendable - fee);
        return res.status(400).json({ error: `You can withdraw up to $${withdrawable.toFixed(2)} USDT right now (after the $${fee} fee). Open positions' losses must stay covered.` });
      }
      const refusal = spendRefusal(spent);
      return res.status(refusal.status).json({ error: refusal.error });
    }

    return res.status(200).json({
      success: true,
      amount: withdrawAmt,
      fee,
      message: `Withdrawal of $${withdrawAmt} USDT submitted. Processing within 24 hours.`,
    });

  } catch (e) {
    console.error('[withdraw]', e);
    return res.status(500).json({ error: e.message });
  }
}
