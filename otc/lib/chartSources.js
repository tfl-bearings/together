// Which assets have a chart, and which live stream feeds each one.
// Crypto: Binance spot, via the public market-data host (works from anywhere).
// Gold/silver show TradingView's spot XAU/USD / XAG/USD charts (below); the
// Binance futures candle stream further down is only used if a metal ever
// loses its TradingView symbol.
import { METAL_FUTURES } from './metalsSource';

export function isChartable(category) {
  return category === 'crypto' || category === 'metals';
}

// Metals: spot XAU/USD and XAG/USD, the market the price engine quotes
// (lib/spotMetals). OANDA's spot chart and the Swissquote spot quote agree to
// within cents; the Binance perpetual sat about $7 above spot.
export const TRADINGVIEW_SYMBOLS = {
  GOLD: 'OANDA:XAUUSD',
  SILVER: 'OANDA:XAGUSD',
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
