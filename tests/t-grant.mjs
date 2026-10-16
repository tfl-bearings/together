import assert from 'node:assert/strict';
import { FakeDb } from './fakedb.mjs';
import { loadRoute, mongo, middleware } from './loader.mjs';

const admin = await loadRoute('admin/pages/api/bot-claims.js');
const info = await loadRoute('otc/pages/api/algobot-info.js');
const toggle = await loadRoute('otc/pages/api/bot-toggle.js');
const submit = await loadRoute('otc/pages/api/bot-claim.js');

export const tests = [];
const t = (n, f) => tests.push([n, f]);

const res = () => ({ statusCode: 0, body: null, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } });
function mkDb() {
  const d = new FakeDb(); d.seq = 100;
  d.collection('users').docs.push(
    { _id: 'u1', walletAddress: 'acct_alice', email: 'alice@example.com', balanceUsdt: 25, createdAt: new Date('2026-09-01') },
    { _id: 'u2', walletAddress: 'acct_bob', email: 'bob@example.com', balanceUsdt: 900, createdAt: new Date('2026-09-15') },
    { _id: 'u3', walletAddress: 'acct_axb', email: 'a.b@example.com', balanceUsdt: 0, createdAt: new Date('2026-10-01'), passwordHash: 'secret', passwordSalt: 'salt' },
  );
  return d;
}
const call = async (handler, db, { method = 'POST', body = {}, query = {}, wallet = null } = {}) => {
  mongo.__setDb(db); const r = res();
  await handler({ method, body, query, headers: {}, cookies: {}, sessionWallet: wallet }, r);
  return r;
};
const grant = (db, walletAddress, extra = {}) => call(admin, db, { body: { action: 'grant', walletAddress, ...extra } });
const users = (db, q = '') => call(admin, db, { method: 'GET', query: { view: 'users', q } });
const userDoc = (db, w) => db.collection('users').docs.find(u => u.walletAddress === w);
const days = d => (new Date(d) - Date.now()) / 86400000;

t('PICKER lists registered users with email and AlgoBot status, newest first, and never sends password data', async () => {
  const db = mkDb();
  const r = await users(db);
  assert.equal(r.statusCode, 200);
  assert.deepEqual(r.body.users.map(u => u.email), ['a.b@example.com', 'bob@example.com', 'alice@example.com']);
  assert.equal(r.body.total, 3);
  assert.deepEqual(r.body.users[0].access, { active: false, expiresAt: null });
  assert.ok(!JSON.stringify(r.body).includes('secret') && !JSON.stringify(r.body).includes('passwordHash'));
});

t('PICKER search is case-insensitive on email or account id, and treats typed characters literally', async () => {
  const db = mkDb();
  assert.deepEqual((await users(db, 'BOB')).body.users.map(u => u.walletAddress), ['acct_bob']);
  assert.deepEqual((await users(db, 'acct_al')).body.users.map(u => u.email), ['alice@example.com']);
  assert.deepEqual((await users(db, 'a.b')).body.users.map(u => u.walletAddress), ['acct_axb'], '"." is not a wildcard');
  assert.equal((await users(db, '(*')).statusCode, 200, 'regex characters cannot break the query');
});

t('GRANT activates AlgoBot for exactly 30 days on the existing subscription fields, without touching the balance', async () => {
  const db = mkDb();
  const r = await grant(db, 'acct_alice');
  assert.equal(r.statusCode, 200, JSON.stringify(r.body));
  const u = userDoc(db, 'acct_alice');
  assert.equal(u.aiSubscriptionActive, true);
  assert.ok(days(u.aiSubscriptionExpiresAt) > 29.9 && days(u.aiSubscriptionExpiresAt) < 30.1);
  assert.equal(u.balanceUsdt, 25);
  const claim = db.collection('bot_claims').docs[0];
  assert.equal(claim.status, 'approved'); assert.equal(claim.source, 'admin_grant'); assert.equal(claim.reviewedBy, 'owner@bitgetfxmarkets.com');
  assert.ok(claim.grantedUntil);
  const pay = db.collection('subscription_payments').docs;
  assert.equal(pay.length, 1); assert.equal(pay[0].amountUsdt, 0); assert.equal(pay[0].freeMonth, true);
  assert.equal(db.collection('admin_logs').docs.at(-1).action, 'bot_free_month_grant');
});

t('GRANTED USER: logging in shows AlgoBot as active (no claim needed) and they can start the bot', async () => {
  const db = mkDb(); await grant(db, 'acct_alice');
  const p = (await call(info, db, { method: 'GET', wallet: 'acct_alice' })).body;
  assert.equal(p.subscription.active, true);
  assert.equal(p.claim.status, 'approved', 'the AlgoBot page shows "free month granted"');
  const r = await call(toggle, db, { body: { running: true }, wallet: 'acct_alice' });
  assert.equal(r.statusCode, 200); assert.equal(userDoc(db, 'acct_alice').botRunning, true);
  // and the customer can't then file a claim for a second month
  const again = await call(submit, db, { wallet: 'acct_alice', body: {
    solanaAddress: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU', txHash: '0x' + 'ab'.repeat(32),
    screenshotBase64: 'data:image/png;base64,iVBORw0KGgo=' } });
  assert.equal(again.statusCode, 409);
});

t('APPROVED LIST shows email, source, grant date, expiry and live access', async () => {
  const db = mkDb(); await grant(db, 'acct_alice');
  const r = await call(admin, db, { method: 'GET', query: { status: 'approved' } });
  const c = r.body.claims[0];
  assert.equal(c.email, 'alice@example.com'); assert.equal(c.source, 'admin_grant');
  assert.ok(c.reviewedAt && c.grantedUntil); assert.equal(c.access.active, true);
  assert.equal(r.body.counts.approved, 1);
});

t('DUPLICATE grant is refused and changes nothing', async () => {
  const db = mkDb(); await grant(db, 'acct_alice');
  const before = +new Date(userDoc(db, 'acct_alice').aiSubscriptionExpiresAt);
  const r = await grant(db, 'acct_alice');
  assert.equal(r.statusCode, 409); assert.match(r.body.error, /already received their free month/);
  assert.equal(+new Date(userDoc(db, 'acct_alice').aiSubscriptionExpiresAt), before);
  assert.equal(db.collection('bot_claims').docs.length, 1); assert.equal(db.collection('subscription_payments').docs.length, 1);
  const listed = (await users(db, 'alice')).body.users[0];
  assert.ok(listed.freeMonthGrantedAt, 'picker shows the free month as used');
});

t('Two admins granting at the same moment give ONE month and leave ONE record', async () => {
  const db = mkDb();
  const rs = await Promise.all([grant(db, 'acct_alice'), grant(db, 'acct_alice'), grant(db, 'acct_alice')]);
  assert.equal(rs.filter(r => r.statusCode === 200).length, 1);
  assert.ok(days(userDoc(db, 'acct_alice').aiSubscriptionExpiresAt) < 30.1);
  assert.equal(db.collection('bot_claims').docs.filter(c => c.status === 'approved').length, 1);
  assert.equal(db.collection('subscription_payments').docs.length, 1);
});

t('ACTIVE paid subscription: refused unless the admin confirms; confirming adds 30 days on the end', async () => {
  const db = mkDb();
  const paidUntil = new Date(Date.now() + 10 * 86400000);
  Object.assign(userDoc(db, 'acct_bob'), { aiSubscriptionActive: true, aiSubscriptionExpiresAt: paidUntil });
  const first = await grant(db, 'acct_bob');
  assert.equal(first.statusCode, 409); assert.equal(first.body.code, 'ACTIVE_SUBSCRIPTION');
  assert.equal(+new Date(userDoc(db, 'acct_bob').aiSubscriptionExpiresAt), +paidUntil, 'untouched without confirmation');
  assert.equal(db.collection('bot_claims').docs.length, 0);
  const ok = await grant(db, 'acct_bob', { confirmExtend: true });
  assert.equal(ok.statusCode, 200);
  const d = days(userDoc(db, 'acct_bob').aiSubscriptionExpiresAt);
  assert.ok(d > 39.9 && d < 40.1, `expected ~40 days, got ${d}`);
});

t('A user with a PENDING claim: the grant resolves that claim instead of creating a second record', async () => {
  const db = mkDb();
  db.collection('bot_claims').docs.push({ _id: 'c'.repeat(24), walletAddress: 'acct_alice', status: 'pending', txHash: 'x', submittedAt: new Date() });
  const r = await grant(db, 'acct_alice');
  assert.equal(r.statusCode, 200);
  const claims = db.collection('bot_claims').docs;
  assert.equal(claims.length, 1); assert.equal(claims[0].status, 'approved'); assert.equal(claims[0].grantSource, 'admin');
});

t('Free month already given through an approved claim: Add user refuses a second one', async () => {
  const db = mkDb();
  db.collection('bot_claims').docs.push({ _id: 'd'.repeat(24), walletAddress: 'acct_alice', status: 'pending', txHash: 'y', submittedAt: new Date() });
  assert.equal((await call(admin, db, { body: { action: 'approve', claimId: 'd'.repeat(24) } })).statusCode, 200);
  const r = await grant(db, 'acct_alice', { confirmExtend: true });
  assert.equal(r.statusCode, 409);
  assert.ok(days(userDoc(db, 'acct_alice').aiSubscriptionExpiresAt) < 30.1);
});

t('UNAUTHORIZED: no admin session cannot list users or grant', async () => {
  const db = mkDb();
  middleware.__setSession(null);
  const list = await users(db); const g = await grant(db, 'acct_alice');
  middleware.__setSession({ email: 'owner@bitgetfxmarkets.com' });
  assert.equal(list.statusCode, 401); assert.equal(g.statusCode, 401);
  assert.equal(userDoc(db, 'acct_alice').aiSubscriptionActive, undefined);
  assert.equal(db.collection('bot_claims').docs.length, 0);
});

t('Bad input and unknown users are refused cleanly', async () => {
  const db = mkDb();
  for (const w of ['', '   ', null, 123, { $ne: null }]) assert.equal((await grant(db, w)).statusCode, 400, JSON.stringify(w));
  assert.equal((await grant(db, 'acct_nobody')).statusCode, 404);
  assert.equal(db.collection('bot_claims').docs.length, 0);
});

t('DB failure during the grant leaves no record, no payment row and no subscription change; a retry works', async () => {
  const db = mkDb();
  const usersCol = db.collection('users'); const realU = usersCol.updateOne.bind(usersCol);
  usersCol.updateOne = async () => { throw new Error('connection reset'); };
  const r = await grant(db, 'acct_alice');
  usersCol.updateOne = realU;
  assert.equal(r.statusCode, 500); assert.match(r.body.error, /Nothing was changed/);
  assert.equal(db.collection('bot_claims').docs.length, 0, 'the half-made record is removed');
  assert.equal(userDoc(db, 'acct_alice').aiSubscriptionActive, undefined);
  assert.equal(db.collection('subscription_payments').docs.length, 0, 'the $0 row is removed too');
  assert.equal((await grant(db, 'acct_alice')).statusCode, 200);
  assert.ok(days(userDoc(db, 'acct_alice').aiSubscriptionExpiresAt) < 30.1);
});

t('DB error reported AFTER the grant landed: counted as granted, record kept, no second month', async () => {
  const db = mkDb();
  const usersCol = db.collection('users'); const realU = usersCol.updateOne.bind(usersCol);
  usersCol.updateOne = async (...a) => { await realU(...a); throw new Error('reply lost after write'); };
  const r = await grant(db, 'acct_alice');
  usersCol.updateOne = realU;
  assert.equal(r.statusCode, 200, JSON.stringify(r.body));
  const claims = db.collection('bot_claims').docs;
  assert.equal(claims.length, 1); assert.equal(claims[0].status, 'approved'); assert.ok(claims[0].grantedUntil);
  assert.equal(db.collection('subscription_payments').docs.length, 1);
  assert.equal((await grant(db, 'acct_alice')).statusCode, 409);
});
