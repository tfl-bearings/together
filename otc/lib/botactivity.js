// otc/lib/botActivity.js
//
// The one place that reads AlgoBot trade history out of the `trades` collection.
// algobot-info.js (and anything else that needs bot history) imports from here
// instead of writing its own query, so the definition of "a bot trade" lives in
// exactly one file.
//
// ─────────────────────────────────────────────────────────────────────────────
// BEFORE YOU DEPLOY: check FIELDS below against a real trade document.
// Open one bot trade in MongoDB Atlas and make the names match. Everything
// else in this file reads through FIELDS, so that object is the only thing
// you should ever need to edit.
// ─────────────────────────────────────────────────────────────────────────────

const FIELDS = {
  owner: 'walletAddress',   // which account the trade belongs to
  symbol: 'symbol',         // 'BTC', 'XRP', ...
  direction: 'direction',   // 'buy' | 'sell'
  size: 'amount',           // position size in USDT
  entry: 'entryPrice',
  exit: 'exitPrice',
  pnl: 'pnl',               // realised P&L in USDT, written at close
  status: 'status',         // 'open' | 'closed'
  openedAt: 'openedAt',
  closedAt: 'closedAt',
  reason: 'reason',         // the sentence aiSignals.js produced
  confidence: 'confidence',
};

// How a bot trade is distinguished from a trade the customer placed by hand.
// Both spellings are accepted because older rows may carry the other one.
// Once you have confirmed which one your rows actually use, delete the other.
const BOT_MARKERS = [
  { source: 'bot' },
  { isBot: true },
];

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

function clampLimit(limit) {
  const n = Number(limit);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_LIMIT;
  return Math.min(Math.floor(n), MAX_LIMIT);
}

// Builds the Mongo filter for one account's bot trades.
function botFilter(owner, status) {
  const filter = {
    [FIELDS.owner]: owner,
    $or: BOT_MARKERS,
  };
  if (status) filter[FIELDS.status] = status;
  return filter;
}

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

// Turns a raw trade document into exactly what the UI needs — and nothing else.
// Anything not listed here never reaches the browser.
function toActivityRow(doc) {
  const pnl = num(doc[FIELDS.pnl]);
  return {
    id: String(doc._id),
    symbol: doc[FIELDS.symbol] || '',
    direction: doc[FIELDS.direction] === 'sell' ? 'sell' : 'buy',
    size: num(doc[FIELDS.size]),
    entryPrice: num(doc[FIELDS.entry]),
    exitPrice: num(doc[FIELDS.exit]),
    pnl,
    outcome: pnl > 0 ? 'win' : pnl < 0 ? 'loss' : 'flat',
    reason: doc[FIELDS.reason] || '',
    confidence: num(doc[FIELDS.confidence]),
    openedAt: doc[FIELDS.openedAt] || null,
    closedAt: doc[FIELDS.closedAt] || null,
  };
}

/**
 * The rows behind "Recent AlgoBot activity" — closed bot trades, newest first.
 */
export async function getRecentBotActivity(db, owner, { limit } = {}) {
  if (!db || !owner) return [];

  const docs = await db
    .collection('trades')
    .find(botFilter(owner, 'closed'))
    .sort({ [FIELDS.closedAt]: -1, _id: -1 })
    .limit(clampLimit(limit))
    .toArray();

  return docs.map(toActivityRow);
}

/**
 * Bot positions that are still open, newest first. Use this for a
 * "currently in the market" block above the history list.
 */
export async function getOpenBotPositions(db, owner, { limit } = {}) {
  if (!db || !owner) return [];

  const docs = await db
    .collection('trades')
    .find(botFilter(owner, 'open'))
    .sort({ [FIELDS.openedAt]: -1, _id: -1 })
    .limit(clampLimit(limit))
    .toArray();

  return docs.map(toActivityRow);
}

/**
 * Honest lifetime numbers for this account's bot, computed from every closed
 * bot trade — not just the ones shown in the list. Aggregated in Mongo so it
 * stays cheap as the history grows.
 */
export async function getBotPerformance(db, owner) {
  const empty = {
    totalTrades: 0, wins: 0, losses: 0, winRate: 0,
    netPnl: 0, grossProfit: 0, grossLoss: 0,
    bestTrade: 0, worstTrade: 0, firstTradeAt: null, lastTradeAt: null,
  };
  if (!db || !owner) return empty;

  const [row] = await db.collection('trades').aggregate([
    { $match: botFilter(owner, 'closed') },
    {
      $group: {
        _id: null,
        totalTrades: { $sum: 1 },
        netPnl: { $sum: { $ifNull: [`$${FIELDS.pnl}`, 0] } },
        wins: { $sum: { $cond: [{ $gt: [`$${FIELDS.pnl}`, 0] }, 1, 0] } },
        losses: { $sum: { $cond: [{ $lt: [`$${FIELDS.pnl}`, 0] }, 1, 0] } },
        grossProfit: {
          $sum: { $cond: [{ $gt: [`$${FIELDS.pnl}`, 0] }, `$${FIELDS.pnl}`, 0] },
        },
        grossLoss: {
          $sum: { $cond: [{ $lt: [`$${FIELDS.pnl}`, 0] }, `$${FIELDS.pnl}`, 0] },
        },
        bestTrade: { $max: { $ifNull: [`$${FIELDS.pnl}`, 0] } },
        worstTrade: { $min: { $ifNull: [`$${FIELDS.pnl}`, 0] } },
        firstTradeAt: { $min: `$${FIELDS.closedAt}` },
        lastTradeAt: { $max: `$${FIELDS.closedAt}` },
      },
    },
  ]).toArray();

  if (!row || !row.totalTrades) return empty;

  const round = (n) => Math.round(num(n) * 100) / 100;

  return {
    totalTrades: row.totalTrades,
    wins: row.wins,
    losses: row.losses,
    winRate: Math.round((row.wins / row.totalTrades) * 1000) / 10, // 1 decimal
    netPnl: round(row.netPnl),
    grossProfit: round(row.grossProfit),
    grossLoss: round(row.grossLoss),
    bestTrade: round(row.bestTrade),
    worstTrade: round(row.worstTrade),
    firstTradeAt: row.firstTradeAt || null,
    lastTradeAt: row.lastTradeAt || null,
  };
}

/**
 * One call for everything the AlgoBot page's activity section needs.
 * Runs the three reads in parallel.
 */
export async function getBotActivitySummary(db, owner, { limit } = {}) {
  const [recent, open, performance] = await Promise.all([
    getRecentBotActivity(db, owner, { limit }),
    getOpenBotPositions(db, owner, { limit }),
    getBotPerformance(db, owner),
  ]);
  return { recent, open, performance };
}

// Exported for tests and for the indexes note in README.
export const __internals = { FIELDS, BOT_MARKERS, botFilter, toActivityRow, clampLimit };
