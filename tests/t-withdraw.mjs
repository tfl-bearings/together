import assert from 'node:assert/strict';
import { FakeDb } from './fakedb.mjs';
import { loadRoute, mongo, security } from './loader.mjs';

const withdraw = await loadRoute('otc/pages/api/withdraw.js');

export const tests = [];
const t = (n, f) => tests.push([n, f]);

const W = 'acct_alice';
const ADDR = '0x' + '1'.repeat(40);
const res = () => ({ statusCode: 0, body: null, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } });
function mkDb(over = {}) {
  const d = new FakeDb();
  d.collection('users').docs.push({ _id: 'u1', walletAddress: W, email: 'alice@example.com', balanceUsdt: 100, kycStatus: 'approved', ...over });
  return d;
}
const call = async (db, body, { wallet = W } = {}) => {
  mongo.__setDb(db); const r = res();
  await withdraw({ method: 'POST', body, headers: {}, cookies: {}, sessionWallet: wallet }, r);
  return r;
};
const bal = db => db.collection('users').docs.find(u => u.walletAddress === W).balanceUsdt;
const wds = db => db.collection('withdrawals').docs;
const ok = (db, amount = 50, dest = ADDR) => call(db, { amount, destinationAddress: dest });

t('THE BUG: $0.02 balance cannot withdraw $150 — rejected, clear message, no request, balance untouched', async () => {
  const db = mkDb({ balanceUsdt: 0.02 });
  const r = await call(db, { amount: 150, destinationAddress: ADDR });
  assert.equal(r.statusCode, 400);
  assert.match(r.body.error, /Insufficient balance/);
  assert.match(r.body.error, /0\.02/);
  assert.equal(wds(db).length, 0, 'no pending withdrawal is created');
  assert.equal(bal(db), 0.02, 'balance is not touched');
});

t('A valid withdrawal within balance debits amount + fee once and records a pending request', async () => {
  const db = mkDb({ balanceUsdt: 100 });
  const r = await ok(db, 50);
  assert.equal(r.statusCode, 200, JSON.stringify(r.body));
  assert.equal(bal(db), 49, 'debited $50 + $1 fee exactly once');
  assert.equal(wds(db).length, 1);
  const w = wds(db)[0];
  assert.equal(w.status, 'pending'); assert.equal(w.amountUsdt, 50); assert.equal(w.feeUsdt, 1); assert.equal(w.totalDeducted, 51);
  assert.equal(w.walletAddress, W); assert.equal(w.destinationAddress, ADDR);
});

t('Amount below the $10 minimum is rejected with nothing created', async () => {
  const db = mkDb();
  const r = await call(db, { amount: 5, destinationAddress: ADDR });
  assert.equal(r.statusCode, 400); assert.match(r.body.error, /Minimum withdrawal/);
  assert.equal(wds(db).length, 0); assert.equal(bal(db), 100);
});

t('Negative, zero and NaN amounts are rejected (never credit the account)', async () => {
  for (const amount of [-150, 0, 'abc', undefined]) {
    const db = mkDb();
    const r = await call(db, { amount, destinationAddress: ADDR });
    assert.equal(r.statusCode, 400, `amount=${amount}`);
    assert.equal(wds(db).length, 0);
    assert.equal(bal(db), 100, 'balance never increases');
  }
});

t('Balance just short (fee pushes it over) is rejected; exactly enough is accepted', async () => {
  const short = mkDb({ balanceUsdt: 50.5 }); // needs 51
  assert.equal((await ok(short, 50)).statusCode, 400);
  assert.equal(wds(short).length, 0); assert.equal(bal(short), 50.5);
  const exact = mkDb({ balanceUsdt: 51 });
  assert.equal((await ok(exact, 50)).statusCode, 200);
  assert.equal(bal(exact), 0);
});

t('Two concurrent withdrawals cannot spend the same funds twice', async () => {
  const db = mkDb({ balanceUsdt: 60 }); // each request needs 51; only one can win
  const [a, b] = await Promise.all([ok(db, 50), ok(db, 50)]);
  assert.deepEqual([a.statusCode, b.statusCode].sort(), [200, 400]);
  assert.equal(wds(db).filter(w => w.status === 'pending').length, 1, 'only one request created');
  assert.equal(bal(db), 9, 'debited once; balance never negative');
});

t('No session cannot withdraw; the signed-in account is the one debited, not anything in the body', async () => {
  const db = mkDb();
  db.collection('users').docs.push({ _id: 'u2', walletAddress: 'acct_bob', balanceUsdt: 9999, kycStatus: 'approved' });
  const anon = await call(db, { amount: 50, destinationAddress: ADDR }, { wallet: null });
  assert.equal(anon.statusCode, 401); assert.equal(wds(db).length, 0);
  // Even if a walletAddress is smuggled in the body, the session account is used.
  const r = await call(db, { amount: 50, destinationAddress: ADDR, walletAddress: 'acct_bob' }, { wallet: W });
  assert.equal(r.statusCode, 200);
  assert.equal(wds(db)[0].walletAddress, W, 'debited the session account, not the body');
  assert.equal(db.collection('users').docs.find(u => u.walletAddress === 'acct_bob').balanceUsdt, 9999, "bob's funds untouched");
});

t('KYC, frozen, banned and withdrawalFrozen all block withdrawal with nothing created', async () => {
  for (const over of [{ kycStatus: 'none' }, { frozen: true }, { banned: true }, { withdrawalFrozen: true }]) {
    const db = mkDb(over);
    const r = await ok(db, 50);
    assert.equal(r.statusCode, 403, JSON.stringify(over));
    assert.equal(wds(db).length, 0); assert.equal(bal(db), 100);
  }
});

t('A bad destination address is rejected before any debit', async () => {
  const db = mkDb();
  for (const dest of ['', 'not-an-address', '0x123', ADDR + 'ff']) {
    const r = await call(db, { amount: 50, destinationAddress: dest });
    assert.equal(r.statusCode, 400);
  }
  assert.equal(wds(db).length, 0); assert.equal(bal(db), 100);
});

t('Withdrawal allow-list: an address not on the list is refused; one on it is allowed', async () => {
  const other = '0x' + '2'.repeat(40);
  const db = mkDb({ withdrawalAllowlist: [ADDR] });
  const blocked = await call(db, { amount: 50, destinationAddress: other });
  assert.equal(blocked.statusCode, 403); assert.match(blocked.body.error, /allow-list/);
  assert.equal(wds(db).length, 0);
  const allowed = await call(db, { amount: 50, destinationAddress: ADDR });
  assert.equal(allowed.statusCode, 200);
});

t('The fee comes from config; the total debited and the message reflect it', async () => {
  const db = mkDb({ balanceUsdt: 100 });
  db.collection('platform_config').docs.push({ key: 'withdrawal_fee_usdt', value: 2 });
  const r = await ok(db, 50);
  assert.equal(r.statusCode, 200);
  assert.equal(bal(db), 48, 'debited $50 + $2 fee');
  assert.equal(wds(db)[0].totalDeducted, 52);
});

t('Rate limiting blocks the request and creates nothing', async () => {
  const db = mkDb();
  security.__setLimited(true);
  const r = await ok(db, 50);
  security.__setLimited(false);
  assert.equal(r.statusCode, 429); assert.equal(wds(db).length, 0); assert.equal(bal(db), 100);
});
