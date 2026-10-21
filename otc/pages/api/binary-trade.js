import { connectToDatabase } from '../../lib/mongodb';
import { getFreshExecutionPrice, ASSETS } from '../../lib/prices';
import { isRateLimited } from '../../lib/security';
import { getSessionWallet } from '../../lib/userAuth';
import { getConfig } from '../../lib/platformConfig';

const ALLOWED_DURATIONS = [30, 60, 300, 900, 1800, 3600];

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (isRateLimited(req, res, 'binary-trade', 20)) return;

  const { symbol, direction, investment, durationSeconds, demoMode } = req.body;

  // --- Input validation ---
  if (!symbol || !direction || investment === undefined || !durationSeconds)
    return res.status(400).json({ error: 'symbol, direction, investment, and durationSeconds are required' });

  if (!['buy', 'sell'].includes(direction))
    return res.status(400).json({ error: 'direction must be buy or sell' });

  if (!ASSETS[symbol])
    return res.status(400).json({ error: `Unknown asset: ${symbol}` });

  const inv = parseFloat(investment);
  if (isNaN(inv) || inv <= 0)
    return res.status(400).json({ error: 'investment must be a positive number' });

  const duration = parseInt(durationSeconds, 10);
  if (!ALLOWED_DURATIONS.includes(duration))
    return res.status(400).json({
      error: `durationSeconds must be one of: ${ALLOWED_DURATIONS.join(', ')}`,
    });

  try {
    const { db } = await connectToDatabase();

    // Resolve wallet from session cookie — never trust the request body.
    const walletAddress = await getSessionWallet(req, db);
    if (!walletAddress) return res.status(401).json({ error: 'Please log in to trade.' });

    const user = await db.collection('users').findOne({ walletAddress });
    if (!user) return res.status(404).json({ error: 'User not found. Please connect your wallet first.' });

    const isDemo = !!demoMode;

    // Frozen/banned checks apply only to real trades.
    if (!isDemo) {
      if (user.frozen) return res.status(403).json({ error: 'Your account has been frozen. Please contact support.' });
      if (user.banned) return res.status(403).json({ error: 'Your account has been banned for a Terms of Service violation. Contact support if you believe this is a mistake.' });
    }

    // --- Balance check ---
    const balanceField = isDemo ? 'demoBalance' : 'balanceUsdt';
    const currentBalance = user[balanceField] || 0;
    if (currentBalance < inv)
      return res.status(400).json({
        error: `Insufficient ${isDemo ? 'demo ' : ''}balance. You have $${currentBalance.toFixed(2)} USDT, need $${inv.toFixed(2)} USDT.`,
      });

    // --- Get fresh execution price ---
    const marketPrice = await getFreshExecutionPrice(db, symbol);
    if (!marketPrice) return res.status(503).json({ error: 'Price unavailable for this asset. Please try again.' });

    const { binary_payout_percent } = await getConfig(db, 'binary_payout_percent');

    // --- Conditional balance debit (race-safe) ---
    const debit = await db.collection('users').updateOne(
      { walletAddress, [balanceField]: { $gte: inv } },
      { $inc: { [balanceField]: -inv }, $set: { updatedAt: new Date() } }
    );
    if (debit.modifiedCount !== 1)
      return res.status(400).json({
        error: `Insufficient ${isDemo ? 'demo ' : ''}balance. You have $${currentBalance.toFixed(2)} USDT, need $${inv.toFixed(2)} USDT.`,
      });

    // --- Create trade document ---
    const expiresAt = new Date(Date.now() + duration * 1000);
    const trade = {
      walletAddress,
      symbol,
      direction,
      investment: inv,
      strikePrice: marketPrice,
      payoutPercent: binary_payout_percent,
      durationSeconds: duration,
      tradeType: 'binary',
      status: 'open',
      expiresAt,
      openedAt: new Date(),
    };

    const collection = isDemo ? 'demo_trades' : 'binary_trades';
    const result = await db.collection(collection).insertOne(trade);

    return res.status(200).json({
      success: true,
      tradeId: result.insertedId,
      strikePrice: marketPrice,
      expiresAt,
      message: `Binary ${direction.toUpperCase()} on ${symbol} opened at strike $${marketPrice.toFixed(4)} — expires in ${duration}s`,
    });

  } catch (e) {
    console.error('[binary-trade]', e);
    return res.status(500).json({ error: e.message });
  }
}
