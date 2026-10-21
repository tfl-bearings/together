// Mirror of the contract sizes in otc/lib/forexSpecs.js — the admin app is
// deployed separately and can't import it, so keep the two in sync. Lot-sized
// trades (forex, metals) settle by contract size, not by % of margin.
const LOT_SPECS = {
  EURUSD: { contractSize: 100000, usdQuote: true },
  GBPUSD: { contractSize: 100000, usdQuote: true },
  USDJPY: { contractSize: 100000, usdQuote: false },
  AUDUSD: { contractSize: 100000, usdQuote: true },
  USDCAD: { contractSize: 100000, usdQuote: false },
  USDCHF: { contractSize: 100000, usdQuote: false },
  GOLD:   { contractSize: 100, usdQuote: true },
  SILVER: { contractSize: 100, usdQuote: true },
};

export function isLotSymbol(symbol) {
  return Object.prototype.hasOwnProperty.call(LOT_SPECS, symbol);
}

export function tradePnl(trade, exitPrice) {
  const diff = trade.direction === 'buy' ? exitPrice - trade.entryPrice : trade.entryPrice - exitPrice;
  const spec = trade.lots && isLotSymbol(trade.symbol) ? LOT_SPECS[trade.symbol] : null;
  if (spec) {
    const pnl = trade.lots * spec.contractSize * diff;
    return spec.usdQuote ? pnl : pnl / exitPrice;
  }
  return (diff / trade.entryPrice) * trade.amount * (trade.leverage || 1);
}
