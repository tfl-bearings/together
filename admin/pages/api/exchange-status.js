import { connectToDatabase } from '../../lib/mongodb';
import { requireAdmin } from '../../lib/middleware';
import crypto from 'crypto';

// Inlined — same reasoning as every other admin/lib-avoidance file in this
// app: admin and otc are separate Vercel projects, so this can't be
// imported from otc/lib/exchangeRouter.js. Needs EXCHANGE_API_KEY and
// EXCHANGE_API_SECRET set on THIS project too, same values as otc's.
const API_KEY = process.env.EXCHANGE_API_KEY || '';
const API_SECRET = process.env.EXCHANGE_API_SECRET || '';
const BASE_URL = process.env.EXCHANGE_BASE_URL || 'https://api.binance.com';

export default async function handler(req, res) {
  const session = await requireAdmin(req, res);
  if (!session) return;
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const { db } = await connectToDatabase();

  // Total exposure the bot could need to cover, from real (not demo) open positions.
  const exposureAgg = await db.collection('trades')
    .aggregate([
      { $match: { status: 'open', viaAiSignal: true, botManaged: true } },
      { $group: { _id: null, total: { $sum: '$exposure' } } },
    ]).toArray();
  const totalExposure = exposureAgg[0]?.total || 0;

  if (!API_KEY || !API_SECRET) {
    return res.status(200).json({ configured: false, totalExposure });
  }

  try {
    const timestamp = Date.now();
    const params = new URLSearchParams({ timestamp: timestamp.toString() });
    const signature = crypto.createHmac('sha256', API_SECRET).update(params.toString()).digest('hex');
    params.append('signature', signature);

    const binRes = await fetch(`${BASE_URL}/api/v3/account?${params.toString()}`, { headers: { 'X-MBX-APIKEY': API_KEY } });
    const data = await binRes.json();
    if (!binRes.ok) throw new Error(data?.msg || `Binance returned ${binRes.status}`);

    const usdtBalance = data.balances?.find(b => b.asset === 'USDT');
    const realBalance = usdtBalance ? parseFloat(usdtBalance.free) + parseFloat(usdtBalance.locked) : 0;

    return res.status(200).json({
      configured: true,
      realBalance,
      totalExposure,
      sufficient: realBalance >= totalExposure,
      shortfall: Math.max(0, totalExposure - realBalance),
    });
  } catch (e) {
    console.error('[exchange-status]', e.message);
    return res.status(200).json({ configured: true, error: e.message, totalExposure });
  }
}
