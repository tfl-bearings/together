// Simple, transparent trend-following signal model.
// This is intentionally simple and auditable rather than a black box —
// you can see exactly why it says what it says, which matters when you're
// charging people for it. Swap in a more sophisticated model later without
// changing the API contract below (symbol, direction, confidence, reason).

const MOMENTUM_THRESHOLD_PERCENT = 2; // 24h move needed to trigger a directional signal

export function generateSignal(symbol, priceData) {
  const change = priceData?.change24h ?? 0;

  if (change >= MOMENTUM_THRESHOLD_PERCENT) {
    return {
      symbol,
      direction: 'buy',
      confidence: Math.min(0.5 + change / 20, 0.9),
      reason: `${symbol} is up ${change.toFixed(2)}% in 24h — positive momentum.`,
    };
  }
  if (change <= -MOMENTUM_THRESHOLD_PERCENT) {
    return {
      symbol,
      direction: 'sell',
      confidence: Math.min(0.5 + Math.abs(change) / 20, 0.9),
      reason: `${symbol} is down ${change.toFixed(2)}% in 24h — negative momentum.`,
    };
  }
  return {
    symbol,
    direction: 'hold',
    confidence: 0.5,
    reason: `${symbol} is roughly flat (${change.toFixed(2)}% in 24h) — no clear signal.`,
  };
}

export async function generateAllSignals(prices) {
  const signals = [];
  for (const [symbol, data] of Object.entries(prices)) {
    signals.push(generateSignal(symbol, data));
  }
  return signals;
}
