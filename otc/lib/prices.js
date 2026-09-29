// Price feed — CoinGecko for crypto, Metals API for gold/silver, Yahoo Finance for stocks
// All cached in MongoDB price_cache collection (30s TTL) to avoid API rate limits

const CACHE_TTL_MS = 30 * 1000; // 30 seconds

// Asset definitions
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

// Fetch metals prices — uses metals-api.com or fallback to free alternative
async function fetchMetalPrices() {
  try {
    // Try metals-api.com if API key is set
    const apiKey = process.env.METALS_API_KEY;
    if (apiKey) {
      const res = await fetch(
        `https://metals-api.com/api/latest?access_key=${apiKey}&base=USD&symbols=XAU,XAG`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          return {
            GOLD:   { price: 1 / data.rates.XAU, change24h: 0 },
            SILVER: { price: 1 / data.rates.XAG, change24h: 0 },
          };
        }
      }
    }

    // Free fallback — commodity prices from CoinGecko via paxg (gold) and xaut
    const res = await fetch(
      'https://api.coingecko.com/api/v3/simple/price?ids=pax-gold,tether-gold&vs_currencies=usd&include_24hr_change=true',
      { signal: AbortSignal.timeout(5000) }
    );
    if (res.ok) {
      const data = await res.json();
      const rawGold = data['pax-gold']?.usd || data['tether-gold']?.usd;
      const goldPrice = rawGold || 2350;
      return {
        // `stale` marks a price that must NOT be used to settle money (see
        // getFreshExecutionPrice). Gold is real when it comes from PAXG; if we
        // had to fall back to a constant, it's stale. Silver here is synthetic
        // (gold / 85), never a real quote, so it's always stale.
        GOLD:   { price: goldPrice, change24h: data['pax-gold']?.usd_24h_change || 0, stale: !rawGold },
        SILVER: { price: goldPrice / 85, change24h: 0, stale: true },
      };
    }
  } catch (_) {}

  // Static fallback if all fails — display-only, never settle against these.
  return {
    GOLD:   { price: 2350, change24h: 0, stale: true },
    SILVER: { price: 27.5, change24h: 0, stale: true },
  };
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
    // Static fallback — display-only. Marked stale so it can never be used to
    // settle a trade (see getFreshExecutionPrice).
    return {
      AAPL: { price: 195, change24h: 0, stale: true },
      TSLA: { price: 250, change24h: 0, stale: true },
      AMZN: { price: 185, change24h: 0, stale: true },
      NVDA: { price: 875, change24h: 0, stale: true },
    };
  }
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
  const [crypto, metals, stocks] = await Promise.all([
    fetchCryptoPrices().catch(() => ({})),
    fetchMetalPrices().catch(() => ({})),
    fetchStockPrices().catch(() => ({})),
  ]);

  const prices = { ...crypto, ...metals, ...stocks };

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
  // Metals/stocks (no live feed yet) or a Binance hiccup — fall back to the 30s
  // cache, but NEVER settle against a hardcoded/synthetic fallback price. A
  // price marked `stale` (a feed was down, or it's a derived guess like
  // silver = gold/85) returns 0 here, and callers treat 0 as "price
  // unavailable" and decline to open/close rather than trade on a made-up
  // number. This is what stops trades settling at e.g. a constant $2350 gold.
  const prices = await getAllPrices(db);
  const entry = prices[symbol];
  if (!entry || entry.stale || !(entry.price > 0)) return 0;
  return entry.price;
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
