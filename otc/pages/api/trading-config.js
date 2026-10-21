import { connectToDatabase } from '../../lib/mongodb';
import { getConfig } from '../../lib/platformConfig';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { db } = await connectToDatabase();
    const { binary_payout_percent, min_trade_usdt, spread_percent, lot_spread_percent, lot_equity_ratio, stop_out_level_percent } =
      await getConfig(db, ['binary_payout_percent', 'min_trade_usdt', 'spread_percent', 'lot_spread_percent', 'lot_equity_ratio', 'stop_out_level_percent']);

    return res.status(200).json({
      binaryPayoutPercent: binary_payout_percent,
      minTradeUsdt: min_trade_usdt,
      spreadPercent: spread_percent,
      lotSpreadPercent: lot_spread_percent,
      lotEquityRatio: lot_equity_ratio,
      stopOutLevelPercent: stop_out_level_percent,
    });
  } catch (e) {
    console.error('[trading-config]', e);
    return res.status(500).json({ error: e.message });
  }
}
