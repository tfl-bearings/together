import assert from 'node:assert/strict';
import * as M from './metalsSource.mjs';
import { getFreshExecutionPrice, getAllPrices } from './prices.mjs';
import { chartStreamUrl, isChartable } from './chartSources.mjs';

let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('  ok  ', name); };
const json = (obj, status = 200) => ({ ok: status < 400, status, json: async () => obj });
const bad = () => ({ ok: true, status: 200, json: async () => { throw new Error('not json'); } });

// ---------- metalsSource ----------
await t('last price: parses and validates', async () => {
  const f = async url => { assert.ok(url.endsWith('/fapi/v1/ticker/price?symbol=XAUUSDT')); return json({ symbol: 'XAUUSDT', price: '4639.12' }); };
  assert.equal(await M.fetchFuturesLastPrice('XAUUSDT', f), 4639.12);
});
await t('last price: rejects 0, negative, NaN, text, missing, wrong symbol', async () => {
  for (const price of ['0', '-5', 'abc', '', null, undefined, 'Infinity'])
    await assert.rejects(M.fetchFuturesLastPrice('XAUUSDT', async () => json({ symbol: 'XAUUSDT', price })), /invalid price/);
  await assert.rejects(M.fetchFuturesLastPrice('XAUUSDT', async () => json({ symbol: 'XAGUSDT', price: '93' })), /wrong symbol/);
  await assert.rejects(M.fetchFuturesLastPrice('XAUUSDT', async () => json(null)), /wrong symbol/);
});
await t('HTTP 451 / 403 gives an actionable geo-block message; 500 does not claim geo-block', async () => {
  await assert.rejects(M.fetchFuturesLastPrice('XAUUSDT', async () => json({}, 451)), /HTTP 451.*non-US region/);
  await assert.rejects(M.fetchFuturesLastPrice('XAUUSDT', async () => json({}, 403)), /non-US region/);
  const e = await M.fetchFuturesLastPrice('XAUUSDT', async () => json({}, 500)).catch(x => x);
  assert.match(e.message, /HTTP 500/); assert.doesNotMatch(e.message, /region/);
});
await t('network error and unreadable body are wrapped, never leak as undefined', async () => {
  await assert.rejects(M.fetchFuturesLastPrice('XAUUSDT', async () => { throw new Error('ECONNRESET'); }), /request failed: ECONNRESET/);
  await assert.rejects(M.fetchFuturesLastPrice('XAUUSDT', async () => bad()), /unreadable/);
});
await t('24h ticker: price + change; missing change becomes 0 not NaN', async () => {
  const a = await M.fetchFuturesTicker24h('XAGUSDT', async () => json({ symbol: 'XAGUSDT', lastPrice: '93.5', priceChangePercent: '-1.25' }));
  assert.deepEqual(a, { price: 93.5, change24h: -1.25 });
  const b = await M.fetchFuturesTicker24h('XAGUSDT', async () => json({ symbol: 'XAGUSDT', lastPrice: '93.5' }));
  assert.equal(b.change24h, 0);
});
await t('klines: converts ms->s, sorts ascending, de-dupes, drops malformed rows', async () => {
  const rows = [
    [1_700_000_900_000, '2', '3', '1', '2.5', 'v'],
    [1_700_000_000_000, '1', '2', '0.5', '1.5', 'v'],
    [1_700_000_000_000, '1', '2', '0.5', '1.6', 'v'],   // duplicate time: last wins
    [1_700_001_800_000, 'x', '3', '1', '2', 'v'],        // NaN open
    [1_700_002_700_000, '0', '3', '1', '2', 'v'],        // zero price
    'junk', null, [1], []
  ];
  const c = await M.fetchFuturesKlines('XAUUSDT', '15m', 200, async () => json(rows));
  assert.deepEqual(c.map(x => x.time), [1_700_000_000, 1_700_000_900]);
  assert.equal(c[0].close, 1.6);
});
await t('klines: non-array / empty / all-bad all throw', async () => {
  for (const body of [{}, null, 'x', [], [[1]], [['a', 'b', 'c', 'd', 'e']]])
    await assert.rejects(M.fetchFuturesKlines('XAUUSDT', '15m', 200, async () => json(body)));
});
await t('klines request uses the right symbol/interval/limit', async () => {
  let seen; await M.fetchFuturesKlines('XAGUSDT', '1h', 200, async u => { seen = u; return json([[1_700_000_000_000, '1', '2', '0.5', '1.5']]); });
  assert.equal(seen, 'https://fapi.binance.com/fapi/v1/klines?symbol=XAGUSDT&interval=1h&limit=200');
});
await t('collectMetalCandles: 2 symbols x 7 intervals; one failure does not hide the rest', async () => {
  const f = async u => u.includes('XAGUSDT') && u.includes('interval=4h') ? json({}, 500) : json([[1_700_000_000_000, '1', '2', '0.5', '1.5']]);
  const r = await M.collectMetalCandles(f);
  assert.equal(r.ok.length, 13); assert.equal(r.errors.length, 1);
  assert.deepEqual([r.errors[0].symbol, r.errors[0].interval], ['SILVER', '4h']);
});
await t('collectMetalCandles: total outage (e.g. geo-block) reports all 14 errors, stores nothing', async () => {
  const r = await M.collectMetalCandles(async () => json({}, 451));
  assert.equal(r.ok.length, 0); assert.equal(r.errors.length, 14);
  assert.match(r.errors[0].error, /non-US region/);
});

// ---------- prices.js: THE safety property ----------
const fakeDb = { collection: () => ({ findOne: async () => null, updateOne: async () => ({}) }) };
function installFetch(handler) { globalThis.fetch = async (url, opts) => handler(String(url), opts); }
const cg = json({ bitcoin: { usd: 80000, usd_24h_change: 1 }, ethereum: { usd: 3000 }, solana: { usd: 150 }, binancecoin: { usd: 600 }, ripple: { usd: 2 } });

await t('SAFETY: Binance futures blocked (451) => gold and silver are UNAVAILABLE (0), never a made-up number', async () => {
  installFetch(u => u.includes('fapi.binance.com') ? json({}, 451) : u.includes('coingecko') ? cg : json({}, 500));
  assert.equal(await getFreshExecutionPrice(fakeDb, 'GOLD'), 0);
  assert.equal(await getFreshExecutionPrice(fakeDb, 'SILVER'), 0);
  const all = await getAllPrices(fakeDb);
  assert.equal(all.GOLD, undefined); assert.equal(all.SILVER, undefined);
});
await t('SAFETY: if only gold works, silver is NOT derived from gold (old bug was gold/85)', async () => {
  installFetch(u => {
    if (u.includes('XAUUSDT') && u.includes('ticker/24hr')) return json({ symbol: 'XAUUSDT', lastPrice: '4700', priceChangePercent: '0.4' });
    if (u.includes('fapi.binance.com')) return json({}, 500);
    return u.includes('coingecko') ? cg : json({}, 500);
  });
  const all = await getAllPrices(fakeDb);
  assert.equal(all.GOLD.price, 4700);
  assert.equal(all.SILVER, undefined, 'silver must not be inferred from gold');
  assert.equal(await getFreshExecutionPrice(fakeDb, 'SILVER'), 0);
});
await t('SAFETY: garbage numbers from Binance are rejected, not traded', async () => {
  installFetch(u => u.includes('fapi.binance.com') ? json({ symbol: u.includes('XAU') ? 'XAUUSDT' : 'XAGUSDT', price: '0', lastPrice: '-1' }) : u.includes('coingecko') ? cg : json({}, 500));
  assert.equal(await getFreshExecutionPrice(fakeDb, 'GOLD'), 0);
});
await t('execution price for metals uses the futures ticker (fresh, uncached)', async () => {
  const seen = [];
  installFetch(u => { seen.push(u); return u.includes('fapi.binance.com') ? json({ symbol: u.includes('XAUUSDT') ? 'XAUUSDT' : 'XAGUSDT', price: u.includes('XAUUSDT') ? '4701.5' : '93.25' }) : json({}, 500); });
  assert.equal(await getFreshExecutionPrice(fakeDb, 'GOLD'), 4701.5);
  assert.equal(await getFreshExecutionPrice(fakeDb, 'SILVER'), 93.25);
  assert.ok(seen.every(u => u.includes('/fapi/v1/ticker/price')), seen.join(' | '));
});
await t('REGRESSION: crypto still uses the spot market-data host, unchanged', async () => {
  let seen = '';
  installFetch(u => { seen = u; return json({ symbol: 'BTCUSDT', price: '84000.5' }); });
  assert.equal(await getFreshExecutionPrice(fakeDb, 'BTC'), 84000.5);
  assert.ok(seen.startsWith('https://data-api.binance.vision/api/v3/ticker/price?symbol=BTCUSDT'));
});

// ---------- chart sources ----------
await t('chart streams: crypto spot, metals futures, others none', async () => {
  assert.equal(chartStreamUrl('BTC', 'crypto', '15m'), 'wss://data-stream.binance.vision:443/ws/btcusdt@kline_15m');
  assert.equal(chartStreamUrl('GOLD', 'metals', '1h'), 'wss://fstream.binance.com/ws/xauusdt@kline_1h');
  assert.equal(chartStreamUrl('SILVER', 'metals', '1m'), 'wss://fstream.binance.com/ws/xagusdt@kline_1m');
  assert.equal(chartStreamUrl('AAPL', 'stocks', '1m'), null);
  assert.ok(isChartable('crypto') && isChartable('metals') && !isChartable('stocks'));
});
console.log(`\n${n} tests passed`);
