// Which assets have a chart, and which live stream feeds each one.
// Crypto: Binance spot, via the public market-data host (works from anywhere).
// Metals: Binance USD-M futures (XAUUSDT / XAGUSDT). The browser connects
// directly, so this works for any visitor whose own region Binance allows.
import { METAL_FUTURES } from './metalsSource';

export function isChartable(category) {
  return category === 'crypto' || category === 'metals';
}

export function chartStreamUrl(symbol, category, interval) {
  if (category === 'crypto') {
    return `wss://data-stream.binance.vision:443/ws/${symbol.toLowerCase()}usdt@kline_${interval}`;
  }
  if (category === 'metals' && METAL_FUTURES[symbol]) {
    return `wss://fstream.binance.com/ws/${METAL_FUTURES[symbol].toLowerCase()}@kline_${interval}`;
  }
  return null;
}
