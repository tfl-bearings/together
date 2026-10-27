import { connectToDatabase } from '../../lib/mongodb';
import { getFreshExecutionPrice, applySpread, spreadPercentFor, ASSETS } from '../../lib/prices';
import { isRateLimited } from '../../lib/security';
import { getSessionWallet } from '../../lib/userAuth';
import { getConfig } from '../../lib/platformConfig';
import { isForex, amountToLots, lotSizeToMargin } from '../../lib/forexSpecs';
import { loadGateConfig, platformGate, userGate, lotGate, exposureGate } from '../../lib/tradingGates';
import { spendFreeMargin, spendRefusal } from '../../lib/accountMargin';
import { stopLevelProblem } from '../../lib/stopMonitor';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (isRateLimited(req, res, 'open-trade', 20)) return;

  // walletAddress is NEVER taken from the body — it's resolved from the
  // session cookie below, once the DB is connected. Trusting the body here
  // would let anyone trade any account they know the id of.
  const { symbol, direction, amount, leverage = 1, viaAiSignal = false, stopLoss, takeProfit } = req.body;

  if (!symbol || !direction || !amount)
    return res.status(400).json({ error: 'symbol, direction, and amount are required' });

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
  if (isNaN(amt) || amt < 5)
    return res.status(400).json({ error: 'Minimum trade amount is $5 USDT.' });

  const forexPair = isForex(symbol);
  const lotSize = forexPair ? amountToLots(amt) : null;

  try {
    const { db } = await connectToDatabase();

    // Who is actually making this request — from the session cookie, not the body.
    const walletAddress = await getSessionWallet(req, db);
    if (!walletAddress) return res.status(401).json({ error: 'Please log in to trade.' });

    // Tunable limits from admin Settings — read through platformConfig so a
    // change in the panel actually takes effect (these used to be hardcoded).
    const { spread_percent, lot_spread_percent, gold_spread_usd, max_leverage, min_trade_usdt, max_trade_usdt, max_symbol_exposure_usdt, max_user_exposure_usdt, max_trades_per_day, lot_equity_ratio } =
      await getConfig(db, ['spread_percent', 'lot_spread_percent', 'gold_spread_usd', 'max_leverage', 'min_trade_usdt', 'max_trade_usdt', 'max_symbol_exposure_usdt', 'max_user_exposure_usdt', 'max_trades_per_day', 'lot_equity_ratio']);

    // Leverage is clamped to the configured cap (1 = spot only, the default), so
    // a leveraged position can't be opened even by posting leverage>1 directly.
    const lev = Math.min(Math.max(Number(leverage) || 1, 1), max_leverage);
    // Gold/forex minimum is the instrument's 0.01 lot (lotGate below);
    // min_trade_usdt is the floor for everything else.
    if (!forexPair && amt < min_trade_usdt)
      return res.status(400).json({ error: `Minimum trade is $${min_trade_usdt} USDT` });
    if (amt > max_trade_usdt)
      return res.status(400).json({ error: `Maximum trade is $${max_trade_usdt} USDT per order` });

    // --- Platform-wide risk controls (enforced server-side, not just hidden in the UI) ---
    const cfg = await loadGateConfig(db);
    const blocked = platformGate(cfg, symbol) || (forexPair && lotGate(symbol, lotSize));
    if (blocked) return res.status(blocked.status).json({ error: blocked.error });

    const user = await db.collection('users').findOne({ walletAddress });
    const userBlocked = userGate(user);
    if (userBlocked) return res.status(userBlocked.status).json({ error: userBlocked.error });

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

    // AI-routed EXTERNAL execution has been retired. The AlgoBot and every trade
    // on the platform now execute on the internal book (see bot-trader.js). Reject
    // any legacy viaAiSignal request so nothing can ever be routed to an external
    // exchange or depend on exchange API keys.
    if (viaAiSignal) {
      return res.status(400).json({ error: 'AI-routed external execution has been retired. Trading runs on our internal book.' });
    }

    // Get live price early — needed for forex margin computation before any
    // balance or exposure checks can run with correct values.
    const effectiveLeverage = lev;
    const marketPrice = await getFreshExecutionPrice(db, symbol);
    if (!marketPrice) return res.status(503).json({ error: 'Price unavailable for this asset. Please try again.' });

    // Margin = entered amount for all trades. Forex/metal lot sizes are derived
    // from it ($5 per 0.01 lot). Exposure stays margin x leverage, the unit the
    // caps and buffer are configured in; lot trades also record their USD
    // notional for risk views.
    const margin = amt;
    const totalExposure = amt * effectiveLeverage;
    const notional = forexPair ? lotSizeToMargin(symbol, lotSize, marketPrice, 1) : totalExposure;

    // --- Exposure limits and buffer auto-halt ---
    const overExposed = await exposureGate(db, {
      symbol, walletAddress, addExposure: totalExposure,
      maxSymbol: max_symbol_exposure_usdt, maxUser: max_user_exposure_usdt, minBufferPercent: cfg.min_buffer_percent,
    });
    if (overExposed) return res.status(overExposed.status).json({ error: overExposed.error });

    // Validate stop-loss / take-profit BEFORE any state change (margin debit or
    // external order). A level on the wrong side of entry would either never
    // trigger or trigger instantly. The reference is the internal spread-
    // adjusted entry, or — for AI-routed trades where the real fill isn't known
    // until the order is placed — the live market price. Rejecting here means we
    // never take the user's margin, or place a real order, only to bounce the
    // request afterwards (which is how margin used to silently vanish).
    const spread = spreadPercentFor(symbol, { spread_percent, lot_spread_percent, gold_spread_usd }, marketPrice);
    const provisionalEntry = viaAiSignal
      ? marketPrice
      : applySpread(marketPrice, direction, spread);
    if (sl !== null || tp !== null) {
      // Judged on the closing side too: a buy's SL must be under the Sell price,
      // not just under the entry, or it fires the moment the trade opens.
      const closeRef = viaAiSignal ? marketPrice : applySpread(marketPrice, direction === 'buy' ? 'sell' : 'buy', spread);
      const levelProblem = stopLevelProblem(direction, sl, tp, closeRef);
      if (levelProblem) return res.status(400).json({ error: levelProblem });
      const badSl = sl !== null && ((direction === 'buy' && sl >= provisionalEntry) || (direction === 'sell' && sl <= provisionalEntry));
      const badTp = tp !== null && ((direction === 'buy' && tp <= provisionalEntry) || (direction === 'sell' && tp >= provisionalEntry));
      if (badSl) return res.status(400).json({ error: `Stop loss ($${sl}) must be ${direction === 'buy' ? 'below' : 'above'} your entry price ($${provisionalEntry.toFixed(4)}).` });
      if (badTp) return res.status(400).json({ error: `Take profit ($${tp}) must be ${direction === 'buy' ? 'above' : 'below'} your entry price ($${provisionalEntry.toFixed(4)}).` });
    }

    // Internal-book execution: the entry is the live price plus the standard spread.
    const entryPrice = provisionalEntry;
    const executionVenue = 'internal_book';
    const exchangeOrderId = null;

    const trade = {
      walletAddress,
      symbol,
      direction,
      amount: margin,     // margin put up (USDT)
      lots: forexPair && lotSize !== null ? lotSize : undefined,
      leverage: effectiveLeverage,
      exposure: totalExposure,
      notional,
      entryPrice,
      marketPriceAtEntry: marketPrice,
      spreadPercent: viaAiSignal ? 0 : spread,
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

    // Exness-style free margin, decided and spent atomically with the trade
    // insert: open positions are backed by the whole account, so the margin must
    // come out of cash that isn't covering their floating loss. Two opens (or an
    // open and a withdrawal) can't both spend the same free margin.
    const spent = await spendFreeMargin(db, {
      walletAddress, amount: margin,
      check: (session, { equity }) => {
        if (!forexPair || !(lot_equity_ratio > 0)) return null;
        const maxLots = Math.floor(equity / lot_equity_ratio) / 100;
        return lotSize > maxLots
          ? { error: `Lot size ${lotSize} exceeds your max of ${maxLots.toFixed(2)} lots (equity $${equity.toFixed(2)}, $${lot_equity_ratio} per 0.01 lot).` }
          : null;
      },
      after: async (session) => (await db.collection('trades').insertOne(trade, { session })).insertedId,
    });
    if (!spent.ok) {
      const refusal = spendRefusal(spent, 'This trade');
      return res.status(refusal.status).json({ error: refusal.error });
    }

    return res.status(200).json({
      success: true,
      tradeId: spent.extra,
      entryPrice,
      marketPrice,
      margin,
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
