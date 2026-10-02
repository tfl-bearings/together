import { connectToDatabase } from '../../lib/mongodb';
import { getFreshExecutionPrice, applySpread, ASSETS } from '../../lib/prices';
import { isRateLimited } from '../../lib/security';
import { getSessionWallet } from '../../lib/userAuth';
import { isExchangeConfigured, placeMarketOrder } from '../../lib/exchangeRouter';
import { getConfig } from '../../lib/platformConfig';

// Symbols that can be routed to the real exchange for AI-subscriber trades.
// GOLD/SILVER/stocks aren't spot pairs on Binance — keep AI routing to crypto only for now.
const AI_ROUTABLE_SYMBOLS = ['BTC', 'ETH', 'SOL', 'BNB', 'XRP'];

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (isRateLimited(req, res, 'open-trade', 20)) return;

  // walletAddress is NEVER taken from the body — it's resolved from the
  // session cookie below, once the DB is connected. Trusting the body here
  // would let anyone trade any account they know the id of.
  const { symbol, direction, amount, leverage = 1, viaAiSignal = false, stopLoss, takeProfit } = req.body;

  if (!symbol || !direction || !amount)
    return res.status(400).json({ error: 'symbol, direction, amount required' });

  if (!['buy', 'sell'].includes(direction))
    return res.status(400).json({ error: 'direction must be buy or sell' });

  if (!ASSETS[symbol])
    return res.status(400).json({ error: `Unknown asset: ${symbol}` });

  // Stop loss / take profit are optional, but if given, must make sense for
  // the direction — otherwise they'd never trigger, or trigger immediately.
  const sl = stopLoss ? parseFloat(stopLoss) : null;
  const tp = takeProfit ? parseFloat(takeProfit) : null;
  if (sl !== null && (isNaN(sl) || sl <= 0)) return res.status(400).json({ error: 'Invalid stop loss price.' });
  if (tp !== null && (isNaN(tp) || tp <= 0)) return res.status(400).json({ error: 'Invalid take profit price.' });

  const amt = parseFloat(amount);
  if (isNaN(amt) || amt <= 0)
    return res.status(400).json({ error: 'Invalid trade amount.' });

  try {
    const { db } = await connectToDatabase();

    // Who is actually making this request — from the session cookie, not the body.
    const walletAddress = await getSessionWallet(req, db);
    if (!walletAddress) return res.status(401).json({ error: 'Please log in to trade.' });

    // Tunable limits from admin Settings — read through platformConfig so a
    // change in the panel actually takes effect (these used to be hardcoded).
    const { spread_percent, max_leverage, min_trade_usdt, max_trade_usdt, max_symbol_exposure_usdt, max_user_exposure_usdt, max_trades_per_day } =
      await getConfig(db, ['spread_percent', 'max_leverage', 'min_trade_usdt', 'max_trade_usdt', 'max_symbol_exposure_usdt', 'max_user_exposure_usdt', 'max_trades_per_day']);

    // Leverage is clamped to the configured cap (1 = spot only, the default), so
    // a leveraged position can't be opened even by posting leverage>1 directly.
    const lev = Math.min(Math.max(Number(leverage) || 1, 1), max_leverage);
    if (amt < min_trade_usdt)
      return res.status(400).json({ error: `Minimum trade is $${min_trade_usdt} USDT` });
    if (amt > max_trade_usdt)
      return res.status(400).json({ error: `Maximum trade is $${max_trade_usdt} USDT per order` });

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
    if (user.banned) return res.status(403).json({ error: 'Your account has been banned for a Terms of Service violation. Contact support if you believe this is a mistake.' });
    if (user.tradingFrozen) return res.status(403).json({ error: 'Trading is currently restricted on your account. Please contact support.' });

    // --- Daily trade limit ---
    // A user may OPEN up to max_trades_per_day trades per UTC day (default 10).
    // Counts this user's own manual opens today (bot-managed auto-trades are
    // excluded — they're not the user's manual actions). Counting by openedAt
    // means closing and reopening still consumes the daily allowance, which is
    // the intended "N trades per day" behaviour.
    if (max_trades_per_day > 0) {
      const now = new Date();
      const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
      const openedToday = await db.collection('trades').countDocuments({
        walletAddress,
        botManaged: { $ne: true },
        openedAt: { $gte: dayStart },
      });
      if (openedToday >= max_trades_per_day) {
        return res.status(429).json({
          error: `Daily trade limit reached — you can open up to ${max_trades_per_day} trades per day. Your limit resets at 00:00 UTC.`,
          dailyLimitReached: true,
          limit: max_trades_per_day,
          used: openedToday,
        });
      }
    }

    // --- AI-signal routed trades: these execute on a real exchange, not our internal book. ---
    // Requires an active paid subscription, and requires the exchange to actually be configured —
    // no silent fallback to internal execution if it isn't. Also spot-only for now (no leverage,
    // no gold/silver/stocks) since those aren't real Binance spot pairs.
    if (viaAiSignal) {
      const hasSubscription = user.aiSubscriptionActive && user.aiSubscriptionExpiresAt && new Date(user.aiSubscriptionExpiresAt) > new Date();
      if (!hasSubscription) {
        return res.status(403).json({ error: 'AI-routed trading requires an active AI subscription.', subscriptionRequired: true });
      }
      if (!AI_ROUTABLE_SYMBOLS.includes(symbol)) {
        return res.status(400).json({ error: `${symbol} is not available for AI-routed (external exchange) trading yet.` });
      }
      if (!isExchangeConfigured()) {
        return res.status(503).json({ error: 'AI-routed execution is not configured yet. This trade was not placed on our internal book, and it was not placed anywhere — contact admin.' });
      }
    }

    // Check balance — user needs enough USDT for the margin (amount / leverage)
    const margin = amt; // amount IS the margin they're putting up
    const effectiveLeverage = viaAiSignal ? 1 : lev; // AI-routed trades are spot — no leverage
    const totalExposure = amt * effectiveLeverage; // actual position size

    // --- Exposure limits (internal book only; AI-routed trades don't sit on our pool) ---
    // Cap the total OPEN position size per asset (platform-wide) and per user, so
    // one asset or one account can't build unbounded exposure against the pool.
    // A limit of 0 (or unset) means "no limit". Uses the same $sum-of-exposure
    // pattern as the buffer check below.
    if (!viaAiSignal && (max_symbol_exposure_usdt > 0 || max_user_exposure_usdt > 0)) {
      const [symbolAgg, userAgg] = await Promise.all([
        max_symbol_exposure_usdt > 0
          ? db.collection('trades').aggregate([{ $match: { status: 'open', symbol, viaAiSignal: { $ne: true } } }, { $group: { _id: null, total: { $sum: '$exposure' } } }]).toArray()
          : Promise.resolve([]),
        max_user_exposure_usdt > 0
          ? db.collection('trades').aggregate([{ $match: { status: 'open', walletAddress, viaAiSignal: { $ne: true } } }, { $group: { _id: null, total: { $sum: '$exposure' } } }]).toArray()
          : Promise.resolve([]),
      ]);
      const symbolExposure = symbolAgg[0]?.total || 0;
      const userExposure = userAgg[0]?.total || 0;

      if (max_symbol_exposure_usdt > 0 && symbolExposure + totalExposure > max_symbol_exposure_usdt) {
        console.log(`[open-trade] symbol exposure cap hit: ${symbol} current=$${symbolExposure.toFixed(2)} +$${totalExposure.toFixed(2)} cap=$${max_symbol_exposure_usdt}`);
        return res.status(503).json({ error: `Trading limit reached for ${symbol}. Please try a smaller size or try again later.` });
      }
      if (max_user_exposure_usdt > 0 && userExposure + totalExposure > max_user_exposure_usdt) {
        return res.status(400).json({ error: `This would exceed your maximum open position size of $${max_user_exposure_usdt} USDT. Close some positions or reduce the size.` });
      }
    }

    // Auto-halt new trades if this position would push the safety buffer below the configured minimum.
    // Only applies to internal-book trades — AI-routed trades don't touch our pool's exposure.
    const minBufferPercent = typeof cfg.min_buffer_percent === 'number' ? cfg.min_buffer_percent : null;
    if (!viaAiSignal && minBufferPercent !== null) {
      const [poolAgg, exposureAgg] = await Promise.all([
        db.collection('users').aggregate([{ $group: { _id: null, total: { $sum: '$balanceUsdt' } } }]).toArray(),
        db.collection('trades').aggregate([{ $match: { status: 'open' } }, { $group: { _id: null, total: { $sum: '$exposure' } } }]).toArray(),
      ]);
      const pool = poolAgg[0]?.total || 0;
      const currentExposure = exposureAgg[0]?.total || 0;
      const projectedExposure = currentExposure + totalExposure;
      const projectedBufferPercent = pool > 0 ? ((pool - projectedExposure) / pool) * 100 : 100;

      if (projectedBufferPercent < minBufferPercent) {
        // Log the real internal reason server-side, but never expose the
        // threshold, the pool size, or the concept of a "safety buffer" to
        // the end user — that's internal risk-management detail, not
        // something a customer should ever see in an error message.
        console.log(`[open-trade] buffer halt: pool=$${pool.toFixed(2)} exposure=$${projectedExposure.toFixed(2)} threshold=${minBufferPercent}%`);
        return res.status(503).json({
          error: 'New trades are temporarily unavailable for this asset. Please try again shortly.',
        });
      }
    }

    if ((user.balanceUsdt || 0) < margin)
      return res.status(400).json({ error: `Insufficient balance. You have $${(user.balanceUsdt || 0).toFixed(2)} USDT, need $${margin.toFixed(2)} USDT.` });

    // Get live price (used for internal spread pricing, and as a sanity check for AI-routed trades)
    // Fresh, uncached price at the moment of execution — this is what
    // closes the latency-arbitrage gap. Never use the display-layer cache
    // for anything that actually settles money.
    const marketPrice = await getFreshExecutionPrice(db, symbol);
    if (!marketPrice) return res.status(503).json({ error: 'Price unavailable for this asset. Please try again.' });

    // Validate stop-loss / take-profit BEFORE any state change (margin debit or
    // external order). A level on the wrong side of entry would either never
    // trigger or trigger instantly. The reference is the internal spread-
    // adjusted entry, or — for AI-routed trades where the real fill isn't known
    // until the order is placed — the live market price. Rejecting here means we
    // never take the user's margin, or place a real order, only to bounce the
    // request afterwards (which is how margin used to silently vanish).
    const provisionalEntry = viaAiSignal
      ? marketPrice
      : applySpread(marketPrice, direction, spread_percent);
    if (sl !== null || tp !== null) {
      const badSl = sl !== null && ((direction === 'buy' && sl >= provisionalEntry) || (direction === 'sell' && sl <= provisionalEntry));
      const badTp = tp !== null && ((direction === 'buy' && tp <= provisionalEntry) || (direction === 'sell' && tp >= provisionalEntry));
      if (badSl) return res.status(400).json({ error: `Stop loss ($${sl}) must be ${direction === 'buy' ? 'below' : 'above'} your entry price ($${provisionalEntry.toFixed(4)}).` });
      if (badTp) return res.status(400).json({ error: `Take profit ($${tp}) must be ${direction === 'buy' ? 'above' : 'below'} your entry price ($${provisionalEntry.toFixed(4)}).` });
    }

    // Reserve the margin with a CONDITIONAL debit ($gte: margin). Two opens
    // firing at once can't both pass the balance read above and overdraw the
    // account — only one conditional debit can win. If it doesn't apply, the
    // balance moved under us; refuse rather than go negative.
    const debit = await db.collection('users').updateOne(
      { walletAddress, balanceUsdt: { $gte: margin } },
      { $inc: { balanceUsdt: -margin }, $set: { updatedAt: new Date() } }
    );
    if (debit.modifiedCount !== 1)
      return res.status(400).json({ error: `Insufficient balance. You have $${(user.balanceUsdt || 0).toFixed(2)} USDT, need $${margin.toFixed(2)} USDT.` });

    let entryPrice, executionVenue, exchangeOrderId = null;
    try {
      if (viaAiSignal) {
        // Real execution against the external exchange — SnipeXTrade is not the counterparty here.
        const quantity = (amt / marketPrice).toFixed(6);
        const order = await placeMarketOrder({ symbol, side: direction, quantity, referencePrice: marketPrice });
        entryPrice = order.avgPrice || marketPrice;
        executionVenue = 'external_exchange';
        exchangeOrderId = order.orderId;
      } else {
        entryPrice = provisionalEntry;
        executionVenue = 'internal_book';
      }
    } catch (e) {
      // Execution failed after we reserved margin — refund it so the user isn't
      // charged for a trade that never opened, then surface the error.
      await db.collection('users').updateOne(
        { walletAddress },
        { $inc: { balanceUsdt: margin }, $set: { updatedAt: new Date() } }
      );
      throw e;
    }

    // Create trade record

    const trade = {
      walletAddress,
      symbol,
      direction,
      amount: amt,        // margin put up
      leverage: effectiveLeverage,
      exposure: totalExposure,  // total position size
      entryPrice,
      marketPriceAtEntry: marketPrice,
      spreadPercent: viaAiSignal ? 0 : spread_percent,
      executionVenue,
      exchangeOrderId,
      viaAiSignal: !!viaAiSignal,
      stopLoss: sl,
      takeProfit: tp,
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
      leverage: effectiveLeverage,
      executionVenue,
      message: `${direction.toUpperCase()} ${symbol} opened at $${entryPrice.toFixed(4)}${viaAiSignal ? ' on the live market' : ''}`,
    });

  } catch (e) {
    console.error('[open-trade]', e);
    return res.status(500).json({ error: e.message });
  }
}
