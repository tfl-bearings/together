// Initialise the Bitget FX Markets database from scratch.
//
// Creates all collections, builds indexes, and inserts default platform config.
// Safe to re-run: indexes are idempotent and config inserts use upsert.
//
//   MONGODB_URI="mongodb+srv://..." node scripts/init-database.mjs
//   MONGODB_URI="..." DB_NAME=bitget_fx_markets node scripts/init-database.mjs
//
// For a dev environment, pass --seed to insert a test admin and deposit address:
//   MONGODB_URI="..." node scripts/init-database.mjs --seed

import { MongoClient } from 'mongodb';

const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error('MONGODB_URI env var is required. Aborting.');
  process.exit(1);
}

const dbName = process.env.DB_NAME || 'bitget_fx_markets';
const seed = process.argv.includes('--seed');

// ── Indexes (same as ensure-indexes.mjs) ─────────────────────────────────────
const INDEXES = [
  ['users', { walletAddress: 1 }, { unique: true }],
  ['users', { email: 1 }, { unique: true, sparse: true }],
  ['users', { evmAddress: 1 }, { sparse: true }],
  ['users', { referralCode: 1 }, { sparse: true }],
  ['users', { referredBy: 1 }, {}],
  ['users', { algoBotDepositAddress: 1 }, { sparse: true }],

  ['trades', { walletAddress: 1, status: 1 }, {}],
  ['trades', { status: 1, symbol: 1 }, {}],
  ['trades', { status: 1 }, {}],
  ['trades', { closedAt: -1 }, {}],
  ['demo_trades', { walletAddress: 1, status: 1 }, {}],
  ['demo_trades', { status: 1 }, {}],

  ['pending_orders', { status: 1 }, {}],
  ['pending_orders', { walletAddress: 1, status: 1 }, {}],
  ['pending_orders', { walletAddress: 1, createdAt: -1 }, {}],

  ['deposits', { txHash: 1 }, { unique: true }],
  ['deposits', { walletAddress: 1 }, {}],
  ['deposits', { status: 1 }, {}],
  ['algobot_deposits', { txHash: 1 }, { unique: true }],
  ['algobot_deposits', { walletAddress: 1 }, {}],
  ['withdrawals', { status: 1 }, {}],
  ['withdrawals', { walletAddress: 1 }, {}],

  ['user_sessions', { token: 1 }, { unique: true }],
  ['user_sessions', { expiresAt: 1 }, { expireAfterSeconds: 0 }],
  ['admin_sessions', { token: 1 }, { unique: true }],
  ['admin_sessions', { expiresAt: 1 }, { expireAfterSeconds: 0 }],
  ['wallet_nonces', { address: 1 }, { unique: true }],
  ['wallet_nonces', { expiresAt: 1 }, { expireAfterSeconds: 0 }],

  ['platform_config', { key: 1 }, { unique: true }],
  ['price_cache', { key: 1 }, { unique: true }],
  ['admin_logs', { timestamp: -1 }, {}],
  ['overnight_fees', { walletAddress: 1, chargedAt: -1 }, {}],
  ['referral_earnings', { walletAddress: 1, creditedAt: -1 }, {}],
  ['subscription_payments', { walletAddress: 1, createdAt: -1 }, {}],

  ['kyc_submissions', { walletAddress: 1 }, {}],
  ['kyc_submissions', { status: 1 }, {}],
  ['support_tickets', { walletAddress: 1 }, {}],
  ['support_tickets', { status: 1 }, {}],
  ['bot_claims', { walletAddress: 1 }, {}],
  ['bot_claims', { status: 1 }, {}],
  ['notifications', { walletAddress: 1 }, {}],
  ['signal_views', { walletAddress: 1 }, {}],
  ['admin_2fa', { email: 1 }, { unique: true }],
  ['admin_login_attempts', { identifier: 1 }, {}],
];

// ── Default platform config ──────────────────────────────────────────────────
const CONFIG_DEFAULTS = [
  { key: 'spread_percent', value: 0.3 },
  { key: 'max_leverage', value: 1 },
  { key: 'min_trade_usdt', value: 10 },
  { key: 'max_trade_usdt', value: 50000 },
  { key: 'max_trades_per_day', value: 10 },
  { key: 'overnight_fee_percent', value: 0.05 },
  { key: 'withdrawal_fee_usdt', value: 1 },
  { key: 'ai_subscription_price_usdt', value: 100 },
  { key: 'referral_commission_percent', value: 40 },
  { key: 'bot_position_size_percent', value: 10 },
  { key: 'bot_confidence_threshold', value: 0.6 },
  { key: 'liquidation_threshold_percent', value: 100 },
  { key: 'max_symbol_exposure_usdt', value: 0 },
  { key: 'max_user_exposure_usdt', value: 0 },
];

const client = new MongoClient(uri);

try {
  await client.connect();
  const db = client.db(dbName);
  console.log(`Initialising database: ${dbName}\n`);

  // ── 1. Create collections (explicit creation so they show up in Atlas) ─────
  const existing = (await db.listCollections().toArray()).map(c => c.name);
  const collections = [...new Set(INDEXES.map(([c]) => c))];
  for (const name of collections) {
    if (!existing.includes(name)) {
      await db.createCollection(name);
      console.log(`  created  ${name}`);
    } else {
      console.log(`  exists   ${name}`);
    }
  }

  // ── 2. Build indexes ───────────────────────────────────────────────────────
  console.log('');
  let idxOk = 0, idxFail = 0;
  for (const [coll, spec, opts] of INDEXES) {
    const label = `${coll} ${JSON.stringify(spec)}${opts.unique ? ' (unique)' : ''}${opts.expireAfterSeconds !== undefined ? ' (TTL)' : ''}`;
    try {
      await db.collection(coll).createIndex(spec, opts);
      console.log(`  index ok   ${label}`);
      idxOk++;
    } catch (e) {
      console.error(`  index FAIL ${label} -> ${e.message}`);
      idxFail++;
    }
  }
  console.log(`\n${idxOk} index(es) ensured, ${idxFail} failed.\n`);

  // ── 3. Insert default platform config (upsert — won't overwrite tuned values) ─
  for (const { key, value } of CONFIG_DEFAULTS) {
    await db.collection('platform_config').updateOne(
      { key },
      { $setOnInsert: { key, value } },
      { upsert: true },
    );
  }
  console.log(`Platform config: ${CONFIG_DEFAULTS.length} defaults ensured (existing values preserved).\n`);

  // ── 4. Dev seed data (optional) ────────────────────────────────────────────
  if (seed) {
    console.log('Inserting development seed data...');

    await db.collection('platform_config').updateOne(
      { key: 'deposit_addresses' },
      {
        $setOnInsert: {
          key: 'deposit_addresses',
          value: {
            BSC: '0x58333fc3cf69aca50b5911bb4b6a4593fc7c5971',
            TRON: 'TVAoqNSwPNXqqp6GXXyWWx2PZuMFcPKPnX',
          },
        },
      },
      { upsert: true },
    );
    console.log('  Seed deposit addresses inserted (placeholder — replace before production).');
    console.log('');
  }

  // ── Summary ────────────────────────────────────────────────────────────────
  console.log('Database initialisation complete.');
  console.log(`  Database:    ${dbName}`);
  console.log(`  Collections: ${collections.length}`);
  console.log(`  Indexes:     ${idxOk} ok, ${idxFail} failed`);
  if (idxFail > 0) {
    console.log('\nA failed UNIQUE index usually means duplicate documents exist for that key.');
    console.log('Dedupe those documents and re-run.');
  }
  console.log('\nNext steps:');
  console.log('  1. Set MONGODB_URI and DB_NAME in your .env.local / Vercel project settings');
  console.log('  2. Set ADMIN_PASSWORD, SESSION_SECRET, ENCRYPTION_KEY in the admin app');
  console.log('  3. Create the first admin user through the admin login page');

  process.exit(idxFail > 0 ? 1 : 0);
} catch (e) {
  console.error('Database initialisation failed:', e.message);
  process.exit(1);
} finally {
  await client.close().catch(() => {});
}
