import { connectToDatabase } from '../../lib/mongodb';
import { getAllPrices, applySpread, ASSETS } from '../../lib/prices';
import { isRateLimited } from '../../lib/security';

const SPREAD_PERCENT = 0.3;
const MAX_LEVERAGE = 10;
const MIN_TRADE_USDT = 10;

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (isRateLimited(req, res, 'open-trade', 20)) return;

  const { walletAddress, symbol, direction, amount, leverage = 1 } = req.body;

  if (!walletAddress || !symbol || !direction || !amount)
    return res.status(400).json({ error: 'walletAddress, symbol, direction, amount required' });

  if (!['buy', 'sell'].includes(direction))
    return res.status(400).json({ error: 'direction must be buy or sell' });

  if (!ASSETS[symbol])
    return res.status(400).json({ error: `Unknown asset: ${symbol}` });

  const lev = Math.min(Math.max(Number(leverage), 1), MAX_LEVERAGE);
  const amt = parseFloat(amount);

  if (isNaN(amt) || amt < MIN_TRADE_USDT)
    return res.status(400).json({ error: `Minimum trade is $${MIN_TRADE_USDT} USDT` });

  try {
    const { db } = await connectToDatabase();

    // --- Platform-wide risk controls (enforced server-side, not just hidden in the UI) ---
    const configs = await db.collection('platform_config')
      .find({ key: { $in: ['maintenance_mode', 'trading_halted', 'halted_symbols', 'min_buffer_percent'] } })
      .toArray();
    const cfg = {};
    for (const c of configs) cfg[c.key] = c.value;

    if (cfg.maintenance_mode) {
      return res.status(503).json({ error: 'Platform is in maintenance mode. New trades are temporarily disabled.' });
    }
    if (cfg.trading_halted) {
      return res.status(503).json({ error: 'New trade openings are currently halted by the platform. Existing positions can still be closed.' });
    }
    const haltedSymbols = Array.isArray(cfg.halted_symbols) ? cfg.halted_symbols : [];
    if (haltedSymbols.includes(symbol)) {
      return res.status(503).json({ error: `Trading on ${symbol} is currently halted. Other assets are unaffected.` });
    }

    // Check user exists and account is not frozen
    const user = await db.collection('users').findOne({ walletAddress });
    if (!user) return res.status(404).json({ error: 'User not found. Please connect your wallet first.' });
    if (user.frozen) return res.status(403).json({ error: 'Your account has been frozen. Please contact support.' });
    if (user.tradingFrozen) return res.status(403).json({ error: 'Trading is currently restricted on your account. Please contact support.' });

    // Check balance — user needs enough USDT for the margin (amount / leverage)
    const margin = amt; // amount IS the margin they're putting up
    const totalExposure = amt * lev; // actual position size

    // Auto-halt new trades if this position would push the safety buffer below the configured minimum
    const minBufferPercent = typeof cfg.min_buffer_percent === 'number' ? cfg.min_buffer_percent : null;
    if (minBufferPercent !== null) {
      const [poolAgg, exposureAgg] = await Promise.all([
        db.collection('users').aggregate([{ $group: { _id: null, total: { $sum: '$balanceUsdt' } } }]).toArray(),
        db.collection('trades').aggregate([{ $match: { status: 'open' } }, { $group: { _id: null, total: { $sum: '$exposure' } } }]).toArray(),
      ]);
      const pool = poolAgg[0]?.total || 0;
      const currentExposure = exposureAgg[0]?.total || 0;
      const projectedExposure = currentExposure + totalExposure;
      const projectedBufferPercent = pool > 0 ? ((pool - projectedExposure) / pool) * 100 : 100;

      if (projectedBufferPercent < minBufferPercent) {
        return res.status(503).json({
          error: `New trades are temporarily paused — opening this position would drop the platform's safety buffer below the configured minimum (${minBufferPercent}%). Please try a smaller size or try again later.`,
        });
      }
    }

    if ((user.balanceUsdt || 0) < margin)
      return res.status(400).json({ error: `Insufficient balance. You have $${(user.balanceUsdt || 0).toFixed(2)} USDT, need $${margin.toFixed(2)} USDT.` });

    // Get live price with spread applied
    const prices = await getAllPrices(db);
    const marketPrice = prices[symbol]?.price;
    if (!marketPrice) return res.status(503).json({ error: 'Price unavailable for this asset. Please try again.' });

    const entryPrice = applySpread(marketPrice, direction, SPREAD_PERCENT);

    // Deduct margin from balance
    await db.collection('users').updateOne(
      { walletAddress },
      { $inc: { balanceUsdt: -margin } }
    );

    // Create trade record
    const trade = {
      walletAddress,
      symbol,
      direction,
      amount: amt,        // margin put up
      leverage: lev,
      exposure: totalExposure,  // total position size
      entryPrice,
      marketPriceAtEntry: marketPrice,
      spreadPercent: SPREAD_PERCENT,
      status: 'open',
      pnl: 0,
      openedAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await db.collection('trades').insertOne(trade);

    return res.status(200).json({
      success: true,
      tradeId: result.insertedId,
      entryPrice,
      marketPrice,
      margin: amt,
      exposure: totalExposure,
      leverage: lev,
      message: `${direction.toUpperCase()} ${symbol} opened at $${entryPrice.toFixed(4)}`,
    });

  } catch (e) {
    console.error('[open-trade]', e);
    return res.status(500).json({ error: e.message });
  }
}
