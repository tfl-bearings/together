// READ-ONLY balance reconciliation. Rebuilds what each account's balanceUsdt
// SHOULD be from the ledger collections and compares it with what is stored.
// It never writes to the database.
//
//   MONGODB_URI="mongodb+srv://..." node scripts/reconcile-balances.mjs
//   MONGODB_URI=... node scripts/reconcile-balances.mjs --email test@example.com   (one account + its timeline)
//   MONGODB_URI=... node scripts/reconcile-balances.mjs --wallet acct_...
//
// Expected available balance =
//     admin-created opening balance + approved deposits + referral earnings + admin adjustments
//   - withdrawals not rejected (amount + fee)  - paid subscriptions  - overnight fees charged
//   + for each CLOSED trade:  credit - margin,  where credit = max(0, margin + pnl)
//   - for each OPEN trade:    margin (debited at open, not yet returned)
//
// Known approximation: when an overnight fee was larger than the balance, the
// cron took only what was there, but the fee record shows the full fee. Those
// accounts can show a small positive difference; the timeline makes it visible.

import { MongoClient } from 'mongodb';

const uri = process.env.MONGODB_URI;
if (!uri) { console.error('MONGODB_URI env var is required.'); process.exit(1); }

const arg = (name) => { const i = process.argv.indexOf(name); return i > -1 ? process.argv[i + 1] : null; };
const onlyEmail = arg('--email');
const onlyWallet = arg('--wallet');
const TOLERANCE = 0.01;
const money = (n) => (n >= 0 ? ' ' : '-') + '$' + Math.abs(n).toFixed(2);

const dbName = process.env.DB_NAME || 'bitget_fx_markets';
const client = new MongoClient(uri);
await client.connect();
const db = client.db(dbName);

try {
  const userFilter = onlyWallet ? { walletAddress: onlyWallet } : onlyEmail ? { email: onlyEmail.toLowerCase() } : {};
  const users = await db.collection('users').find(userFilter).project({ walletAddress: 1, email: 1, balanceUsdt: 1 }).toArray();
  if (!users.length) { console.log('No matching accounts.'); process.exit(0); }

  const report = [];
  for (const u of users) {
    const w = u.walletAddress;
    const [deposits, withdrawals, subs, referrals, fees, trades, logs] = await Promise.all([
      db.collection('deposits').find({ walletAddress: w, status: 'approved' }).toArray(),
      db.collection('withdrawals').find({ walletAddress: w, status: { $ne: 'rejected' } }).toArray(),
      db.collection('subscription_payments').find({ walletAddress: w }).toArray(),
      db.collection('referral_earnings').find({ walletAddress: w }).toArray(),
      db.collection('overnight_fees').find({ walletAddress: w }).toArray(),
      db.collection('trades').find({ walletAddress: w }).toArray(),
      db.collection('admin_logs').find({ walletAddress: w, action: { $in: ['adjust_balance', 'create_user_with_balance'] } }).toArray(),
    ]);

    const events = [];
    const add = (at, kind, amount, detail = '') => events.push({ at: at ? new Date(at) : new Date(0), kind, amount, detail });
    for (const l of logs) add(l.timestamp, l.action === 'adjust_balance' ? 'admin adjustment' : 'opening balance', Number(l.amount) || 0, l.adminEmail || '');
    for (const d of deposits) add(d.approvedAt || d.createdAt, 'deposit', d.amountUsdt || 0, d.txHash || '');
    for (const x of withdrawals) add(x.createdAt, `withdrawal (${x.status})`, -(x.totalDeducted || 0));
    for (const s of subs) add(s.createdAt, s.freeMonth ? 'free month' : 'subscription', -(s.amountUsdt || 0));
    for (const r of referrals) add(r.creditedAt, 'referral earning', r.amountUsdt || 0);
    for (const f of fees) add(f.chargedAt, 'overnight fee', -(f.feeUsdt || 0), f.symbol || '');
    for (const t of trades) {
      const margin = t.amount || 0;
      const tag = `${t.symbol} ${t.direction} ${t.botManaged ? '[bot] ' : ''}`;
      add(t.openedAt, 'trade open (margin)', -margin, tag);
      if (t.status === 'closed') {
        const credit = Math.max(0, margin + (t.pnl || 0));
        add(t.closedAt, `trade close (${t.closeReason || '?'})`, credit, `${tag}pnl ${money(t.pnl || 0).trim()}`);
      }
    }
    events.sort((a, b) => a.at - b.at);

    const expected = events.reduce((s, e) => s + e.amount, 0);
    const actual = u.balanceUsdt || 0;
    const openMargin = trades.filter(t => t.status !== 'closed').reduce((s, t) => s + (t.amount || 0), 0);
    report.push({ wallet: w, email: u.email || '', actual, expected, diff: actual - expected, openMargin, events });
  }

  const flagged = report.filter(r => Math.abs(r.diff) > TOLERANCE).sort((a, b) => b.diff - a.diff);
  console.log(`Checked ${report.length} account(s). ${flagged.length} differ from the ledger by more than $${TOLERANCE}.\n`);
  for (const r of (onlyEmail || onlyWallet) ? report : flagged) {
    console.log(`${r.email || r.wallet}  stored ${money(r.actual)}  expected ${money(r.expected)}  diff ${money(r.diff)}  (margin in open trades ${money(r.openMargin)})`);
  }

  if (onlyEmail || onlyWallet) {
    for (const r of report) {
      console.log(`\nTimeline for ${r.email || r.wallet} (running = expected available balance):`);
      let running = 0;
      for (const e of r.events) {
        running += e.amount;
        console.log(`  ${e.at.toISOString().replace('T', ' ').slice(0, 19)}  ${e.kind.padEnd(34)} ${money(e.amount).padStart(12)}  running ${money(running).padStart(12)}  ${e.detail}`);
      }
    }
  }
} finally {
  await client.close();
}
