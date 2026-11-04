// One-off (idempotent) index setup for the Bitway FX Markets database.
//
// Run once, and again whenever you add collections:
//   MONGODB_URI="mongodb+srv://..." node scripts/ensure-indexes.mjs
//   MONGODB_URI="..." DB_NAME=bitget_fx_markets node scripts/ensure-indexes.mjs
//
// Safe to re-run — createIndex is idempotent. Each index is attempted on its
// own; a UNIQUE index that can't be built because duplicates already exist is
// reported (not fatal) so you can dedupe those documents and re-run. Creating
// indexes does not modify document data.
//
// The unique indexes on deposits.txHash / algobot_deposits.txHash also close
// the last gap in deposit de-duplication: the app checks for an existing txHash
// before crediting, but that check-then-insert isn't atomic under concurrency —
// a unique index makes a duplicate submission fail at the database level.

import { MongoClient } from 'mongodb';

const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error('MONGODB_URI env var is required. Aborting.');
  process.exit(1);
}

// [collection, indexSpec, options]
const INDEXES = [
  // Users — the identity keys the app looks trades/sessions up by.
  ['users', { walletAddress: 1 }, { unique: true }],
  ['users', { email: 1 }, { unique: true, sparse: true }],
  ['users', { evmAddress: 1 }, { sparse: true }],
  ['users', { referralCode: 1 }, { sparse: true }],
  ['users', { referredBy: 1 }, {}],
  ['users', { algoBotDepositAddress: 1 }, { sparse: true }],

  // Trades — every hot query filters by these.
  ['trades', { walletAddress: 1, status: 1 }, {}],
  ['trades', { status: 1, symbol: 1 }, {}],
  ['trades', { status: 1 }, {}],
  ['trades', { closedAt: -1 }, {}],
  ['demo_trades', { walletAddress: 1, status: 1 }, {}],
  ['demo_trades', { status: 1 }, {}],

  // Deposits / withdrawals — unique txHash prevents a duplicate credit at the DB level.
  ['deposits', { txHash: 1 }, { unique: true }],
  ['deposits', { walletAddress: 1 }, {}],
  ['deposits', { status: 1 }, {}],
  ['algobot_deposits', { txHash: 1 }, { unique: true }],
  ['algobot_deposits', { walletAddress: 1 }, {}],
  ['withdrawals', { status: 1 }, {}],
  ['withdrawals', { walletAddress: 1 }, {}],

  // Sessions / nonces — unique tokens, and TTL cleanup of expired rows.
  ['user_sessions', { token: 1 }, { unique: true }],
  ['user_sessions', { expiresAt: 1 }, { expireAfterSeconds: 0 }],
  ['admin_sessions', { token: 1 }, { unique: true }],
  ['admin_sessions', { expiresAt: 1 }, { expireAfterSeconds: 0 }],
  ['wallet_nonces', { address: 1 }, { unique: true }],
  ['wallet_nonces', { expiresAt: 1 }, { expireAfterSeconds: 0 }],

  // Config / cache / audit.
  ['platform_config', { key: 1 }, { unique: true }],
  ['price_cache', { key: 1 }, { unique: true }],
  ['admin_logs', { timestamp: -1 }, {}],
  ['overnight_fees', { walletAddress: 1, chargedAt: -1 }, {}],
  ['referral_earnings', { walletAddress: 1, creditedAt: -1 }, {}],
  ['subscription_payments', { walletAddress: 1, createdAt: -1 }, {}],
];

const dbName = process.env.DB_NAME || 'bitget_fx_markets';
const client = new MongoClient(uri);

try {
  await client.connect();
  const db = client.db(dbName);
  console.log(`Ensuring indexes on database: ${dbName}\n`);
  let ok = 0, failed = 0;

  for (const [coll, spec, opts] of INDEXES) {
    const label = `${coll} ${JSON.stringify(spec)}${opts.unique ? ' (unique)' : ''}${opts.expireAfterSeconds !== undefined ? ' (TTL)' : ''}`;
    try {
      await db.collection(coll).createIndex(spec, opts);
      console.log(`  ok   ${label}`);
      ok++;
    } catch (e) {
      console.error(`  FAIL ${label} -> ${e.message}`);
      failed++;
    }
  }

  console.log(`\nDone. ${ok} index(es) ensured, ${failed} failed.`);
  if (failed > 0) {
    console.log('A failed UNIQUE index usually means duplicate documents already exist for that key.');
    console.log('Find and remove the duplicates, then re-run this script.');
  }
  process.exit(failed > 0 ? 1 : 0);
} catch (e) {
  console.error('Index setup failed to connect:', e.message);
  process.exit(1);
} finally {
  await client.close().catch(() => {});
}
