// otc/pages/api/algobot-info.js
//
// Everything the AlgoBot page needs, in one GET.
// All trade-history reading is delegated to lib/botActivity.js — this route
// does not query the `trades` collection itself.

import { connectToDatabase } from '../../lib/mongodb';
import { getBotActivitySummary } from '../../lib/botActivity';

// Monthly subscription price in USDT. Keep this the same number the checkout
// screen and subscribe.js use — if they ever disagree, the customer sees one
// price and gets charged another.
const BOT_PRICE_USDT = Number(process.env.BOT_PRICE_USDT || 100);

const ACTIVITY_LIMIT = 10;

function toDate(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function daysBetween(from, to) {
  return Math.ceil((to.getTime() - from.getTime()) / 86400000);
}

// Works out the subscription state from the user document.
// Returns a plain object the page can render without any further logic.
function readSubscription(user, now) {
  const expiresAt = toDate(user.botExpiresAt);
  const revoked = user.botRevoked === true;
  const active = !revoked && !!expiresAt && expiresAt.getTime() > now.getTime();

  return {
    active,
    revoked,
    expiresAt: expiresAt ? expiresAt.toISOString() : null,
    daysRemaining: active ? Math.max(0, daysBetween(now, expiresAt)) : 0,
    // The user's own on/off switch. Only meaningful while `active` is true.
    running: active && user.botRunning === true,
    priceUsdt: BOT_PRICE_USDT,
    // True once they have ever paid — lets the page say "renew" instead of
    // "subscribe" for someone whose month lapsed.
    everSubscribed: !!expiresAt,
  };
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // NOTE: this follows the same pattern as the other routes in this app, which
  // read the account from the query string. That means anyone can pass another
  // customer's wallet address and read their bot history. It is read-only, so
  // it moves no money, but it is still a data leak and it should be changed to
  // read the account from the session cookie — the same fix the other routes
  // need. Flagging it here rather than silently shipping it.
  const { wallet } = req.query;
  if (!wallet) return res.status(400).json({ error: 'wallet required' });

  try {
    const { db } = await connectToDatabase();

    const user = await db.collection('users').findOne(
      { walletAddress: wallet },
      { projection: { balanceUsdt: 1, botExpiresAt: 1, botRunning: 1, botRevoked: 1, frozen: 1, tradingFrozen: 1 } }
    );
    if (!user) return res.status(404).json({ error: 'User not found' });

    const now = new Date();
    const subscription = readSubscription(user, now);

    const { recent, open, performance } = await getBotActivitySummary(
      db,
      wallet,
      { limit: ACTIVITY_LIMIT }
    );

    return res.status(200).json({
      balance: Number((user.balanceUsdt || 0).toFixed(2)),
      // Can they afford to subscribe right now? Saves the page doing the maths.
      canAfford: (user.balanceUsdt || 0) >= BOT_PRICE_USDT,
      frozen: user.frozen === true,
      tradingFrozen: user.tradingFrozen === true,

      subscription,

      recentActivity: recent,
      openPositions: open,
      performance,
    });
  } catch (err) {
    console.error('[algobot-info]', err);
    return res.status(500).json({ error: 'Could not load AlgoBot info' });
  }
}
