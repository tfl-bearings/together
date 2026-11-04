import assert from 'node:assert/strict';
import { FakeDb } from './fakedb.mjs';
import { loadRoute, mongo, middleware } from './loader.mjs';

const submit = await loadRoute('otc/pages/api/bot-claim.js');
const review = await loadRoute('admin/pages/api/bot-claims.js');
const info = await loadRoute('otc/pages/api/algobot-info.js');
const subscribe = await loadRoute('otc/pages/api/subscribe.js');
const toggle = await loadRoute('otc/pages/api/bot-toggle.js');

export const tests = [];
const t = (n, f) => tests.push([n, f]);

const W = 'acct_claimer';
const CLAIM = {
  solanaAddress: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU',
  txHash: '5VERv8NMvQ9JVLGZk3Yd6nYfBW2tgNM5ZXueUcBsFTfhU6hgNtEHRspsJLM7mQULvCtFkLoKHXJDRs3hLDN5yTHu',
  screenshotBase64: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAA=',
};
const res = () => ({ statusCode: 0, body: null, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } });
function mkDb(user = {}) {
  const d = new FakeDb(); d.seq = 100;
  d.collection('users').docs.push({ _id: 'u1', walletAddress: W, email: 'claimer@example.com', balanceUsdt: 40, ...user });
  return d;
}
const call = async (handler, db, { method = 'POST', body = {}, wallet = W } = {}) => {
  mongo.__setDb(db); const r = res();
  await handler({ method, body, query: {}, headers: {}, cookies: {}, sessionWallet: wallet }, r);
  return r;
};
const page = async (db, wallet = W) => (await call(info, db, { method: 'GET', wallet })).body;
// fakedb ids look like "id101"; give the stored claim a 24-hex id so the admin route accepts it.
async function submitClaim(db) {
  const r = await call(submit, db, { body: CLAIM }); assert.equal(r.statusCode, 200, JSON.stringify(r.body));
  db.collection('bot_claims').docs[0]._id = 'a'.repeat(24);
  return 'a'.repeat(24);
}
const approve = (db, id) => call(review, db, { body: { action: 'approve', claimId: id } });
const user = db => db.collection('users').docs[0];
const days = d => (new Date(d) - Date.now()) / 86400000;

t('FLOW: submit -> page shows "under review" and no subscription yet', async () => {
  const db = mkDb(); await submitClaim(db);
  const p = await page(db);
  assert.equal(p.claim.status, 'pending');
  assert.equal(p.subscription.active, false);
});

t('FLOW: admin approval activates AlgoBot for 30 days and the AlgoBot page shows it (this was the bug)', async () => {
  const db = mkDb(); const id = await submitClaim(db);
  const r = await approve(db, id); assert.equal(r.statusCode, 200, JSON.stringify(r.body));
  const p = await page(db);
  assert.equal(p.subscription.active, true, 'page now reads the same fields the approval writes');
  assert.ok(days(p.subscription.expiresAt) > 29.9 && days(p.subscription.expiresAt) < 30.1);
  assert.equal(p.claim.status, 'approved'); assert.ok(p.claim.grantedUntil);
  assert.equal(user(db).balanceUsdt, 40, 'a free month never touches the balance');
});

t('FLOW: after approval the user can start the bot, and the bot cron would pick the account up', async () => {
  const db = mkDb(); await approve(db, await submitClaim(db));
  const r = await call(toggle, db, { body: { running: true } });
  assert.equal(r.statusCode, 200, JSON.stringify(r.body));
  const u = user(db);
  // the exact eligibility filter bot-trader.js uses
  assert.ok(u.aiSubscriptionActive === true && new Date(u.aiSubscriptionExpiresAt) > new Date() && u.botRunning === true);
  assert.equal((await page(db)).subscription.botRunning, true);
});

t('Duplicate approval (double-click or two admins) grants one month only', async () => {
  const db = mkDb(); const id = await submitClaim(db);
  const rs = await Promise.all([approve(db, id), approve(db, id), approve(db, id)]);
  assert.equal(rs.filter(r => r.statusCode === 200).length, 1);
  assert.ok(days(user(db).aiSubscriptionExpiresAt) < 30.1, 'not 60 or 90 days');
  assert.equal(db.collection('subscription_payments').docs.length, 1);
});

t('Rejected claim activates nothing and the page explains why', async () => {
  const db = mkDb(); const id = await submitClaim(db);
  const r = await call(review, db, { body: { action: 'reject', claimId: id, reason: 'No matching payment found' } });
  assert.equal(r.statusCode, 200);
  const p = await page(db);
  assert.equal(p.subscription.active, false); assert.equal(user(db).aiSubscriptionActive, undefined);
  assert.equal(p.claim.status, 'rejected'); assert.equal(p.claim.rejectionReason, 'No matching payment found');
});

t('Non-admins cannot approve', async () => {
  const db = mkDb(); const id = await submitClaim(db);
  middleware.__setSession(null);
  const r = await approve(db, id);
  middleware.__setSession({ email: 'owner@bitwayfxmarkets.com' });
  assert.equal(r.statusCode, 401); assert.equal(user(db).aiSubscriptionActive, undefined);
  assert.equal(db.collection('bot_claims').docs[0].status, 'pending');
});

t('DB failure while extending the subscription: claim goes back to pending, nothing granted; a retry grants once', async () => {
  const db = mkDb(); const id = await submitClaim(db);
  const users = db.collection('users'); const real = users.updateOne.bind(users);
  users.updateOne = async () => { throw new Error('connection reset'); };
  const r = await approve(db, id);
  users.updateOne = real;
  assert.equal(r.statusCode, 500);
  assert.equal(db.collection('bot_claims').docs[0].status, 'pending');
  assert.equal(user(db).aiSubscriptionActive, undefined);
  assert.equal(db.collection('subscription_payments').docs.length, 0);
  assert.equal((await approve(db, id)).statusCode, 200);
  assert.ok(days(user(db).aiSubscriptionExpiresAt) < 30.1);
});

t('DB error reported AFTER the subscription write landed: counted as granted, records complete, no second month', async () => {
  const db = mkDb(); const id = await submitClaim(db);
  const users = db.collection('users'); const real = users.updateOne.bind(users);
  users.updateOne = async (...a) => { await real(...a); throw new Error('reply lost after write'); };
  const r = await approve(db, id);
  users.updateOne = real;
  assert.equal(r.statusCode, 200, JSON.stringify(r.body));
  assert.equal(db.collection('bot_claims').docs[0].status, 'approved');
  assert.ok(db.collection('bot_claims').docs[0].grantedUntil);
  assert.ok(days(user(db).aiSubscriptionExpiresAt) < 30.1);
  const pays = db.collection('subscription_payments').docs;
  assert.equal(pays.length, 1); assert.equal(pays[0].amountUsdt, 0);
  assert.equal((await approve(db, id)).statusCode, 409, 'cannot be approved again');
});

t('DB failure while writing the $0 payment record: nothing granted, claim back in the queue, retry grants once', async () => {
  const db = mkDb(); const id = await submitClaim(db);
  const pays = db.collection('subscription_payments'); const real = pays.updateOne.bind(pays);
  pays.updateOne = async () => { throw new Error('write concern timeout'); };
  const r = await approve(db, id);
  pays.updateOne = real;
  assert.equal(r.statusCode, 500);
  assert.equal(db.collection('bot_claims').docs[0].status, 'pending');
  assert.equal(user(db).aiSubscriptionActive, undefined);
  assert.equal((await approve(db, id)).statusCode, 200);
  assert.equal(pays.docs.length, 1);
});

t('A PAID subscription also shows on the page, at the price subscribe actually charged', async () => {
  const db = mkDb({ balanceUsdt: 500 });
  db.collection('platform_config').docs.push({ key: 'ai_subscription_price_usdt', value: 120 });
  assert.equal((await page(db)).price, 120, 'page price = charged price (was a separate $150 default)');
  const r = await call(subscribe, db); assert.equal(r.statusCode, 200);
  assert.equal(user(db).balanceUsdt, 380);
  assert.equal((await page(db)).subscription.active, true);
});

t('The page only sees the signed-in account, and lists that account\'s bot trades', async () => {
  const db = mkDb();
  db.collection('users').docs.push({ _id: 'u2', walletAddress: 'acct_other', balanceUsdt: 999, aiSubscriptionActive: true, aiSubscriptionExpiresAt: new Date(Date.now() + 864e5) });
  db.collection('trades').docs.push(
    { _id: 't1', walletAddress: W, symbol: 'BTC', direction: 'buy', amount: 10, pnl: 1.5, status: 'closed', botManaged: true, signalReason: 'Momentum +2%', closedAt: new Date() },
    { _id: 't2', walletAddress: W, symbol: 'ETH', direction: 'buy', amount: 10, pnl: 9, status: 'closed', closedAt: new Date() },
    { _id: 't3', walletAddress: 'acct_other', symbol: 'SOL', direction: 'sell', amount: 10, pnl: 4, status: 'closed', botManaged: true, closedAt: new Date() },
  );
  const p = await page(db);
  assert.equal(p.balance, 40);
  assert.deepEqual(p.recentTrades.map(x => x.symbol), ['BTC'], 'only this account\'s BOT trades');
  assert.equal(p.recentTrades[0].signalReason, 'Momentum +2%');
  const anon = await page(db, null);
  assert.equal(anon.subscription, null); assert.equal(anon.balance, undefined);
});
