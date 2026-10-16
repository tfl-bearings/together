import assert from 'node:assert/strict';
import { FakeDb } from './fakedb.mjs';
import { loadRoute, mongo, security, middleware } from './loader.mjs';

const cust = await loadRoute('otc/pages/api/support.js');
const admin = await loadRoute('admin/pages/api/support.js');
export const tests = [];
const t = (n, f) => tests.push([n, f]);

const res = () => ({ statusCode: 0, body: null, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } });
const call = async (h, db, { method = 'POST', body, query = {} } = {}) => { mongo.__setDb(db); const r = res(); await h({ method, body, query, headers: {} }, r); return r; };
const mkDb = () => { const d = new FakeDb(); d.seq = 1000; return d; };
const NEW = { action: 'create', name: 'Alice', email: 'alice@example.com', subject: 'Deposit missing', message: 'My deposit has not arrived', walletAddress: 'acct_alice' };
const tickets = db => db.collection('support_tickets').docs;
const idOf = db => String(tickets(db)[0]._id);

t('CREATE: makes a ticket with a reference, a thread, and a clear "within 24 hours" message', async () => {
  const db = mkDb();
  const r = await call(cust, db, { body: NEW });
  assert.equal(r.statusCode, 200);
  assert.match(r.body.ref, /^#[0-9A-F]{4}$/);
  assert.match(r.body.message, /24 hours/);
  assert.match(r.body.message, /appear here in Support/);
  const tk = tickets(db)[0];
  assert.equal(tk.status, 'open'); assert.equal(tk.unreadForAdmin, true);
  assert.deepEqual(tk.messages.map(m => [m.from, m.body]), [['customer', 'My deposit has not arrived']]);
  assert.equal(tk.message, 'My deposit has not arrived', 'the old single-message field is kept too');
});
t('CREATE: refuses missing fields, bad emails and empty messages; trims and caps long input', async () => {
  const db = mkDb();
  for (const over of [{ name: '' }, { email: '' }, { message: '' }, { message: ' ' }, { message: 'x' }, { email: 'not-an-email' }, { email: 'a@b' }])
    assert.equal((await call(cust, db, { body: { ...NEW, ...over } })).statusCode, 400, JSON.stringify(over));
  assert.equal(tickets(db).length, 0);
  await call(cust, db, { body: { ...NEW, subject: 'x'.repeat(500), message: 'y'.repeat(9000) } });
  assert.equal(tickets(db)[0].subject.length, 120);
  assert.equal(tickets(db)[0].messages[0].body.length, 4000);
});
t('CREATE: an unsigned-in visitor can still write in, and is not promised an in-app reply', async () => {
  const db = mkDb();
  const r = await call(cust, db, { body: { ...NEW, walletAddress: undefined } });
  assert.equal(r.statusCode, 200);
  assert.ok(!/appear here in Support/.test(r.body.message), 'no in-app reply promised without an account');
  assert.equal(tickets(db)[0].walletAddress, null);
});
t('CREATE: one account cannot flood the queue (10 open tickets max)', async () => {
  const db = mkDb();
  for (let i = 0; i < 10; i++) assert.equal((await call(cust, db, { body: NEW })).statusCode, 200);
  assert.equal((await call(cust, db, { body: NEW })).statusCode, 429);
  tickets(db)[0].status = 'closed';
  assert.equal((await call(cust, db, { body: NEW })).statusCode, 200, 'a closed ticket frees a slot');
});
t('CREATE: rate limiting is respected', async () => {
  const db = mkDb(); security.__setLimited(true);
  assert.equal((await call(cust, db, { body: NEW })).statusCode, 429);
  assert.equal(tickets(db).length, 0);
  security.__setLimited(false);
});

t('LIST: a customer sees only their OWN tickets, with the full thread', async () => {
  const db = mkDb();
  await call(cust, db, { body: NEW });
  await call(cust, db, { body: { ...NEW, name: 'Bob', email: 'bob@example.com', walletAddress: 'acct_bob', message: 'Bob needs help' } });
  const r = await call(cust, db, { method: 'GET', query: { walletAddress: 'acct_alice' } });
  assert.equal(r.statusCode, 200); assert.equal(r.body.tickets.length, 1);
  assert.equal(r.body.tickets[0].messages[0].body, 'My deposit has not arrived');
  assert.equal((await call(cust, db, { method: 'GET', query: { walletAddress: 'acct_bob' } })).body.tickets.length, 1);
  assert.equal((await call(cust, db, { method: 'GET', query: {} })).statusCode, 400);
});
t('LIST: the admin PRIVATE NOTE is never sent to the customer', async () => {
  const db = mkDb();
  await call(cust, db, { body: NEW });
  await call(admin, db, { body: { action: 'note', ticketId: idOf(db), adminNote: 'SUSPECTED CHARGEBACK ABUSER' } });
  const r = await call(cust, db, { method: 'GET', query: { walletAddress: 'acct_alice' } });
  assert.ok(!JSON.stringify(r.body).includes('SUSPECTED'), 'private note leaked to the customer');
  assert.deepEqual(Object.keys(r.body.tickets[0]).sort(), ['createdAt', 'id', 'lastMessageAt', 'messages', 'ref', 'status', 'subject'].sort());
});

t('ADMIN REPLY appears in the customer thread, and the customer can answer back', async () => {
  const db = mkDb();
  await call(cust, db, { body: NEW });
  const id = idOf(db);
  const r = await call(admin, db, { body: { action: 'reply', ticketId: id, message: 'We found it — crediting now.' } });
  assert.equal(r.statusCode, 200); assert.match(r.body.message, /Support page/);
  const seen = await call(cust, db, { method: 'GET', query: { walletAddress: 'acct_alice' } });
  assert.deepEqual(seen.body.tickets[0].messages.map(m => m.from), ['customer', 'support']);
  assert.equal(seen.body.tickets[0].messages[1].body, 'We found it — crediting now.');
  assert.equal(seen.body.tickets[0].status, 'in_progress');
  const back = await call(cust, db, { body: { action: 'reply', walletAddress: 'acct_alice', ticketId: id, message: 'Thank you!' } });
  assert.equal(back.statusCode, 200);
  assert.equal(tickets(db)[0].messages.length, 3);
  assert.equal(tickets(db)[0].unreadForAdmin, true, 'the customer reply flags it as unread for the admin');
  assert.equal(tickets(db)[0].status, 'open');
});
t('SECURITY: a customer cannot post into someone ELSE\'s conversation', async () => {
  const db = mkDb();
  await call(cust, db, { body: NEW });
  const id = idOf(db);
  const r = await call(cust, db, { body: { action: 'reply', walletAddress: 'acct_mallory', ticketId: id, message: 'give me her refund' } });
  assert.equal(r.statusCode, 404);
  assert.equal(tickets(db)[0].messages.length, 1, 'nothing was added');
});
t('REPLY: bad ids, empty messages and unknown tickets are refused', async () => {
  const db = mkDb(); await call(cust, db, { body: NEW });
  for (const over of [{ ticketId: 'nope' }, { ticketId: '' }, { message: '' }, { message: ' ' }, { walletAddress: '' }])
    assert.equal((await call(cust, db, { body: { action: 'reply', walletAddress: 'acct_alice', ticketId: idOf(db), message: 'hi', ...over } })).statusCode >= 400, true, JSON.stringify(over));
  assert.equal((await call(cust, db, { body: { action: 'reply', walletAddress: 'acct_alice', ticketId: 'a'.repeat(24), message: 'hi' } })).statusCode, 404);
  assert.equal((await call(cust, db, { body: { action: 'reply', walletAddress: 'acct_alice', ticketId: idOf(db), message: 'x' } })).statusCode, 400, 'a one-character reply is not a message');
});
t('THREAD LENGTH is capped on both sides, so one ticket cannot grow forever', async () => {
  const db = mkDb(); await call(cust, db, { body: NEW });
  const id = idOf(db);
  tickets(db)[0].messages = Array.from({ length: 100 }, (_, i) => ({ from: 'customer', body: `m${i}`, at: new Date() }));
  assert.equal((await call(cust, db, { body: { action: 'reply', walletAddress: 'acct_alice', ticketId: id, message: 'one more' } })).statusCode, 404);
  assert.equal((await call(admin, db, { body: { action: 'reply', ticketId: id, message: 'one more' } })).statusCode, 404);
});
t('ADMIN: list is filtered by status and reports counts including unread', async () => {
  const db = mkDb();
  await call(cust, db, { body: NEW });
  await call(cust, db, { body: { ...NEW, walletAddress: 'acct_bob', email: 'bob@example.com' } });
  await call(admin, db, { body: { action: 'status', ticketId: idOf(db), status: 'resolved' } });
  const open = await call(admin, db, { method: 'GET', query: { status: 'open' } });
  assert.equal(open.body.tickets.length, 1);
  assert.equal(open.body.counts.open, 1); assert.equal(open.body.counts.resolved, 1);
  assert.equal(open.body.counts.unread, 1, 'the resolved one was marked read');
  assert.equal((await call(admin, db, { method: 'GET', query: { status: 'bogus' } })).body.tickets.length, 2, 'unknown status shows all');
});
t('ADMIN: unknown status values and empty replies are refused; a reply needs a valid ticket', async () => {
  const db = mkDb(); await call(cust, db, { body: NEW });
  assert.equal((await call(admin, db, { body: { action: 'status', ticketId: idOf(db), status: 'deleted' } })).statusCode, 400);
  assert.equal((await call(admin, db, { body: { action: 'reply', ticketId: idOf(db), message: '   ' } })).statusCode, 400);
  assert.equal((await call(admin, db, { body: { action: 'reply', ticketId: 'bad', message: 'hi' } })).statusCode, 400);
  assert.equal((await call(admin, db, { body: { action: 'explode', ticketId: idOf(db) } })).statusCode, 400);
});
t('ADMIN endpoints require a signed-in admin', async () => {
  const db = mkDb(); await call(cust, db, { body: NEW });
  middleware.__setSession(null);
  assert.equal((await call(admin, db, { method: 'GET', query: {} })).statusCode, 401);
  const r = await call(admin, db, { body: { action: 'reply', ticketId: idOf(db), message: 'sneaky' } });
  assert.equal(r.statusCode, 401);
  assert.equal(tickets(db)[0].messages.length, 1);
  middleware.__setSession({ email: 'owner@bitgetfxmarkets.com' });
});
t('OLD tickets (created before threads) still show their message on both sides', async () => {
  const db = mkDb();
  db.collection('support_tickets').docs.push({ _id: 'b'.repeat(24), name: 'Old', email: 'old@example.com', subject: 'Legacy', message: 'written before the update', walletAddress: 'acct_alice', status: 'open', createdAt: new Date('2026-09-01') });
  const c = await call(cust, db, { method: 'GET', query: { walletAddress: 'acct_alice' } });
  assert.equal(c.body.tickets[0].messages[0].body, 'written before the update');
  const a = await call(admin, db, { method: 'GET', query: { status: 'open' } });
  assert.equal(a.body.tickets[0].messages[0].body, 'written before the update');
  const r = await call(admin, db, { body: { action: 'reply', ticketId: 'b'.repeat(24), message: 'Sorry for the delay' } });
  assert.equal(r.statusCode, 200);
  assert.equal(db.collection('support_tickets').docs[0].messages.length, 1, 'the reply starts the thread');
});
