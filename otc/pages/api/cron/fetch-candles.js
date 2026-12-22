import { connectToDatabase } from '../../../lib/mongodb';

// Mirrors REAL candle data from Binance's public API into our own database on
// a schedule, so the frontend chart reads from us (fast, no per-view API
// calls to Binance) instead of hitting Binance directly on every page view.
// The numbers themselves are always Binance's real numbers — this is a cache,
// not a generator. Nobody, including admins, edits these candles by hand.
//
// Schedule: "*/5 * * * *" (UTC). Run by an external scheduler, not vercel.json: Vercel
// Hobby only allows daily crons. See SCHEDULED-JOBS.md in the repo root.
// Note: sub-daily cron schedules need a Vercel Pro plan (Hobby is once/day).

const CRON_SECRET = process.env.CRON_SECRET || '';
const CRYPTO_SYMBOLS = ['BTC', 'ETH', 'SOL', 'BNB', 'XRP']; // matches ASSETS crypto category in lib/prices.js
const INTERVALS = ['1m', '5m', '15m', '30m', '1h', '4h', '1d']; // real Binance intervals — matches the timeframe selector on the chart
const LIMIT = 200;
// Binance's dedicated market-data-only host. api.binance.com blocks requests
// from US-region servers (which is where this runs) — this one is built
// specifically for public data and isn't subject to that restriction.
const BINANCE_DATA_HOST = 'https://data-api.binance.vision';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const authHeader = req.headers['authorization'];
  if (CRON_SECRET && authHeader !== `Bearer ${CRON_SECRET}`) return res.status(401).json({ error: 'Unauthorized' });

  const { db } = await connectToDatabase();
  const now = new Date();
  let updated = 0;
  let failed = 0;

  for (const symbol of CRYPTO_SYMBOLS) {
    for (const interval of INTERVALS) {
      try {
        const pair = `${symbol}USDT`;
        const url = `${BINANCE_DATA_HOST}/api/v3/klines?symbol=${pair}&interval=${interval}&limit=${LIMIT}`;
        const res2 = await fetch(url, { signal: AbortSignal.timeout(8000) });
        if (!res2.ok) throw new Error(`Binance returned ${res2.status}`);
        const raw = await res2.json();

        // Binance kline format: [openTime, open, high, low, close, volume, closeTime, ...]
        const candles = raw.map(k => ({
          time: Math.floor(k[0] / 1000), // seconds, what lightweight-charts expects
          open: parseFloat(k[1]),
          high: parseFloat(k[2]),
          low: parseFloat(k[3]),
          close: parseFloat(k[4]),
        }));

        await db.collection('price_candles').updateOne(
          { symbol, interval },
          { $set: { symbol, interval, candles, updatedAt: now } },
          { upsert: true }
        );
        updated++;
      } catch (e) {
        console.error(`[fetch-candles] ${symbol} ${interval}:`, e.message);
        failed++;
      }
    }
  }

  return res.status(200).json({ success: true, updated, failed });
}
