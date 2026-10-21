import { METAL_FUTURES, fetchFuturesTicker24h, fetchFuturesLastPrice } from './metalsSource';

const CACHE_TTL_MS = 30 * 1000;
const STALE_THRESHOLD_MS = 5 * 60 * 1000; // price older than 5 minutes is stale

export const ASSETS = {
  BTC:  { id: 'bitcoin',      symbol: 'BTC',  name: 'Bitcoin',       category: 'crypto',  icon: '₿' },
  ETH:  { id: 'ethereum',     symbol: 'ETH',  name: 'Ethereum',      category: 'crypto',  icon: 'Ξ' },
  SOL:  { id: 'solana',       symbol: 'SOL',  name: 'Solana',        category: 'crypto',  icon: '◎' },
  BNB:  { id: 'binancecoin',  symbol: 'BNB',  name: 'BNB',           category: 'crypto',  icon: '⬡' },
  XRP:  { id: 'ripple',       symbol: 'XRP',  name: 'XRP',           category: 'crypto',  icon: '✕' },
  GOLD: { id: 'XAU',          symbol: 'GOLD', name: 'Gold',          category: 'metals',  icon: 'Au' },
  SILVER: { id: 'XAG',        symbol: 'SILVER',name: 'Silver',       category: 'metals',  icon: 'Ag' },
  AAPL: { id: 'AAPL',         symbol: 'AAPL', name: 'Apple',         category: 'stocks',  icon: 'AAPL' },
  TSLA: { id: 'TSLA',         symbol: 'TSLA', name: 'Tesla',         category: 'stocks',  icon: 'TSLA' },
  AMZN: { id: 'AMZN',         symbol: 'AMZN', name: 'Amazon',        category: 'stocks',  icon: 'AMZN' },
  NVDA: { id: 'NVDA',         symbol: 'NVDA', name: 'NVIDIA',        category: 'stocks',  icon: 'NVDA' },
  EURUSD: { id: 'EUR', symbol: 'EURUSD', name: 'EUR/USD',  category: 'forex', icon: '€',  invert: true },
  GBPUSD: { id: 'GBP', symbol: 'GBPUSD', name: 'GBP/USD',  category: 'forex', icon: '£',  invert: true },
  USDJPY: { id: 'JPY', symbol: 'USDJPY', name: 'USD/JPY',  category: 'forex', icon: '¥',  invert: false },
  AUDUSD: { id: 'AUD', symbol: 'AUDUSD', name: 'AUD/USD',  category: 'forex', icon: 'A$', invert: true },
  USDCAD: { id: 'CAD', symbol: 'USDCAD', name: 'USD/CAD',  category: 'forex', icon: 'C$', invert: false },
  USDCHF: { id: 'CHF', symbol: 'USDCHF', name: 'USD/CHF',  category: 'forex', icon: 'Fr', invert: false },
};

const YAHOO_METALS = { GOLD: 'GC=F', SILVER: 'SI=F' };

const YAHOO_FOREX = {
  EURUSD: 'EURUSD=X', GBPUSD: 'GBPUSD=X', USDJPY: 'JPY=X',
  AUDUSD: 'AUDUSD=X', USDCAD: 'CAD=X', USDCHF: 'CHF=X',
};

export async function fetchYahooV8Price(yfSymbol) {
  const res = await fetch(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yfSymbol)}?interval=1d&range=5d`,
    { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(10000) }
  );
  if (!res.ok) return null;
  const data = await res.json();
  const meta = data.chart?.result?.[0]?.meta;
  if (!meta?.regularMarketPrice || meta.regularMarketPrice <= 0) return null;
  const change24h = meta.chartPreviousClose > 0
    ? ((meta.regularMarketPrice - meta.chartPreviousClose) / meta.chartPreviousClose) * 100
    : null;
  return { price: meta.regularMarketPrice, change24h };
}

function priceEntry(price, change24h, source) {
  return { price, change24h: change24h ?? null, source, fetchedAt: new Date().toISOString() };
}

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
      prices[symbol] = priceEntry(data[asset.id].usd, data[asset.id].usd_24h_change || 0, 'coingecko');
    }
  }
  return prices;
}

async function fetchMetalPrices() {
  const out = {};

  // Source 1: Binance USD-M futures (geo-blocked in US)
  await Promise.all(Object.entries(METAL_FUTURES).map(async ([symbol, futuresSymbol]) => {
    try {
      const t = await fetchFuturesTicker24h(futuresSymbol);
      out[symbol] = priceEntry(t.price, t.change24h, 'binance_futures');
    } catch (e) {
      console.error(`[prices] ${symbol} Binance futures unavailable: ${e.message}`);
    }
  }));
  if (out.GOLD && out.SILVER) return out;

  // Source 2: Yahoo Finance v8 chart API (globally available)
  const missing = Object.entries(YAHOO_METALS).filter(([sym]) => !out[sym]);
  if (missing.length) {
    await Promise.all(missing.map(async ([sym, yfSym]) => {
      try {
        const result = await fetchYahooV8Price(yfSym);
        if (result) out[sym] = priceEntry(result.price, result.change24h, 'yahoo_v8');
      } catch (e) {
        console.error(`[prices] ${sym} Yahoo v8 unavailable: ${e.message}`);
      }
    }));
  }
  return out;
}

async function fetchStockPrices() {
  const stockAssets = Object.entries(ASSETS).filter(([, a]) => a.category === 'stocks');
  const prices = {};

  await Promise.all(stockAssets.map(async ([symbol, asset]) => {
    try {
      const result = await fetchYahooV8Price(asset.id);
      if (result) prices[symbol] = priceEntry(result.price, result.change24h, 'yahoo_v8');
    } catch (_) {}
  }));

  if (Object.keys(prices).length === stockAssets.length) return prices;

  const fallback = { AAPL: 195, TSLA: 250, AMZN: 185, NVDA: 875 };
  for (const [sym] of stockAssets) {
    if (!prices[sym] && fallback[sym]) {
      prices[sym] = priceEntry(fallback[sym], null, 'static_fallback');
    }
  }
  return prices;
}

async function fetchForexPrices() {
  const prices = {};

  // Primary: Yahoo v8 chart for each pair (has real change%)
  await Promise.all(Object.entries(YAHOO_FOREX).map(async ([symbol, yfSym]) => {
    try {
      const result = await fetchYahooV8Price(yfSym);
      if (result && result.price > 0) {
        prices[symbol] = priceEntry(result.price, result.change24h, 'yahoo_v8');
      }
    } catch (_) {}
  }));

  if (Object.keys(prices).length === Object.keys(YAHOO_FOREX).length) return prices;

  // Fallback: ExchangeRate API (daily ECB rates, no change data)
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/USD', { signal: AbortSignal.timeout(5000) });
    if (res.ok) {
      const data = await res.json();
      if (data.result === 'success') {
        for (const [symbol, asset] of Object.entries(ASSETS)) {
          if (asset.category !== 'forex' || prices[symbol]) continue;
          const rate = data.rates?.[asset.id];
          if (!rate || rate <= 0) continue;
          prices[symbol] = priceEntry(asset.invert ? 1 / rate : rate, null, 'exchangerate_api');
        }
      }
    }
  } catch (_) {}
  return prices;
}

export async function getAllPrices(db) {
  const cached = await db.collection('price_cache').findOne({
    key: 'all_prices',
    cachedAt: { $gt: new Date(Date.now() - CACHE_TTL_MS) },
  }).catch(() => null);

  if (cached?.prices) return cached.prices;

  const [crypto, metals, stocks, forex] = await Promise.all([
    fetchCryptoPrices().catch(() => ({})),
    fetchMetalPrices().catch(() => ({})),
    fetchStockPrices().catch(() => ({})),
    fetchForexPrices().catch(() => ({})),
  ]);

  const prices = { ...crypto, ...metals, ...stocks, ...forex };

  await db.collection('price_cache').updateOne(
    { key: 'all_prices' },
    { $set: { key: 'all_prices', prices, cachedAt: new Date() } },
    { upsert: true }
  ).catch(() => {});

  return prices;
}

export function isPriceStale(priceEntry) {
  if (!priceEntry?.fetchedAt) return true;
  return Date.now() - new Date(priceEntry.fetchedAt).getTime() > STALE_THRESHOLD_MS;
}

export function isPriceFresh(priceEntry) {
  return priceEntry?.price > 0 && !isPriceStale(priceEntry);
}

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
    } catch (_) {}
  }
  if (asset?.category === 'metals') {
    if (METAL_FUTURES[symbol]) {
      try {
        return await fetchFuturesLastPrice(METAL_FUTURES[symbol]);
      } catch (e) {
        console.error(`[prices] fresh ${symbol} Binance unavailable: ${e.message}`);
      }
    }
    const yfSym = YAHOO_METALS[symbol];
    if (yfSym) {
      try {
        const result = await fetchYahooV8Price(yfSym);
        if (result?.price > 0) return result.price;
      } catch (e) {
        console.error(`[prices] fresh ${symbol} Yahoo v8 unavailable: ${e.message}`);
      }
    }
  }
  if (asset?.category === 'stocks') {
    try {
      const result = await fetchYahooV8Price(asset.id);
      if (result?.price > 0) return result.price;
    } catch (_) {}
  }
  if (asset?.category === 'forex') {
    const yfSym = YAHOO_FOREX[symbol];
    if (yfSym) {
      try {
        const result = await fetchYahooV8Price(yfSym);
        if (result?.price > 0) return result.price;
      } catch (_) {}
    }
  }
  const prices = await getAllPrices(db);
  return prices[symbol]?.price || 0;
}

export function applySpread(price, direction, spreadPercent = 0.3) {
  const spread = price * (spreadPercent / 100);
  return direction === 'buy' ? price + spread : price - spread;
}

export function calculatePnL(position, currentPrice) {
  const { direction, entryPrice, amount, leverage } = position;
  const priceDiff = direction === 'buy'
    ? currentPrice - entryPrice
    : entryPrice - currentPrice;
  return (priceDiff / entryPrice) * amount * leverage;
}
