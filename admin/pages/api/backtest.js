import { requireAdmin } from '../../lib/middleware';

// Real historical data only — no fabrication anywhere in this file. Pulls
// real daily candles from Binance's public market-data host and runs the
// EXACT signal logic AlgoBot uses for real trades (mirrored here, not
// imported, since admin and otc are separate deploys — see the other
// inlined-helper files in this app for why). No funds move; this is
// analysis only, admin-only, never reachable by users.

const BINANCE_DATA_HOST = 'https://data-api.binance.vision';
const MOMENTUM_THRESHOLD_PERCENT = 2; // must match otc/lib/aiSignals.js exactly

function generateSignal(changePercent) {
  if (changePercent >= MOMENTUM_THRESHOLD_PERCENT) {
    return { direction: 'buy', confidence: Math.min(0.5 + changePercent / 20, 0.9) };
  }
  if (changePercent <= -MOMENTUM_THRESHOLD_PERCENT) {
    return { direction: 'sell', confidence: Math.min(0.5 + Math.abs(changePercent) / 20, 0.9) };
  }
  return { direction: 'hold', confidence: 0.5 };
}

export default async function handler(req, res) {
  const session = await requireAdmin(req, res);
  if (!session) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const {
    symbol = 'BTC',
    lookbackDays = 200,
    startingBalance = 1000,
    positionSizePercent = 10,
    confidenceThreshold = 0.6,
  } = req.body;

  try {
    const pair = `${symbol}USDT`;
    const url = `${BINANCE_DATA_HOST}/api/v3/klines?symbol=${pair}&interval=1d&limit=${lookbackDays}`;
    const binRes = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!binRes.ok) throw new Error(`Binance returned ${binRes.status}`);
    const raw = await binRes.json();

    if (!Array.isArray(raw) || raw.length < 2) {
      return res.status(400).json({ error: 'Not enough historical data returned for this symbol.' });
    }

    // Binance kline: [openTime, open, high, low, close, ...]
    const days = raw.map(k => ({
      date: new Date(k[0]).toISOString().slice(0, 10),
      open: parseFloat(k[1]),
      close: parseFloat(k[4]),
    }));

    let balance = startingBalance;
    let position = null; // { direction, entryPrice, size }
    let peakBalance = startingBalance;
    let maxDrawdownPercent = 0;
    const trades = [];
    const wins = [];
    const losses = [];

    for (const day of days) {
      const changePercent = ((day.close - day.open) / day.open) * 100;
      const signal = generateSignal(changePercent);

      // Close on a direction flip — mirrors bot-trader.js's real close logic exactly.
      if (position && signal.direction !== 'hold' && signal.direction !== position.direction && signal.confidence >= confidenceThreshold) {
        const dirMult = position.direction === 'buy' ? 1 : -1;
        const pnl = (day.close - position.entryPrice) * dirMult * (position.size / position.entryPrice);
        balance += position.size + pnl;
        trades.push({ date: day.date, action: 'close', direction: position.direction, entryPrice: position.entryPrice, exitPrice: day.close, pnl: +pnl.toFixed(2) });
        (pnl >= 0 ? wins : losses).push(pnl);
        position = null;
      }

      // Open on a fresh directional signal — mirrors bot-trader.js's real open logic exactly.
      if (!position && signal.direction !== 'hold' && signal.confidence >= confidenceThreshold) {
        const size = Math.max(10, balance * (positionSizePercent / 100));
        if (size <= balance) {
          balance -= size;
          position = { direction: signal.direction, entryPrice: day.close, size };
          trades.push({ date: day.date, action: 'open', direction: signal.direction, entryPrice: day.close, size: +size.toFixed(2) });
        }
      }

      const markToMarket = position
        ? balance + position.size + (day.close - position.entryPrice) * (position.direction === 'buy' ? 1 : -1) * (position.size / position.entryPrice)
        : balance;
      peakBalance = Math.max(peakBalance, markToMarket);
      const drawdown = ((peakBalance - markToMarket) / peakBalance) * 100;
      maxDrawdownPercent = Math.max(maxDrawdownPercent, drawdown);
    }

    // Mark any still-open position to the last close, for reporting — doesn't affect the trade log above.
    let finalBalance = balance;
    if (position) {
      const lastClose = days[days.length - 1].close;
      const dirMult = position.direction === 'buy' ? 1 : -1;
      finalBalance += position.size + (lastClose - position.entryPrice) * dirMult * (position.size / position.entryPrice);
    }

    const totalTrades = wins.length + losses.length;
    const winRate = totalTrades > 0 ? (wins.length / totalTrades) * 100 : 0;
    const avgWin = wins.length ? wins.reduce((a, b) => a + b, 0) / wins.length : 0;
    const avgLoss = losses.length ? losses.reduce((a, b) => a + b, 0) / losses.length : 0;
    const totalReturnPercent = ((finalBalance - startingBalance) / startingBalance) * 100;

    return res.status(200).json({
      symbol, lookbackDays: days.length, startingBalance,
      finalBalance: +finalBalance.toFixed(2),
      totalReturnPercent: +totalReturnPercent.toFixed(2),
      totalTrades, winRate: +winRate.toFixed(1),
      avgWin: +avgWin.toFixed(2), avgLoss: +avgLoss.toFixed(2),
      maxDrawdownPercent: +maxDrawdownPercent.toFixed(2),
      stillOpenAtEnd: !!position,
      trades,
    });

  } catch (e) {
    console.error('[backtest]', e.message);
    return res.status(500).json({ error: e.message });
  }
}
