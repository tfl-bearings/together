import { connectToDatabase } from '../../../lib/mongodb';

// Mirrors REAL candle data from Binance's public API into our own database on
// a schedule, so the frontend chart reads from us (fast, no per-view API
// calls to Binance) instead of hitting Binance directly on every page view.
// The numbers themselves are always Binance's real numbers — this is a cache,
// not a generator. Nobody, including admins, edits these candles by hand.
//
// vercel.json: { "path": "/api/cron/fetch-candles", "schedule": "*/5 * * * *" }
// Note: sub-daily cron schedules need a Vercel Pro plan (Hobby is once/day).

const CRON_SECRET = process.env.CRON_SECRET || '';
const CRYPTO_SYMBOLS = ['BTC', 'ETH', 'SOL', 'BNB', 'XRP']; // matches ASSETS crypto category in lib/prices.js
const INTERVAL = '1h';
const LIMIT = 200; // ~8 days of hourly candles

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const authHeader = req.headers['authorization'];
  if (CRON_SECRET && authHeader !== `Bearer ${CRON_SECRET}`) return res.status(401).json({ error: 'Unauthorized' });

  const { db } = await connectToDatabase();
  const now = new Date();
  let updated = 0;
  let failed = 0;

  for (const symbol of CRYPTO_SYMBOLS) {
    try {
      const pair = `${symbol}USDT`;
      const url = `https://api.binance.com/api/v3/klines?symbol=${pair}&interval=${INTERVAL}&limit=${LIMIT}`;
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
        { symbol, interval: INTERVAL },
        { $set: { symbol, interval: INTERVAL, candles, updatedAt: now } },
        { upsert: true }
      );
      updated++;
    } catch (e) {
      console.error(`[fetch-candles] ${symbol}:`, e.message);
      failed++;
    }
  }

  return res.status(200).json({ success: true, updated, failed });
}
