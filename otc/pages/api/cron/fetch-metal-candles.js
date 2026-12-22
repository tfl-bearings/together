import { connectToDatabase } from '../../../lib/mongodb';
import { collectMetalCandles } from '../../../lib/metalsSource';

// Mirrors REAL gold/silver candles from Binance USD-M futures (XAUUSDT /
// XAGUSDT) into our own price_candles collection — same shape and collection
// as the crypto candles (fetch-candles.js), so /api/candles and the chart need
// no special handling. This is a cache, not a generator: nothing is computed,
// estimated or filled in, and a failed fetch writes nothing.
//
// Schedule: "*/5 * * * *" (UTC). Run by an external scheduler, not vercel.json: Vercel
// Hobby only allows daily crons. See SCHEDULED-JOBS.md in the repo root.
//
// SELF-TEST: open this URL in a browser. {"success":true,...} = working.
// A 502 with a message mentioning HTTP 451 means Binance is blocking this
// server's region; check /api/metals-relay?health and the relay region in vercel.json.

const CRON_SECRET = process.env.CRON_SECRET || '';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const authHeader = req.headers['authorization'];
  if (CRON_SECRET && authHeader !== `Bearer ${CRON_SECRET}`) return res.status(401).json({ error: 'Unauthorized' });

  const { ok, errors } = await collectMetalCandles();

  if (ok.length === 0) {
    const firstError = errors[0]?.error || 'unknown error';
    console.error('[fetch-metal-candles] nothing fetched:', firstError);
    return res.status(502).json({ success: false, updated: 0, failed: errors.length, firstError });
  }

  try {
    const { db } = await connectToDatabase();
    const now = new Date();
    for (const r of ok) {
      await db.collection('price_candles').updateOne(
        { symbol: r.symbol, interval: r.interval },
        { $set: { symbol: r.symbol, interval: r.interval, candles: r.candles, updatedAt: now, source: 'binance-futures' } },
        { upsert: true }
      );
    }
    if (errors.length) console.error('[fetch-metal-candles] partial failure:', errors[0].error, `(${errors.length} failed)`);
    return res.status(200).json({ success: true, updated: ok.length, failed: errors.length, firstError: errors[0]?.error || null });
  } catch (e) {
    console.error('[fetch-metal-candles] db error:', e.message);
    return res.status(500).json({ success: false, error: 'Could not store candles.' });
  }
}
