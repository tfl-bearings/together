import { connectToDatabase } from './mongodb';

// Central defaults for the tunables the admin Settings page exposes. Reading a
// setting THROUGH this module is what makes an admin change actually take
// effect — previously several of these (spread, max leverage, min/max trade
// size) were shown in the admin UI but shadowed by a constant hardcoded into
// each file, so changing them in the panel did nothing.
export const CONFIG_DEFAULTS = {
  spread_percent: 0.3,
  // Gold, silver and forex are lot-sized ($5 margin per 0.01 lot), so they need a
  // far tighter spread: at 0.3% a new gold position opens with a loss of about
  // 5x its own margin.
  lot_spread_percent: 0.01,
  // Gold's own spread: the full Buy-Sell gap in US dollars, whatever the price
  // (e.g. $0.18 -> Buy $0.09 above the spot mid, Sell $0.09 below).
  gold_spread_usd: 0.18,
  // Leverage is DISABLED platform-wide: the cap is 1 (spot only). open-trade and
  // demo-trade clamp any requested leverage to this, so even a direct API call
  // can't open a leveraged position. Raising this is the only way to re-enable
  // leverage, and the trade UI no longer exposes a selector.
  max_leverage: 1,
  min_trade_usdt: 10,
  max_trade_usdt: 50000,
  // Max trades a user may OPEN per UTC day (manual trades; bot trades excluded).
  max_trades_per_day: 10,
  overnight_fee_percent: 0.05,
  withdrawal_fee_usdt: 1,
  ai_subscription_price_usdt: 100,
  referral_commission_percent: 40,
  bot_position_size_percent: 10,
  bot_confidence_threshold: 0.6,
  // Risk controls. Exness-style stop-out: when an account's margin level
  // (equity / used margin) falls to this %, its most-losing position is closed,
  // repeatedly, until the level is back above it. Exposure caps are the max total
  // OPEN position size (USD notional) allowed per asset (platform-wide) and per
  // user; 0 = no limit (disabled).
  stop_out_level_percent: 50,
  max_symbol_exposure_usdt: 0,
  max_user_exposure_usdt: 0,
  binary_payout_percent: 85,
  // Every $lot_equity_ratio of equity allows 0.01 lot. Default $5 per 0.01 lot.
  lot_equity_ratio: 5,
};

// Fetch one or many config values with defaults applied. Pass a key or a list
// of keys; returns an object keyed by those names. A stored value is only used
// when it matches the type of its default (a number for a numeric setting),
// otherwise the default is used — this guards against a value saved as a blank
// string, null, or the wrong type silently poisoning settlement math.
export async function getConfig(db, keys) {
  const wanted = Array.isArray(keys) ? keys : [keys];
  const docs = await db.collection('platform_config').find({ key: { $in: wanted } }).toArray();
  const stored = {};
  for (const d of docs) stored[d.key] = d.value;

  const out = {};
  for (const k of wanted) {
    const def = CONFIG_DEFAULTS[k];
    const v = stored[k];
    if (typeof def === 'number') {
      out[k] = (typeof v === 'number' && Number.isFinite(v)) ? v : def;
    } else {
      out[k] = v !== undefined ? v : def;
    }
  }
  return out;
}
