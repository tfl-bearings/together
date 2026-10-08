import assert from 'node:assert/strict';
import * as D from './chartDrawings.mjs';

let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log('  ok  ', name); };
const times = Array.from({ length: 200 }, (_, i) => 1_700_000_000 + i * 900); // 15m bars
const STEP = 900;

t('time -> logical -> time round-trips inside the data', () => {
  for (const idx of [0, 1, 57.25, 150.5, 199]) {
    const ts = D.logicalToTime(times, STEP, idx);
    assert.ok(Math.abs(D.timeToLogical(times, STEP, ts) - idx) < 1e-9, `idx ${idx}`);
  }
});
t('exact candle time maps to its integer index', () => {
  assert.equal(D.timeToLogical(times, STEP, times[42]), 42);
  assert.equal(D.timeToLogical(times, STEP, times[0]), 0);
  assert.equal(D.timeToLogical(times, STEP, times[199]), 199);
});
t('future time (empty space right of last candle) extrapolates by the interval', () => {
  const future = times[199] + 10 * STEP;
  assert.equal(D.timeToLogical(times, STEP, future), 209);
  assert.equal(D.logicalToTime(times, STEP, 209), future);
});
t('time before the first candle extrapolates left', () => {
  assert.equal(D.timeToLogical(times, STEP, times[0] - 3 * STEP), -3);
  assert.equal(D.logicalToTime(times, STEP, -3), times[0] - 3 * STEP);
});
t('survives a new candle being appended (WebSocket case) without moving old drawings', () => {
  const t0 = times[100] + 300;
  const before = D.timeToLogical(times, STEP, t0);
  const grown = [...times, times[199] + STEP];
  assert.equal(D.timeToLogical(grown, STEP, t0), before);
});
t('empty data returns null instead of NaN', () => {
  assert.equal(D.timeToLogical([], STEP, 1), null);
  assert.equal(D.logicalToTime([], STEP, 1), null);
});
t('intervalToSeconds', () => {
  assert.equal(D.intervalToSeconds('1m'), 60);
  assert.equal(D.intervalToSeconds('4h'), 14400);
  assert.equal(D.intervalToSeconds('nonsense'), 900);
});
t('distToSegment: on-line, off-line, past-the-end, degenerate', () => {
  assert.equal(D.distToSegment(5, 0, 0, 0, 10, 0), 0);
  assert.equal(D.distToSegment(5, 3, 0, 0, 10, 0), 3);
  assert.equal(D.distToSegment(13, 4, 0, 0, 10, 0), 5);
  assert.equal(D.distToSegment(3, 4, 0, 0, 0, 0), 5);
});
t('fib levels: 0 on the end point, 1 on the start point, 0.5 midway', () => {
  const lv = D.fibPrices({ t: 0, p: 100 }, { t: 1, p: 200 });
  assert.equal(lv.find(l => l.level === 0).price, 200);
  assert.equal(lv.find(l => l.level === 1).price, 100);
  assert.equal(lv.find(l => l.level === 0.5).price, 150);
  assert.ok(Math.abs(lv.find(l => l.level === 0.618).price - 138.2) < 1e-9);
});

// hit testing against an identity-ish geometry (x = t, y = 1000 - p)
const geo = { toXY: (tt, p) => ({ x: tt, y: 1000 - p }), priceToY: p => 1000 - p };
t('hit: horizontal line within tolerance only', () => {
  const d = { type: 'hline', p: 400 };
  assert.ok(D.hitTest(d, geo, 50, 600, 500));
  assert.ok(D.hitTest(d, geo, 50, 606, 500));
  assert.ok(!D.hitTest(d, geo, 50, 640, 500));
});
t('hit: trend line near the middle, not far away', () => {
  const d = { type: 'trend', a: { t: 0, p: 500 }, b: { t: 100, p: 600 } };
  assert.ok(D.hitTest(d, geo, 50, 450, 500));
  assert.ok(!D.hitTest(d, geo, 50, 300, 500));
});
t('hit: rectangle counts the inside', () => {
  const d = { type: 'rect', a: { t: 10, p: 500 }, b: { t: 90, p: 600 } };
  assert.ok(D.hitTest(d, geo, 50, 450, 500));
  assert.ok(!D.hitTest(d, geo, 200, 450, 500));
});
t('hit: fib level line and miss between levels', () => {
  const d = { type: 'fib', a: { t: 0, p: 500 }, b: { t: 200, p: 600 } };
  assert.ok(D.hitTest(d, geo, 100, 1000 - 550, 500)); // 0.5 level
  // widest gap is 0.786 (y=478.6) .. 1 (y=500); y=489 is >9px from both and far from the diagonal (y=450 at x=100)
  assert.ok(!D.hitTest(d, geo, 100, 489, 500));
  // and the 0.382 level really is hit where the previous version of this test (wrongly) expected a miss
  assert.ok(D.hitTest(d, geo, 100, 1000 - 563, 500));
});
t('hit: text box', () => {
  const d = { type: 'text', a: { t: 50, p: 500 }, text: 'support' };
  assert.ok(D.hitTest(d, geo, 70, 500, 500));
  assert.ok(!D.hitTest(d, geo, 400, 500, 500));
});
t('hit: unknown type is never hit', () => assert.ok(!D.hitTest({ type: 'nope' }, geo, 1, 1, 500)));
t('hit: off-screen (null coords) never throws', () => {
  const dead = { toXY: () => null, priceToY: () => null };
  for (const type of ['hline', 'trend', 'rect', 'fib', 'text'])
    assert.ok(!D.hitTest({ type, a: { t: 1, p: 1 }, b: { t: 2, p: 2 }, p: 1, text: 'x' }, dead, 1, 1, 100));
});

// sanitising untrusted localStorage content
t('sanitize: keeps valid shapes of every type', () => {
  const out = D.sanitizeDrawings([
    { id: 'a', type: 'trend', color: '#00C2A8', a: { t: 1, p: 2 }, b: { t: 3, p: 4 } },
    { id: 'b', type: 'hline', color: '#F0B90B', p: 99 },
    { id: 'c', type: 'text', color: '#FF5470', a: { t: 1, p: 2 }, text: ' hi ' },
    { id: 'd', type: 'fib', color: '#5AA9E6', a: { t: 1, p: 2 }, b: { t: 3, p: 4 } },
    { id: 'e', type: 'rect', color: '#C084FC', a: { t: 1, p: 2 }, b: { t: 3, p: 4 } },
  ]);
  assert.equal(out.length, 5);
  assert.equal(out[2].text, 'hi');
});
t('sanitize: drops garbage, NaN, Infinity, wrong types, non-arrays', () => {
  assert.deepEqual(D.sanitizeDrawings(null), []);
  assert.deepEqual(D.sanitizeDrawings('x'), []);
  assert.deepEqual(D.sanitizeDrawings({ a: 1 }), []);
  const out = D.sanitizeDrawings([
    null, 5, 'str', [], {},
    { type: 'trend', a: { t: NaN, p: 1 }, b: { t: 1, p: 1 } },
    { type: 'hline', p: Infinity },
    { type: 'hline', p: '100' },
    { type: 'text', a: { t: 1, p: 1 }, text: '   ' },
    { type: 'text', a: { t: 1, p: 1 }, text: 42 },
    { type: '<script>', a: { t: 1, p: 1 }, b: { t: 1, p: 1 } },
  ]);
  assert.deepEqual(out, []);
});
t('sanitize: bad colour is replaced, never passed through', () => {
  const out = D.sanitizeDrawings([{ type: 'hline', p: 1, color: 'red; background:url(x)' }]);
  assert.equal(out[0].color, D.PALETTE[0]);
});
t('sanitize: caps count and text length', () => {
  const many = Array.from({ length: 500 }, (_, i) => ({ type: 'hline', p: i }));
  assert.equal(D.sanitizeDrawings(many).length, D.MAX_DRAWINGS);
  const long = D.sanitizeDrawings([{ type: 'text', a: { t: 1, p: 1 }, text: 'x'.repeat(5000) }]);
  assert.equal(long[0].text.length, D.MAX_TEXT);
});
t('storage: no window (SSR) never throws; load returns [] and save is a no-op', () => {
  assert.deepEqual(D.loadDrawings('BTC'), []);
  D.saveDrawings('BTC', [{ id: 'x' }]);
});
t('storage: round-trip + corrupted JSON + throwing storage are all survivable', () => {
  const mem = {};
  globalThis.window = { localStorage: {
    getItem: k => (k in mem ? mem[k] : null),
    setItem: (k, v) => { mem[k] = v; },
  } };
  const list = [{ id: 'z', type: 'hline', color: '#F0B90B', p: 123.45 }];
  D.saveDrawings('btc', list);
  assert.deepEqual(D.loadDrawings('BTC'), list);       // key is case-insensitive
  mem['snipex_drawings_v1_ETH'] = '{not json';
  assert.deepEqual(D.loadDrawings('ETH'), []);
  globalThis.window = { localStorage: { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('quota'); } } };
  assert.deepEqual(D.loadDrawings('BTC'), []);
  D.saveDrawings('BTC', list);
  delete globalThis.window;
});
t('fmtPrice: sensible digits at different magnitudes', () => {
  assert.equal(D.fmtPrice(84025.456), '84,025.46');
  assert.equal(D.fmtPrice(0.5123456789), '0.512346');
  assert.equal(D.fmtPrice(NaN), '');
});

console.log(`\n${passed} tests passed`);
