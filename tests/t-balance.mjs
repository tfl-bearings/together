import assert from 'node:assert/strict';
import { FakeDb } from './fakedb.mjs';
import { loadRoute, mongo, middleware } from './loader.mjs';

// The REAL routes and settlement/pricing code; only the database, session and network are stand-ins.
let btc = 100000;
// Answers both the Binance ticker (settlement) and CoinGecko (dashboard display) shapes.
globalThis.fetch = async () => ({ ok: true, json: async () => ({ price: String(btc), bitcoin: { usd: btc, usd_24h_change: 0 } }) });

const openTrade = await loadRoute('otc/pages/api/open-trade.js');
const closeTrade = await loadRoute('otc/pages/api/close-trade.js');
const stopLossCron = await loadRoute('otc/pages/api/cron/check-stop-loss.js');
const dashboard = await loadRoute('otc/pages/api/dashboard.js');
const adminTrades = await loadRoute('admin/pages/api/trades.js');
const adminUsers = await loadRoute('admin/pages/api/users.js');

export const tests = [];
const t = (n, f) => tests.push([n, f]);

const W = 'acct_test';
const SPREAD = 0.003;
const res = () => ({ statusCode: 0, body: null, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } });
function mkDb(balance = 600) {
  const d = new FakeDb();
  d.collection('users').docs.push({ _id: 'u1', walletAddress: W, email: 'test@example.com', balanceUsdt: balance });
  return d;
}
const call = async (handler, db, { method = 'POST', body = {}, query = {}, wallet = W } = {}) => {
  mongo.__setDb(db); const r = res();
  await handler({ method, body, query, headers: {}, cookies: {}, sessionWallet: wallet }, r);
  return r;
};
const bal = db => db.collection('users').docs[0].balanceUsdt;
const open = async (db, amount, direction = 'buy', extra = {}) => {
  const r = await call(openTrade, db, { body: { symbol: 'BTC', direction, amount, ...extra } });
  assert.equal(r.statusCode, 200, JSON.stringify(r.body)); return r.body.tradeId;
};
const close = (db, tradeId) => call(closeTrade, db, { body: { tradeId } });
// What the user should net on a buy, entered at `from` and exited at `to`, with the spread both ways.
const buyPnl = (margin, from, to) => ((to * (1 - SPREAD)) - from * (1 + SPREAD)) / (from * (1 + SPREAD)) * margin;
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} vs ${b}`);

t('OPEN debits exactly the margin; CLOSE returns margin + P&L, so the net change is only the P&L', async () => {
  const db = mkDb(600); btc = 100000;
  const id = await open(db, 100);
  near(bal(db), 500, 'margin reserved at open');
  btc = 102000;
  const r = await close(db, id);
  assert.equal(r.statusCode, 200);
  const pnl = buyPnl(100, 100000, 102000);
  near(bal(db), 600 + pnl, 'net change is the P&L');
  // The API reports `returned` rounded to 4 dp. This is the "jump" a user sees on close: margin + P&L.
  assert.ok(Math.abs(r.body.returned - (100 + pnl)) < 1e-4, `returned ${r.body.returned}`);
});

t('A losing trade lowers the balance by exactly the loss', async () => {
  const db = mkDb(600); btc = 100000;
  const id = await open(db, 100);
  btc = 98000; await close(db, id);
  const pnl = buyPnl(100, 100000, 98000);
  assert.ok(pnl < 0); near(bal(db), 600 + pnl, 'loss applied');
  assert.ok(bal(db) < 600);
});

t('SELL positions settle the right way round', async () => {
  const db = mkDb(600); btc = 100000;
  const id = await open(db, 50, 'sell');
  btc = 99000; await close(db, id);
  const entry = 100000 * (1 - SPREAD), exit = 99000 * (1 + SPREAD);
  near(bal(db), 600 + ((entry - exit) / entry) * 50, 'sell profit');
});

t('Small trades never add an arbitrary $100: ten $10 round trips at a flat price only cost the spread', async () => {
  const db = mkDb(600); btc = 100000;
  for (let i = 0; i < 10; i++) { const id = await open(db, 10); const before = bal(db); await close(db, id); assert.ok(bal(db) - before < 10.01, 'close returns at most the $10 margin'); }
  const perTrip = buyPnl(10, 100000, 100000);
  near(bal(db), 600 + 10 * perTrip, 'only spread cost');
  assert.ok(bal(db) < 600);
});

t('Double-clicked close: one request settles, the other is refused, credited once', async () => {
  const db = mkDb(600); btc = 100000;
  const id = await open(db, 100);
  btc = 101000;
  const [a, b] = await Promise.all([close(db, id), close(db, id)]);
  assert.deepEqual([a.statusCode, b.statusCode].sort(), [200, 409]);
  near(bal(db), 600 + buyPnl(100, 100000, 101000), 'credited exactly once');
});

t('Close All firing FIVE concurrent closes of one trade: exactly one credit, four refusals', async () => {
  const db = mkDb(600); btc = 100000;
  const id = await open(db, 100);          // margin reserved -> balance 500
  btc = 101000;
  const results = await Promise.all([close(db, id), close(db, id), close(db, id), close(db, id), close(db, id)]);
  const codes = results.map(r => r.statusCode).sort();
  assert.deepEqual(codes, [200, 409, 409, 409, 409], 'one winner, four losers');
  near(bal(db), 600 + buyPnl(100, 100000, 101000), 'the stake came back exactly once, not five times');
  assert.equal(db.collection('trades').docs.filter(t => t.status === 'closed').length, 1);
});

t('A corrupt trade (entryPrice 0 -> Infinity P&L) settles flat and never mints money', async () => {
  const db = mkDb(500); // margin for the trade below was already reserved
  db.collection('trades').docs.push({
    _id: 'corrupt1', walletAddress: W, symbol: 'BTC', direction: 'buy',
    amount: 100, leverage: 1, exposure: 100, entryPrice: 0, status: 'open', openedAt: new Date(),
  });
  btc = 100000;
  const r = await close(db, 'corrupt1');
  assert.equal(r.statusCode, 200, JSON.stringify(r.body));
  near(bal(db), 600, 'only the $100 stake is returned — not Infinity');
  const closed = db.collection('trades').docs.find(t => t._id === 'corrupt1');
  assert.equal(closed.pnl, 0, 'a non-finite P&L is stored as 0, never Infinity/NaN');
  assert.ok(Number.isFinite(bal(db)), 'balance stays a finite number');
});

t('Manual close racing the stop-loss cron on the same trade pays out once', async () => {
  const db = mkDb(600); btc = 100000;
  const id = await open(db, 100, 'buy', { stopLoss: 99500 });
  btc = 99000; // stop loss hit
  await Promise.all([close(db, id), call(stopLossCron, db, { method: 'GET' })]);
  assert.equal(db.collection('trades').docs[0].status, 'closed');
  near(bal(db), 600 + buyPnl(100, 100000, 99000), 'one settlement only');
});

t('ADMIN neutral force-close racing the user close: exactly one of them settles', async () => {
  const db = mkDb(600); btc = 100000;
  const id = await open(db, 100);
  btc = 101000;
  const [user, admin] = await Promise.all([close(db, id), call(adminTrades, db, { body: { action: 'force_close', tradeId: id } })]);
  const settled = [user.statusCode, admin.statusCode].filter(c => c === 200).length;
  assert.equal(settled, 1, `exactly one close wins (${user.statusCode}/${admin.statusCode})`);
  const b = bal(db);
  assert.ok(Math.abs(b - 600) < 2, `balance ${b} must be ~600 (user P&L or neutral), not 700`);
});

t('ADMIN force-close of a trade the user ALREADY closed (admin screen loaded before) refunds nothing', async () => {
  const db = mkDb(600); btc = 100000;
  const id = await open(db, 100);
  btc = 101000; await close(db, id);
  const afterUser = bal(db);
  // The admin's read happened before the user's close, so it still sees the trade as open.
  const coll = db.collection('trades'); const realFindOne = coll.findOne.bind(coll);
  coll.findOne = async (f) => (f && f.status === 'open') ? realFindOne({ _id: f._id }) : realFindOne(f);
  const r = await call(adminTrades, db, { body: { action: 'force_close', tradeId: id } });
  assert.equal(r.statusCode, 409);
  near(bal(db), afterUser, 'margin was NOT refunded a second time (old code added +$100 here)');
});

t('ADMIN emergency close-all and per-user force-close skip trades already settled elsewhere', async () => {
  const db = mkDb(600); btc = 100000;
  const a = await open(db, 100); await open(db, 100);
  await close(db, a);                                  // user closes one first
  const afterUser = bal(db);
  // Simulate the admin's read happening before that close: make the closed trade look "open" to their find().
  const coll = db.collection('trades'); const realFind = coll.find.bind(coll);
  coll.find = (f) => (f && f.status === 'open') ? realFind({}) : realFind(f);
  const r = await call(adminTrades, db, { body: { action: 'force_close_all', tradeId: 'x' } });
  assert.equal(r.body.closedCount, 1, 'only the still-open trade is counted');
  near(bal(db), afterUser + 100, 'only the still-open margin is returned');
  const db2 = mkDb(600); const x = await open(db2, 100); await open(db2, 100); await close(db2, x);
  const after2 = bal(db2); const c2 = db2.collection('trades'); const rf2 = c2.find.bind(c2);
  c2.find = (f) => (f && f.status === 'open') ? rf2({}) : rf2(f);
  middleware.__setSession({ email: 'owner@bitwayfxmarkets.com' });
  await call(adminUsers, db2, { body: { action: 'force_close_all_trades', walletAddress: W } });
  near(bal(db2), after2 + 100, 'per-user force-close returns only the still-open margin');
});

t('Dashboard: available + margin in open trades + open P&L = equity, and closing moves margin back without creating money', async () => {
  const db = mkDb(600); btc = 100000;
  const ids = [];
  for (let i = 0; i < 5; i++) ids.push(await open(db, 100));
  let d = (await call(dashboard, db, { method: 'GET', query: { wallet: W } })).body;
  assert.equal(d.balance, 100); assert.equal(d.openMargin, 500);
  const equityBefore = d.equity;
  for (const id of ids) await close(db, id);
  d = (await call(dashboard, db, { method: 'GET', query: { wallet: W } })).body;
  assert.equal(d.openMargin, 0);
  assert.ok(Math.abs(d.balance - equityBefore) < 0.05, `equity is conserved: ${equityBefore} -> ${d.balance}`);
  assert.ok(d.balance < 600, 'five round trips at a flat price cost the spread; nothing was gained');
});

t('Ledger check: stored balance always equals start + sum of realised P&L', async () => {
  const db = mkDb(1000);
  const moves = [[100000, 101500], [101500, 99800], [99800, 99800], [99800, 103000]];
  for (const [from, to] of moves) { btc = from; const id = await open(db, 50); btc = to; await close(db, id); }
  const realised = db.collection('trades').docs.reduce((s, x) => s + x.pnl, 0);
  near(bal(db), 1000 + realised, 'balance matches the trade ledger');
});
