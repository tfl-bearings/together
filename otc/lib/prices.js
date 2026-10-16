// Price feed — CoinGecko for crypto, Metals API for gold/silver, Yahoo Finance for stocks
// All cached in MongoDB price_cache collection (30s TTL) to avoid API rate limits

const CACHE_TTL_MS = 30 * 1000; // 30 seconds

// Asset definitions
import { METAL_FUTURES, fetchFuturesTicker24h, fetchFuturesLastPrice } from './metalsSource';

export const ASSETS = {
  // Crypto
  BTC:  { id: 'bitcoin',      symbol: 'BTC',  name: 'Bitcoin',       category: 'crypto',  icon: '₿' },
  ETH:  { id: 'ethereum',     symbol: 'ETH',  name: 'Ethereum',      category: 'crypto',  icon: 'Ξ' },
  SOL:  { id: 'solana',       symbol: 'SOL',  name: 'Solana',        category: 'crypto',  icon: '◎' },
  BNB:  { id: 'binancecoin',  symbol: 'BNB',  name: 'BNB',           category: 'crypto',  icon: '⬡' },
  XRP:  { id: 'ripple',       symbol: 'XRP',  name: 'XRP',           category: 'crypto',  icon: '✕' },
  // Metals — text badges, not emoji, matching the style of a real trading platform
  GOLD: { id: 'XAU',          symbol: 'GOLD', name: 'Gold',          category: 'metals',  icon: 'Au' },
  SILVER: { id: 'XAG',        symbol: 'SILVER',name: 'Silver',       category: 'metals',  icon: 'Ag' },
  // Stocks — ticker as the badge, same convention Robinhood/most brokerages use when no licensed logo is shown
  AAPL: { id: 'AAPL',         symbol: 'AAPL', name: 'Apple',         category: 'stocks',  icon: 'AAPL' },
  TSLA: { id: 'TSLA',         symbol: 'TSLA', name: 'Tesla',         category: 'stocks',  icon: 'TSLA' },
  AMZN: { id: 'AMZN',         symbol: 'AMZN', name: 'Amazon',        category: 'stocks',  icon: 'AMZN' },
  NVDA: { id: 'NVDA',         symbol: 'NVDA', name: 'NVIDIA',        category: 'stocks',  icon: 'NVDA' },
  // Forex — major USD pairs via ExchangeRate API (free, daily ECB rates)
  // `invert: true` means the pair is quoted as foreign/USD (e.g. EUR/USD = 1/rate)
  EURUSD: { id: 'EUR', symbol: 'EURUSD', name: 'EUR/USD',  category: 'forex', icon: '€',  invert: true },
  GBPUSD: { id: 'GBP', symbol: 'GBPUSD', name: 'GBP/USD',  category: 'forex', icon: '£',  invert: true },
  USDJPY: { id: 'JPY', symbol: 'USDJPY', name: 'USD/JPY',  category: 'forex', icon: '¥',  invert: false },
  AUDUSD: { id: 'AUD', symbol: 'AUDUSD', name: 'AUD/USD',  category: 'forex', icon: 'A$', invert: true },
  USDCAD: { id: 'CAD', symbol: 'USDCAD', name: 'USD/CAD',  category: 'forex', icon: 'C$', invert: false },
  USDCHF: { id: 'CHF', symbol: 'USDCHF', name: 'USD/CHF',  category: 'forex', icon: 'Fr', invert: false },
};

// Fetch crypto prices from CoinGecko (free, no API key needed)
async function fetchCryptoPrices() {
  const ids = Object.values(ASSETS)
    .filter(a => a.category === 'crypto')
    .map(a => a.id)
    .join(',');

  const res = await fetch(
    `https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd&include_24hr_change=true`,
    { headers: { 'Accept': 'application/json' }, signal: AbortSignal.timeout(5000) }
  );
  if (!res.ok) throw new Error('CoinGecko failed');
  const data = await res.json();

  const prices = {};
  for (const [symbol, asset] of Object.entries(ASSETS)) {
    if (asset.category === 'crypto' && data[asset.id]) {
      prices[symbol] = {
        price: data[asset.id].usd,
        change24h: data[asset.id].usd_24h_change || 0,
      };
    }
  }
  return prices;
}

// Fetch metals prices — try Binance futures first (live, with 24h change),
// fall back to ExchangeRate API (daily ECB rates, works globally) if Binance
// is geo-blocked or unavailable.
async function fetchMetalPrices() {
  const out = {};
  await Promise.all(Object.entries(METAL_FUTURES).map(async ([symbol, futuresSymbol]) => {
    try {
      const t = await fetchFuturesTicker24h(futuresSymbol);
      out[symbol] = { price: t.price, change24h: t.change24h };
    } catch (e) {
      console.error(`[prices] ${symbol} (${futuresSymbol}) unavailable: ${e.message}`);
    }
  }));
  if (out.GOLD && out.SILVER) return out;
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/USD', { signal: AbortSignal.timeout(5000) });
    if (res.ok) {
      const data = await res.json();
      if (data.result === 'success') {
        if (!out.GOLD && data.rates?.XAU > 0) out.GOLD = { price: 1 / data.rates.XAU, change24h: 0 };
        if (!out.SILVER && data.rates?.XAG > 0) out.SILVER = { price: 1 / data.rates.XAG, change24h: 0 };
      }
    }
  } catch (_) {}
  return out;
}

// Fetch stock prices from Yahoo Finance (free, no API key)
async function fetchStockPrices() {
  const symbols = Object.values(ASSETS)
    .filter(a => a.category === 'stocks')
    .map(a => a.id)
    .join(',');

  try {
    const res = await fetch(
      `https://query1.finance.yahoo.com/v7/finance/quote?symbols=${symbols}&fields=regularMarketPrice,regularMarketChangePercent`,
      { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(5000) }
    );
    if (!res.ok) throw new Error('Yahoo Finance failed');
    const data = await res.json();
    const quotes = data.quoteResponse?.result || [];

    const prices = {};
    for (const quote of quotes) {
      const symbol = Object.keys(ASSETS).find(s => ASSETS[s].id === quote.symbol);
      if (symbol) {
        prices[symbol] = {
          price: quote.regularMarketPrice || 0,
          change24h: quote.regularMarketChangePercent || 0,
        };
      }
    }
    return prices;
  } catch (_) {
    // Static fallback
    return {
      AAPL: { price: 195, change24h: 0 },
      TSLA: { price: 250, change24h: 0 },
      AMZN: { price: 185, change24h: 0 },
      NVDA: { price: 875, change24h: 0 },
    };
  }
}

// Fetch forex prices from ExchangeRate API (free, no API key, daily ECB rates)
async function fetchForexPrices() {
  const res = await fetch(
    'https://open.er-api.com/v6/latest/USD',
    { signal: AbortSignal.timeout(5000) }
  );
  if (!res.ok) throw new Error('ExchangeRate API failed');
  const data = await res.json();
  if (data.result !== 'success') throw new Error('ExchangeRate API error');

  const prices = {};
  for (const [symbol, asset] of Object.entries(ASSETS)) {
    if (asset.category !== 'forex') continue;
    const rate = data.rates?.[asset.id];
    if (!rate || rate <= 0) continue;
    prices[symbol] = {
      price: asset.invert ? 1 / rate : rate,
      change24h: 0,
    };
  }
  return prices;
}

// Main function — fetch all prices, cache in MongoDB
export async function getAllPrices(db) {
  // Check cache first
  const cached = await db.collection('price_cache').findOne({
    key: 'all_prices',
    cachedAt: { $gt: new Date(Date.now() - CACHE_TTL_MS) },
  }).catch(() => null);

  if (cached?.prices) return cached.prices;

  // Fetch fresh prices
  const [crypto, metals, stocks, forex] = await Promise.all([
    fetchCryptoPrices().catch(() => ({})),
    fetchMetalPrices().catch(() => ({})),
    fetchStockPrices().catch(() => ({})),
    fetchForexPrices().catch(() => ({})),
  ]);

  const prices = { ...crypto, ...metals, ...stocks, ...forex };

  // Store in cache
  await db.collection('price_cache').updateOne(
    { key: 'all_prices' },
    { $set: { key: 'all_prices', prices, cachedAt: new Date() } },
    { upsert: true }
  ).catch(() => {});

  return prices;
}

// Used ONLY for actual trade execution/settlement — never for display
// listings, which are fine on the 30s cache above. This bypasses that cache
// entirely for crypto, fetching directly from Binance's free ticker
// endpoint at the moment of execution, so nobody can exploit the gap
// between a stale cached price and the real live market. Costs nothing —
// Binance's public ticker endpoint has no meaningful rate limit for this
// volume, this just wasn't being used for settlement before.
export async function getFreshExecutionPrice(db, symbol) {
  const asset = ASSETS[symbol];
  if (asset?.category === 'crypto') {
    try {
      const res = await fetch(
        `https://data-api.binance.vision/api/v3/ticker/price?symbol=${symbol}USDT`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (res.ok) {
        const data = await res.json();
        const fresh = parseFloat(data.price);
        if (fresh > 0) return fresh;
      }
    } catch (_) { /* fall through to cache below if Binance hiccups */ }
  }
  if (asset?.category === 'metals' && METAL_FUTURES[symbol]) {
    try {
      return await fetchFuturesLastPrice(METAL_FUTURES[symbol]);
    } catch (e) {
      console.error(`[prices] fresh ${symbol} price unavailable: ${e.message}`);
    }
  }
  // Stocks (no live feed yet) or a Binance hiccup — the 30s cache
  // remains a reasonable fallback for these lower-frequency, lower-risk assets.
  const prices = await getAllPrices(db);
  return prices[symbol]?.price || 0;
}

// Get price for a single asset with spread applied
export function applySpread(price, direction, spreadPercent = 0.3) {
  const spread = price * (spreadPercent / 100);
  return direction === 'buy' ? price + spread : price - spread;
}

// Calculate P&L for an open position
export function calculatePnL(position, currentPrice) {
  const { direction, entryPrice, amount, leverage } = position;
  const priceDiff = direction === 'buy'
    ? currentPrice - entryPrice
    : entryPrice - currentPrice;
  return (priceDiff / entryPrice) * amount * leverage;
}
