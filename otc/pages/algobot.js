// otc/pages/api/algobot-info.js
//
// Everything the AlgoBot page needs, in one GET.
// Trade-history reading is delegated to lib/botActivity.js; the price comes
// from lib/botPricing.js. This route queries neither `trades` nor the price
// itself.
//
// The response keys here are the ones pages/algobot.js already reads:
//   info.price
//   info.subscription.active / .expiresAt / .botRunning
//   info.recentTrades[].direction / .symbol / .signalReason / .pnl
// Newer names are returned alongside them, so the page can be modernised
// later without this route changing again.

import { connectToDatabase } from '../../lib/mongodb';
import { getBotActivitySummary } from '../../lib/botActivity';
import { getBotPrice } from '../../lib/botPricing';

const ACTIVITY_LIMIT = 10;

function toDate(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function daysBetween(from, to) {
  return Math.ceil((to.getTime() - from.getTime()) / 86400000);
}

// Subscription state, worked out once so the page never has to.
function readSubscription(user, now, priceUsdt) {
  const expiresAt = toDate(user.botExpiresAt);
  const revoked = user.botRevoked === true;
  const active = !revoked && !!expiresAt && expiresAt.getTime() > now.getTime();
  const running = active && user.botRunning === true;

  return {
    active,
    revoked,
    expiresAt: expiresAt ? expiresAt.toISOString() : null,
    daysRemaining: active ? Math.max(0, daysBetween(now, expiresAt)) : 0,

    // The page reads `botRunning`. `running` is the same value under the
    // newer name — keep both until the page is updated.
    botRunning: running,
    running,

    priceUsdt,
    everSubscribed: !!expiresAt,
  };
}

// The page renders `t.signalReason`; botActivity produces `reason`.
// Carry both rather than making the page change.
function forPage(row) {
  return { ...row, signalReason: row.reason };
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { db } = await connectToDatabase();

    // Price is public — a signed-out visitor must see it, so it is read
    // before any account lookup.
    const price = await getBotPrice(db);

    // The page calls this route with no wallet when nobody is signed in.
    // That is not an error: show the price, hide the account detail.
    const { wallet } = req.query;
    if (!wallet) {
      return res.status(200).json({
        price,
        priceUsdt: price,
        balance: 0,
        canAfford: false,
        subscription: null,
        recentTrades: [],
        recentActivity: [],
        openPositions: [],
        performance: null,
      });
    }

    // NOTE: this reads the account from the query string, the same as
    // dashboard.js and the other routes in this app. It means anyone can pass
    // another customer's wallet and read their bot history. Read-only, so no
    // money moves, but it is still one customer seeing another's trades. The
    // fix is to take the account from the session cookie — the same fix the
    // other routes need. Flagging rather than silently shipping it.
    const user = await db.collection('users').findOne(
      { walletAddress: wallet },
      { projection: { balanceUsdt: 1, botExpiresAt: 1, botRunning: 1, botRevoked: 1, frozen: 1, tradingFrozen: 1 } }
    );
    if (!user) return res.status(404).json({ error: 'User not found' });

    const now = new Date();
    const subscription = readSubscription(user, now, price);

    const { recent, open, performance } = await getBotActivitySummary(
      db,
      wallet,
      { limit: ACTIVITY_LIMIT }
    );

    const balance = Number((user.balanceUsdt || 0).toFixed(2));

    return res.status(200).json({
      // what pages/algobot.js reads
      price,
      subscription,
      recentTrades: recent.map(forPage),

      // newer names, same data
      priceUsdt: price,
      recentActivity: recent,
      openPositions: open,
      performance,

      balance,
      canAfford: balance >= price,
      frozen: user.frozen === true,
      tradingFrozen: user.tradingFrozen === true,
    });
  } catch (err) {
    console.error('[algobot-info]', err);
    return res.status(500).json({ error: 'Could not load AlgoBot info' });
  }
}
