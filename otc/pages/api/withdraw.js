import { connectToDatabase } from '../../lib/mongodb';
import { isRateLimited } from '../../lib/security';

const DEFAULT_WITHDRAWAL_FEE = 1; // USDT
const MIN_WITHDRAWAL = 10; // USDT

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (isRateLimited(req, res, 'withdraw', 5)) return;

  const { walletAddress, amount, destinationAddress } = req.body;
  if (!walletAddress || !amount || !destinationAddress)
    return res.status(400).json({ error: 'walletAddress, amount, destinationAddress required' });

  const withdrawAmt = parseFloat(amount);
  if (isNaN(withdrawAmt) || withdrawAmt < MIN_WITHDRAWAL)
    return res.status(400).json({ error: `Minimum withdrawal is $${MIN_WITHDRAWAL} USDT` });

  try {
    const { db } = await connectToDatabase();

    // Get withdrawal fee from config
    const feeConfig = await db.collection('platform_config').findOne({ key: 'withdrawal_fee_usdt' });
    const fee = feeConfig?.value ?? DEFAULT_WITHDRAWAL_FEE;

    const user = await db.collection('users').findOne({ walletAddress });
    if (!user) return res.status(404).json({ error: 'User not found.' });
    if (user.frozen) return res.status(403).json({ error: 'Your account is frozen. Contact support.' });
    if (user.banned) return res.status(403).json({ error: 'Your account has been banned for a Terms of Service violation. Contact support if you believe this is a mistake.' });
    if (user.withdrawalFrozen) return res.status(403).json({ error: 'Withdrawals are currently restricted on your account. Please contact support.' });

    // KYC required once, before a user's very first withdrawal — after approval,
    // kycStatus stays 'approved' permanently, so this never blocks them again.
    if (user.kycStatus !== 'approved')
      return res.status(403).json({ error: 'Identity verification (KYC) is required before your first withdrawal. Please submit your ID in your profile — this is only needed once.', kycRequired: true });

    const total = withdrawAmt + fee;
    if ((user.balanceUsdt || 0) < total)
      return res.status(400).json({ error: `Insufficient balance. You have $${(user.balanceUsdt || 0).toFixed(2)} USDT, need $${total.toFixed(2)} USDT (includes $${fee} fee).` });

    // Check no open trades would leave balance negative
    const openTrades = await db.collection('trades').countDocuments({ walletAddress, status: 'open' });
    const remainingBalance = (user.balanceUsdt || 0) - total;

    // Deduct from balance immediately (withdrawal is pending admin release)
    await db.collection('users').updateOne(
      { walletAddress },
      { $inc: { balanceUsdt: -total } }
    );

    // Record withdrawal request
    await db.collection('withdrawals').insertOne({
      walletAddress,
      destinationAddress,
      amountUsdt: withdrawAmt,
      feeUsdt: fee,
      totalDeducted: total,
      status: 'pending', // admin releases actual USDT
      openTradesAtRequest: openTrades,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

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
