import { connectToDatabase } from '../../lib/mongodb';
import { getFreshExecutionPrice, ASSETS } from '../../lib/prices';
import { isRateLimited } from '../../lib/security';
import { getSessionWallet } from '../../lib/userAuth';
import { getConfig } from '../../lib/platformConfig';
import { spendFreeMargin, spendRefusal } from '../../lib/accountMargin';
import { loadGateConfig, platformGate, userGate } from '../../lib/tradingGates';
import { BINARY_DURATIONS_SECONDS as ALLOWED_DURATIONS } from '../../lib/limits';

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
    const { binary_payout_percent, max_trade_usdt } = await getConfig(db, ['binary_payout_percent', 'max_trade_usdt']);

    // Real binaries obey the same platform/account gates and size cap as any
    // other new position; demo uses virtual funds and skips them.
    if (!isDemo) {
      const blocked = platformGate(await loadGateConfig(db), symbol) || userGate(user);
      if (blocked) return res.status(blocked.status).json({ error: blocked.error });
      if (inv > max_trade_usdt) return res.status(400).json({ error: `Maximum stake is $${max_trade_usdt} USDT per trade` });
    }

    // --- Get fresh execution price ---
    const marketPrice = await getFreshExecutionPrice(db, symbol);
    if (!marketPrice) return res.status(503).json({ error: 'Price unavailable for this asset. Please try again.' });

    // --- Create trade document ---
    const balanceField = isDemo ? 'demoBalance' : 'balanceUsdt';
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

    // Stake spent from free margin and the trade recorded in one transaction.
    const collection = isDemo ? 'demo_trades' : 'binary_trades';
    const spent = await spendFreeMargin(db, {
      walletAddress, amount: inv, balanceField, collection: isDemo ? 'demo_trades' : 'trades',
      after: async (session) => (await db.collection(collection).insertOne(trade, { session })).insertedId,
    });
    if (!spent.ok) {
      const refusal = spendRefusal(spent, 'This stake');
      return res.status(refusal.status).json({ error: refusal.error });
    }

    return res.status(200).json({
      success: true,
      tradeId: spent.extra,
      strikePrice: marketPrice,
      expiresAt,
      message: `Binary ${direction.toUpperCase()} on ${symbol} opened at strike $${marketPrice.toFixed(4)} — expires in ${duration}s`,
    });

  } catch (e) {
    console.error('[binary-trade]', e);
    return res.status(500).json({ error: e.message });
  }
}
