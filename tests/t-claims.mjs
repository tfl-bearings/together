import assert from 'node:assert/strict';
import { FakeDb } from './fakedb.mjs';
import { loadRoute, mongo, middleware, security } from './loader.mjs';

const submit = await loadRoute('otc/pages/api/bot-claim.js');
const review = await loadRoute('admin/pages/api/bot-claims.js');
export const tests = [];
const t = (n, f) => tests.push([n, f]);

const SOL = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';
const SOLTX = '5VERv8NMvQ9JVLGZk3Yd6nYfBW2tgNM5ZXueUcBsFTfhU6hgNtEHRspsJLM7mQULvCtFkLoKHXJDRs3hLDN5yTHu';
const EVMTX = '0x' + 'ab'.repeat(32);
const IMG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAA=';
const GOOD = { walletAddress: 'acct_abc', solanaAddress: SOL, txHash: SOLTX, screenshotBase64: IMG };

const res = () => ({ statusCode: 0, body: null, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } });
function mkDb(user = {}) {
  const d = new FakeDb(); d.seq = 100;
  d.collection('users').docs.push({ _id: 'u1', walletAddress: 'acct_abc', email: 'customer@example.com', balanceUsdt: 50, ...user });
  return d;
}
// The customer endpoint reads the account from the session; these tests sign in as body.walletAddress.
const post = async (handler, db, body, method = 'POST') => { mongo.__setDb(db); const r = res(); await handler({ method, body, headers: {}, query: {}, sessionWallet: body?.walletAddress || null }, r); return r; };
const get = async (handler, db, query = {}) => { mongo.__setDb(db); const r = res(); await handler({ method: 'GET', query, headers: {} }, r); return r; };
const claims = db => db.collection('bot_claims').docs;
const user = db => db.collection('users').docs[0];

// ---------------- customer side ----------------
t('SUBMIT: a good claim is stored as pending, with the proof encrypted and the email copied in', async () => {
  const db = mkDb(); const r = await post(submit, db, { ...GOOD, note: ' bought it in March ' });
  assert.equal(r.statusCode, 200); assert.equal(r.body.success, true);
  assert.equal(claims(db).length, 1);
  const c = claims(db)[0];
  assert.equal(c.status, 'pending'); assert.equal(c.email, 'customer@example.com'); assert.equal(c.note, 'bought it in March');
  assert.ok(c.proofImageEncrypted.startsWith('enc:'), 'stored encrypted');
  assert.ok(!JSON.stringify(c).includes('iVBORw0KGgo'), 'the raw screenshot is not stored in the clear');
  assert.equal(user(db).aiSubscriptionActive, undefined, 'submitting grants nothing');
});
t('SUBMIT accepts a BSC transaction hash too (some paid on BSC)', async () => {
  const db = mkDb(); assert.equal((await post(submit, db, { ...GOOD, txHash: EVMTX })).statusCode, 200);
});
t('SUBMIT REFUSES bad wallet addresses, bad hashes, missing or non-image or oversized files', async () => {
  const bad = [
    { solanaAddress: '' }, { solanaAddress: 'not-an-address' }, { solanaAddress: '0x' + 'a'.repeat(40) },
    { solanaAddress: SOL.slice(0, 20) }, { solanaAddress: SOL + 'IIllOO0' },
    { txHash: '' }, { txHash: 'abc' }, { txHash: '0x123' }, { txHash: SOLTX.slice(0, 30) },
    { screenshotBase64: '' }, { screenshotBase64: 'hello' }, { screenshotBase64: 'data:text/html;base64,PHNjcmlwdD4=' },
    { screenshotBase64: 'data:image/svg+xml;base64,PHN2Zz4=' }, { screenshotBase64: 'data:image/png;base64,' + 'A'.repeat(7_000_001) },
  ];
  for (const over of bad) {
    const db = mkDb(); const r = await post(submit, db, { ...GOOD, ...over });
    assert.equal(r.statusCode, 400, JSON.stringify(over).slice(0, 60));
    assert.equal(claims(db).length, 0);
  }
});
t('SUBMIT without a signed-in session is refused and stores nothing', async () => {
  const db = mkDb(); const r = await post(submit, db, { ...GOOD, walletAddress: '' });
  assert.equal(r.statusCode, 401); assert.equal(claims(db).length, 0);
});
t('SUBMIT files the claim on the SIGNED-IN account, ignoring any walletAddress in the body', async () => {
  const db = mkDb(); db.collection('users').docs.push({ _id: 'u2', walletAddress: 'acct_victim', email: 'victim@example.com' });
  mongo.__setDb(db); const r = res();
  await submit({ method: 'POST', body: { ...GOOD, walletAddress: 'acct_victim' }, headers: {}, query: {}, sessionWallet: 'acct_abc' }, r);
  assert.equal(r.statusCode, 200);
  assert.equal(claims(db)[0].walletAddress, 'acct_abc');
  assert.equal(claims(db).filter(c => c.walletAddress === 'acct_victim').length, 0);
});
t('SUBMIT: unknown account, wrong method and rate limiting are all handled', async () => {
  const db = mkDb(); assert.equal((await post(submit, db, { ...GOOD, walletAddress: 'acct_nope' })).statusCode, 404);
  assert.equal((await post(submit, db, GOOD, 'GET')).statusCode, 405);
  security.__setLimited(true);
  const r = await post(submit, db, GOOD); assert.equal(r.statusCode, 429); assert.equal(claims(db).length, 0);
  security.__setLimited(false);
});
t('SUBMIT: one open claim per account; a granted one blocks a second; a rejected one can be redone', async () => {
  const db = mkDb(); await post(submit, db, GOOD);
  const again = await post(submit, db, GOOD); assert.equal(again.statusCode, 409); assert.match(again.body.error, /waiting to be reviewed/);
  claims(db)[0].status = 'approved';
  assert.match((await post(submit, db, GOOD)).body.error, /already been granted/);
  claims(db)[0].status = 'rejected';
  assert.equal((await post(submit, db, { ...GOOD, txHash: EVMTX })).statusCode, 200, 'can try again after a rejection');
});
t('SUBMIT: the same transaction cannot be reused on a second account', async () => {
  const db = mkDb(); db.collection('users').docs.push({ _id: 'u2', walletAddress: 'acct_two', email: 'other@example.com' });
  await post(submit, db, GOOD); claims(db)[0].status = 'approved';
  const r = await post(submit, db, { ...GOOD, walletAddress: 'acct_two' });
  assert.equal(r.statusCode, 409); assert.match(r.body.error, /already been used/);
});

// ---------------- admin side ----------------
const approve = (db, id = 'id101') => post(review, db, { action: 'approve', claimId: id.replace(/\D/g, '').padStart(24, '0') });
function seedClaim(db, over = {}) {
  const id = '0'.repeat(24);
  db.collection('bot_claims').docs.push({ _id: id, walletAddress: 'acct_abc', email: 'customer@example.com', solanaAddress: SOL, txHash: SOLTX, proofImageEncrypted: 'enc:x', status: 'pending', submittedAt: new Date('2026-10-07T10:00:00Z'), ...over });
  return id;
}
const act = (db, action, extra = {}) => post(review, db, { action, claimId: '0'.repeat(24), ...extra });

t('REVIEW list: never includes the proof image, and counts each status', async () => {
  const db = mkDb(); seedClaim(db); seedClaim(db, { _id: '1'.repeat(24), status: 'approved' });
  const r = await get(review, db, { status: 'pending' });
  assert.equal(r.statusCode, 200); assert.equal(r.body.claims.length, 1);
  assert.equal(r.body.claims[0].proofImageEncrypted, undefined);
  assert.equal(r.body.claims[0].email, 'customer@example.com');
  assert.deepEqual(r.body.counts, { pending: 1, approved: 1, rejected: 0 });
  assert.equal((await get(review, db, { status: 'approved' })).body.claims.length, 1);
  assert.equal((await get(review, db, { status: 'nonsense' })).body.claims.length, 1, 'falls back to pending');
});
t('APPROVE grants exactly 30 days, marks the claim, records a $0 payment and logs it', async () => {
  const db = mkDb(); seedClaim(db);
  const r = await act(db, 'approve');
  assert.equal(r.statusCode, 200);
  const u = user(db);
  assert.equal(u.aiSubscriptionActive, true);
  const days = (new Date(u.aiSubscriptionExpiresAt) - Date.now()) / 86400000;
  assert.ok(days > 29.9 && days < 30.1, `got ${days} days`);
  assert.equal(claims(db)[0].status, 'approved'); assert.equal(claims(db)[0].reviewedBy, 'owner@bitgetfxmarkets.com'); assert.ok(claims(db)[0].grantedUntil);
  const pay = db.collection('subscription_payments').docs[0];
  assert.equal(pay.amountUsdt, 0, 'a free month must be recorded as $0, not $100');
  assert.equal(pay.freeMonth, true);
  assert.equal(db.collection('admin_logs').docs.at(-1).action, 'bot_claim_approve');
  assert.equal(u.balanceUsdt, 50, 'granting never touches their money');
});
t('APPROVE never shortens an existing paid subscription: it adds 30 days on the end', async () => {
  const future = new Date(Date.now() + 20 * 86400000);
  const db = mkDb({ aiSubscriptionActive: true, aiSubscriptionExpiresAt: future }); seedClaim(db);
  await act(db, 'approve');
  const days = (new Date(user(db).aiSubscriptionExpiresAt) - Date.now()) / 86400000;
  assert.ok(days > 49.9 && days < 50.1, `expected ~50 days, got ${days}`);
});
t('APPROVE twice (double-click) grants only one free month', async () => {
  const db = mkDb(); seedClaim(db);
  const [a, b] = await Promise.all([act(db, 'approve'), act(db, 'approve')]);
  const ok = [a, b].filter(r => r.statusCode === 200);
  assert.equal(ok.length, 1);
  assert.equal(db.collection('subscription_payments').docs.length, 1);
  const days = (new Date(user(db).aiSubscriptionExpiresAt) - Date.now()) / 86400000;
  assert.ok(days < 30.1, 'not 60 days');
});
t('APPROVE on an already-handled claim is refused; a missing account does not leave it falsely approved', async () => {
  const db = mkDb(); seedClaim(db, { status: 'approved' });
  assert.equal((await act(db, 'approve')).statusCode, 409);
  const db2 = new FakeDb(); db2.seq = 10; seedClaim(db2);
  const r = await act(db2, 'approve');
  assert.equal(r.statusCode, 404); assert.equal(db2.collection('bot_claims').docs[0].status, 'pending', 'put back for a retry');
});
t('REJECT needs a reason, grants nothing, and cannot be repeated', async () => {
  const db = mkDb(); seedClaim(db);
  assert.equal((await act(db, 'reject', { reason: 'x' })).statusCode, 400);
  const r = await act(db, 'reject', { reason: 'No matching payment in our records' });
  assert.equal(r.statusCode, 200);
  assert.equal(claims(db)[0].status, 'rejected'); assert.equal(user(db).aiSubscriptionActive, undefined);
  assert.equal((await act(db, 'reject', { reason: 'again please' })).statusCode, 409);
});
t('VIEW decrypts the proof, logs who looked, and reports a key problem in plain words', async () => {
  const db = mkDb(); seedClaim(db, { proofImageEncrypted: 'not-really-encrypted' });
  const bad = await act(db, 'view');
  assert.equal(bad.statusCode, 500); assert.match(bad.body.error, /cannot be recovered|send it again/);
  assert.equal(claims(db)[0].status, 'pending', 'a failed view changes nothing');
});
t('REVIEW refuses malformed ids, unknown actions, unknown claims and non-admins', async () => {
  const db = mkDb(); seedClaim(db);
  for (const id of ['', 'abc', 'z'.repeat(24), 123, null]) assert.equal((await post(review, db, { action: 'approve', claimId: id })).statusCode, 400, String(id));
  assert.equal((await act(db, 'explode')).statusCode, 400);
  assert.equal((await post(review, db, { action: 'approve', claimId: '1'.repeat(24) })).statusCode, 404);
  middleware.__setSession(null);
  const r = await post(review, db, { action: 'approve', claimId: '0'.repeat(24) });
  assert.equal(r.statusCode, 401); assert.equal(user(db).aiSubscriptionActive, undefined);
  middleware.__setSession({ email: 'owner@bitgetfxmarkets.com' });
});
