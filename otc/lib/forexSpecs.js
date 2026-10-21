/**
 * Forex contract specifications for lot-based P&L calculation.
 *
 * Standard lot sizes:
 *   1 standard lot  = 100,000 units of base currency
 *   1 mini lot (0.1) = 10,000 units
 *   1 micro lot (0.01) = 1,000 units
 *
 * P&L formulas:
 *   USD-quote pairs (EUR/USD, GBP/USD, AUD/USD):
 *     P&L = lots * contractSize * (exitPrice - entryPrice)
 *
 *   USD-base pairs (USD/JPY, USD/CAD, USD/CHF):
 *     P&L = lots * contractSize * (exitPrice - entryPrice) / exitPrice
 */

export const FOREX_SPECS = {
  EURUSD: { contractSize: 100000, pipSize: 0.0001, pipValue: 10, minLot: 0.01, maxLot: 10, lotStep: 0.01, usdQuote: true },
  GBPUSD: { contractSize: 100000, pipSize: 0.0001, pipValue: 10, minLot: 0.01, maxLot: 10, lotStep: 0.01, usdQuote: true },
  USDJPY:  { contractSize: 100000, pipSize: 0.01,   pipValue: null, minLot: 0.01, maxLot: 10, lotStep: 0.01, usdQuote: false },
  AUDUSD: { contractSize: 100000, pipSize: 0.0001, pipValue: 10, minLot: 0.01, maxLot: 10, lotStep: 0.01, usdQuote: true },
  USDCAD: { contractSize: 100000, pipSize: 0.0001, pipValue: null, minLot: 0.01, maxLot: 10, lotStep: 0.01, usdQuote: false },
  USDCHF: { contractSize: 100000, pipSize: 0.0001, pipValue: null, minLot: 0.01, maxLot: 10, lotStep: 0.01, usdQuote: false },
  // Metals — lot-based sizing: 0.01 lot = $1 per $1 price move (contractSize=100)
  GOLD:   { contractSize: 100, pipSize: 0.01, pipValue: 1, minLot: 0.01, maxLot: 100, lotStep: 0.01, usdQuote: true },
  SILVER: { contractSize: 100, pipSize: 0.001, pipValue: 0.1, minLot: 0.01, maxLot: 100, lotStep: 0.01, usdQuote: true },
};

/**
 * Calculate forex P&L in USD.
 *
 * @param {string} symbol    - Pair symbol (e.g. "EURUSD")
 * @param {"buy"|"sell"} direction - Trade direction
 * @param {number} lots      - Lot size (e.g. 0.01 for 1 micro lot)
 * @param {number} entryPrice - Entry price
 * @param {number} exitPrice  - Exit price
 * @returns {number} P&L in USD
 */
export function calculateForexPnL(symbol, direction, lots, entryPrice, exitPrice) {
  const spec = FOREX_SPECS[symbol];
  if (!spec) throw new Error(`Unknown forex symbol: ${symbol}`);

  const priceDiff = direction === "buy"
    ? exitPrice - entryPrice
    : entryPrice - exitPrice;

  if (spec.usdQuote) {
    return lots * spec.contractSize * priceDiff;
  }

  // USD-base pairs: convert P&L back to USD using exit price
  return lots * spec.contractSize * priceDiff / exitPrice;
}

/**
 * Calculate the required margin in USD to open a position.
 *
 * @param {string} symbol    - Pair symbol (e.g. "EURUSD")
 * @param {number} lots      - Lot size
 * @param {number} price     - Current / entry price of the pair
 * @param {number} [leverage=1] - Account leverage (e.g. 100 for 100:1)
 * @returns {number} Required margin in USD
 */
export function lotSizeToMargin(symbol, lots, price, leverage = 1) {
  const spec = FOREX_SPECS[symbol];
  if (!spec) throw new Error(`Unknown forex symbol: ${symbol}`);

  if (spec.usdQuote) {
    // Base currency is foreign; notional in USD = lots * contractSize * price
    return lots * spec.contractSize * price / leverage;
  }

  // USD is the base currency; 1 lot = 100,000 USD
  return lots * spec.contractSize / leverage;
}

/**
 * Check whether a symbol is a supported forex pair.
 *
 * @param {string} symbol
 * @returns {boolean}
 */
export function isForex(symbol) {
  return symbol in FOREX_SPECS;
}

/** Common lot-size presets for the UI. */
export const LOT_PRESETS = [0.01, 0.02, 0.03, 0.05, 0.1, 0.5, 1.0];

// Margin put up per 0.01 lot. The trade page converts lots to USD with the same
// number, so the lot size a user enters is exactly the lot size opened.
export const MARGIN_PER_MICRO_LOT = 5;

/** Derive lot size from a dollar trade amount ($5 per 0.01 lot). */
export function amountToLots(amount) {
  return Math.floor(amount / MARGIN_PER_MICRO_LOT) / 100;
}

/** Margin in USD for a lot size; the inverse of amountToLots. */
export function lotsToAmount(lots) {
  return Math.round(lots * 100) * MARGIN_PER_MICRO_LOT;
}
