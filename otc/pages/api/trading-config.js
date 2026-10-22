import { connectToDatabase } from '../../lib/mongodb';
import { getConfig } from '../../lib/platformConfig';
import { MIN_WITHDRAWAL_USDT } from '../../lib/limits';

// Public trading conditions. The trade page, wallet and the public site pages
// (markets, FAQ, resources) all read the numbers they show from here, and every
// value is the one the matching API route enforces, so what visitors read is
// what they get charged.
const KEYS = [
  'binary_payout_percent', 'min_trade_usdt', 'max_trade_usdt', 'spread_percent', 'lot_spread_percent', 'gold_spread_usd',
  'lot_equity_ratio', 'stop_out_level_percent', 'overnight_fee_percent', 'withdrawal_fee_usdt',
  'max_trades_per_day', 'ai_subscription_price_usdt',
];

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { db } = await connectToDatabase();
    const c = await getConfig(db, KEYS);

    return res.status(200).json({
      binaryPayoutPercent: c.binary_payout_percent,
      minTradeUsdt: c.min_trade_usdt,
      maxTradeUsdt: c.max_trade_usdt,
      spreadPercent: c.spread_percent,
      lotSpreadPercent: c.lot_spread_percent,
      goldSpreadUsd: c.gold_spread_usd,
      lotEquityRatio: c.lot_equity_ratio,
      stopOutLevelPercent: c.stop_out_level_percent,
      overnightFeePercent: c.overnight_fee_percent,
      withdrawalFeeUsdt: c.withdrawal_fee_usdt,
      minWithdrawalUsdt: MIN_WITHDRAWAL_USDT,
      maxTradesPerDay: c.max_trades_per_day,
      algobotPriceUsdt: c.ai_subscription_price_usdt,
    });
  } catch (e) {
    console.error('[trading-config]', e);
    return res.status(500).json({ error: 'Trading settings are unavailable right now.' });
  }
}
