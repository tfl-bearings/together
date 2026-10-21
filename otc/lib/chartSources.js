// Which assets have a chart, and which live stream feeds each one.
// Crypto: Binance spot, via the public market-data host (works from anywhere).
// Metals: Binance USD-M futures (XAUUSDT / XAGUSDT). The browser connects
// directly, so this works for any visitor whose own region Binance allows.
import { METAL_FUTURES } from './metalsSource';

export function isChartable(category) {
  return category === 'crypto' || category === 'metals';
}

// Metals: the TradingView listing of the same Binance perpetuals the price
// engine reads first ("BINANCE:XAUUSDT" without .P does not exist on TradingView).
export const TRADINGVIEW_SYMBOLS = {
  GOLD: 'BINANCE:XAUUSDT.P',
  SILVER: 'BINANCE:XAGUSDT.P',
  AAPL: 'NASDAQ:AAPL',
  TSLA: 'NASDAQ:TSLA',
  AMZN: 'NASDAQ:AMZN',
  NVDA: 'NASDAQ:NVDA',
  EURUSD: 'FX:EURUSD',
  GBPUSD: 'FX:GBPUSD',
  USDJPY: 'FX:USDJPY',
  AUDUSD: 'FX:AUDUSD',
  USDCAD: 'FX:USDCAD',
  USDCHF: 'FX:USDCHF',
};

export function chartStreamUrl(symbol, category, interval) {
  if (category === 'crypto') {
    return `wss://data-stream.binance.vision:443/ws/${symbol.toLowerCase()}usdt@kline_${interval}`;
  }
  if (category === 'metals' && METAL_FUTURES[symbol]) {
    return `wss://fstream.binance.com/market/ws/${METAL_FUTURES[symbol].toLowerCase()}@kline_${interval}`;
  }
  return null;
}
