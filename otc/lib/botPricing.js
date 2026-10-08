// otc/lib/botPricing.js
//
// One source of truth for the AlgoBot subscription price.
//
// The price must be read from here in every place that touches it — the page
// that displays it, the route that charges it, and the cron that renews it.
// If any one of them keeps its own copy, a customer eventually sees one price
// on screen and gets charged a different one.
//
// Stored in `platform_config` as { key: 'bot_price_usdt', value: <number> },
// the same way spread_percent and withdrawal_fee_usdt are stored, so the admin
// settings page can change it with no deploy.

export const BOT_PRICE_KEY = 'bot_price_usdt';

// Used only when the key has never been written. Once you save the price in
// admin once, this number stops mattering.
export const DEFAULT_BOT_PRICE = 150;

// Refuse a price that is obviously wrong rather than charging it. A typo in
// admin (an empty box, a stray minus, a value in cents) should not become a
// real charge.
const MIN_PRICE = 1;
const MAX_PRICE = 10000;

/**
 * The current AlgoBot monthly price in USDT.
 * Falls back to DEFAULT_BOT_PRICE if the key is unset or holds something
 * unusable, so a bad config row can never produce a $0 or negative charge.
 */
export async function getBotPrice(db) {
  if (!db) return DEFAULT_BOT_PRICE;

  const doc = await db
    .collection('platform_config')
    .findOne({ key: BOT_PRICE_KEY });

  return normalizeBotPrice(doc?.value);
}

/**
 * Validates a price coming from config or from an admin form.
 * Exported so the admin side can reject a bad value at entry instead of
 * storing it and discovering the problem at charge time.
 */
export function normalizeBotPrice(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return DEFAULT_BOT_PRICE;
  if (n < MIN_PRICE || n > MAX_PRICE) return DEFAULT_BOT_PRICE;
  // Money: two decimals, never a float artefact like 149.99999999999997
  return Math.round(n * 100) / 100;
}

export const __internals = { MIN_PRICE, MAX_PRICE };
