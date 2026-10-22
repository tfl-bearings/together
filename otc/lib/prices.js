import { SPOT_METALS, fetchSpotQuote, isSpotQuoteCurrent } from './spotMetals';
import { isForex, calculateForexPnL } from './forexSpecs';

const CACHE_TTL_MS = 30 * 1000;
const STALE_THRESHOLD_MS = 5 * 60 * 1000; // price older than 5 minutes is stale
// Yahoo keeps serving Friday's FX close all weekend (and a stalled quote looks
// just as "fetched"), so forex only trades on a quote the market itself
// printed within this window.
const FX_MAX_QUOTE_AGE_MS = 5 * 60 * 1000;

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

// COMEX futures. Used only for the gold/silver daily % change shown next to
// the spot price (spot and futures move together in % terms); never as a price.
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
  const marketTime = meta.regularMarketTime > 0 ? new Date(meta.regularMarketTime * 1000).toISOString() : null;
  return { price: meta.regularMarketPrice, change24h, marketTime };
}

function isQuoteCurrent(marketTime) {
  const age = Date.now() - new Date(marketTime).getTime();
  return marketTime != null && age >= -60 * 1000 && age <= FX_MAX_QUOTE_AGE_MS;
}

// fallback marks a stand-in feed (delayed COMEX futures, daily ECB rates,
// hardcoded stock prices): shown as stale, and never traded on for gold/forex.
// marketTime is when the market printed the quote (forex only).
function priceEntry(price, change24h, source, fallback = false, marketTime = null) {
  const entry = { price, change24h: change24h ?? null, source, fetchedAt: new Date().toISOString() };
  if (fallback) entry.fallback = true;
  if (marketTime) entry.marketTime = marketTime;
  return entry;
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

// Spot XAU/USD and XAG/USD (see lib/spotMetals). No stand-in source: when the
// spot feed can't be read, gold/silver have no price and show as paused,
// rather than a futures price several dollars away from spot.
async function fetchMetalPrices() {
  const out = {};
  await Promise.all(Object.keys(SPOT_METALS).map(async (symbol) => {
    const [spot, daily] = await Promise.all([
      fetchSpotQuote(symbol).catch(e => { console.error(`[prices] ${symbol} spot unavailable: ${e.message}`); return null; }),
      fetchYahooV8Price(YAHOO_METALS[symbol]).catch(() => null),
    ]);
    if (spot) out[symbol] = priceEntry(spot.price, daily?.change24h ?? null, 'spot_swissquote', false, spot.quoteTime);
  }));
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

  // No hardcoded stand-in prices: a stock Yahoo can't price has no price.
  return prices;
}

async function fetchForexPrices() {
  const prices = {};

  // Primary: Yahoo v8 chart for each pair (has real change%)
  await Promise.all(Object.entries(YAHOO_FOREX).map(async ([symbol, yfSym]) => {
    try {
      const result = await fetchYahooV8Price(yfSym);
      if (result && result.price > 0) {
        prices[symbol] = priceEntry(result.price, result.change24h, 'yahoo_v8', false, result.marketTime);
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
          prices[symbol] = priceEntry(asset.invert ? 1 / rate : rate, null, 'exchangerate_api', true);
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

// Whether trades may execute at this cached entry: only a live feed, never a
// stand-in. Gold/silver need a current spot quote, forex and stocks Yahoo
// (forex also a quote the market printed recently).
export function isExecutableEntry(symbol, entry) {
  if (!isPriceFresh(entry) || entry.fallback) return false;
  const category = ASSETS[symbol]?.category;
  if (category === 'metals') return entry.source === 'spot_swissquote' && isSpotQuoteCurrent(entry.marketTime);
  if (category === 'forex') return entry.source === 'yahoo_v8' && isQuoteCurrent(entry.marketTime);
  if (category === 'stocks') return entry.source === 'yahoo_v8';
  return true;
}

// Returns 0 when no executable price exists; every caller treats 0 as "refuse".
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
    // A spot quote the market updated in the last 90 seconds, or nothing:
    // no futures fallback (a different, dearer market) and no trading on a
    // frozen quote while the spot market is closed.
    try {
      const q = await fetchSpotQuote(symbol);
      return isSpotQuoteCurrent(q.quoteTime) ? q.price : 0;
    } catch (e) {
      console.error(`[prices] fresh ${symbol} spot unavailable: ${e.message}`);
      return 0;
    }
  }
  if (asset?.category === 'stocks') {
    // Live Yahoo price or nothing — never a hardcoded stand-in.
    try {
      const result = await fetchYahooV8Price(asset.id);
      return result?.price > 0 ? result.price : 0;
    } catch (_) {
      return 0;
    }
  }
  if (asset?.category === 'forex') {
    // No cache fallback: when Yahoo fails the cache may hold daily ECB rates.
    // A quote the market hasn't updated recently (weekend, stalled feed) is not
    // executable either.
    try {
      const result = await fetchYahooV8Price(YAHOO_FOREX[symbol]);
      return result?.price > 0 && isQuoteCurrent(result.marketTime) ? result.price : 0;
    } catch (_) {
      return 0;
    }
  }
  // Crypto when the Binance ticker fails: the cached CoinGecko price, if fresh.
  const entry = (await getAllPrices(db))[symbol];
  return isExecutableEntry(symbol, entry) ? entry.price : 0;
}

export function applySpread(price, direction, spreadPercent = 0.3) {
  const spread = price * (spreadPercent / 100);
  return direction === 'buy' ? price + spread : price - spread;
}

// Per-side spread, as a percent of the mid it is applied to.
//  - Gold: a fixed Buy-Sell gap in US dollars (gold_spread_usd, e.g. $0.18),
//    quoted the way MT5 brokers quote XAU/USD. Converted to a percent of `mid`,
//    so callers MUST pass the mid they apply it to: applySpread(mid, side, pct)
//    then lands exactly gold_spread_usd / 2 either side of it.
//  - Silver and forex: lot_spread_percent. Crypto and stocks: spread_percent.
// Throws rather than letting applySpread's 0.3% default silently price a
// trade if a caller forgot to load a key or pass the gold mid.
export function spreadPercentFor(symbol, { spread_percent, lot_spread_percent, gold_spread_usd }, mid) {
  if (symbol === 'GOLD') {
    if (typeof gold_spread_usd !== 'number') throw new Error('Spread for GOLD was not loaded from config');
    if (typeof mid !== 'number' || !Number.isFinite(mid) || mid <= 0) throw new Error('Spread for GOLD needs the price it applies to');
    return (gold_spread_usd / 2 / mid) * 100;
  }
  const pct = isForex(symbol) ? lot_spread_percent : spread_percent;
  if (typeof pct !== 'number') throw new Error(`Spread for ${symbol} was not loaded from config`);
  return pct;
}

export function calculatePnL(position, currentPrice) {
  const { direction, entryPrice, amount, leverage } = position;
  const priceDiff = direction === 'buy'
    ? currentPrice - entryPrice
    : entryPrice - currentPrice;
  return (priceDiff / entryPrice) * amount * leverage;
}

// The one P&L rule every settlement path uses: lot-sized trades settle by
// contract size, everything else by % of margin.
export function positionPnl(trade, exitPrice) {
  return trade.lots && isForex(trade.symbol)
    ? calculateForexPnL(trade.symbol, trade.direction, trade.lots, trade.entryPrice, exitPrice)
    : calculatePnL(trade, exitPrice);
}
