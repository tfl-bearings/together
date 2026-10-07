import assert from 'node:assert/strict';
import { renderDrawing, plotSize, hexToRgba } from './chartRender.mjs';

// Mock 2D context: records every call, tracks save/restore balance
function mockCtx() {
  const calls = []; let depth = 0;
  const target = { calls, get depth() { return depth; } };
  return new Proxy(target, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'measureText') return s => ({ width: String(s).length * 6.5 });
      if (k === 'save') return () => { depth++; calls.push('save'); };
      if (k === 'restore') return () => { depth--; calls.push('restore'); };
      return (...a) => { calls.push([k, ...a]); };
    },
    set() { return true; },
  });
}
const geo = { toXY: (t, p) => ({ x: t, y: 1000 - p }), priceToY: p => 1000 - p };
const plot = { w: 800, h: 300 };
const names = c => c.calls.filter(x => Array.isArray(x)).map(x => x[0]);
let n = 0; const t = (name, fn) => { fn(); n++; console.log('  ok  ', name); };

t('trend: one line + two end dots, balanced save/restore', () => {
  const c = mockCtx(); renderDrawing(c, { type: 'trend', color: '#F0B90B', a: { t: 10, p: 500 }, b: { t: 200, p: 600 } }, geo, plot);
  assert.equal(names(c).filter(x => x === 'lineTo').length, 1);
  assert.equal(names(c).filter(x => x === 'arc').length, 2);
  assert.equal(c.depth, 0);
});
t('hline: spans the whole plot width and draws a price tag', () => {
  const c = mockCtx(); renderDrawing(c, { type: 'hline', color: '#00C2A8', p: 450 }, geo, plot);
  const lt = c.calls.find(x => Array.isArray(x) && x[0] === 'lineTo');
  assert.deepEqual(lt.slice(1), [800, 550]);
  assert.ok(c.calls.some(x => Array.isArray(x) && x[0] === 'fillText' && x[1] === '450.00'));
  assert.equal(c.depth, 0);
});
t('rect: fills and strokes using the normalised box (corners given in any order)', () => {
  const c = mockCtx(); renderDrawing(c, { type: 'rect', color: '#5AA9E6', a: { t: 300, p: 600 }, b: { t: 100, p: 500 } }, geo, plot);
  assert.deepEqual(c.calls.find(x => Array.isArray(x) && x[0] === 'fillRect').slice(1), [100, 400, 200, 100]);
  assert.ok(names(c).includes('strokeRect'));
});
t('fib: one line per level (7) with a label each, plus the connector', () => {
  const c = mockCtx(); renderDrawing(c, { type: 'fib', color: '#C084FC', a: { t: 0, p: 500 }, b: { t: 200, p: 600 } }, geo, plot);
  assert.equal(names(c).filter(x => x === 'stroke').length, 8);
  assert.equal(names(c).filter(x => x === 'fillText').length, 7);
  assert.equal(c.depth, 0);
});
t('text: draws the note', () => {
  const c = mockCtx(); renderDrawing(c, { type: 'text', color: '#FF5470', a: { t: 40, p: 500 }, text: 'resistance' }, geo, plot);
  assert.ok(c.calls.some(x => Array.isArray(x) && x[0] === 'fillText' && x[1] === 'resistance'));
});
t('off-screen points (null coordinates) paint nothing and never throw', () => {
  const dead = { toXY: () => null, priceToY: () => null };
  for (const type of ['trend', 'hline', 'rect', 'fib', 'text']) {
    const c = mockCtx();
    renderDrawing(c, { type, color: '#F0B90B', a: { t: 1, p: 1 }, b: { t: 2, p: 2 }, p: 1, text: 'x' }, dead, plot);
    assert.equal(c.depth, 0, type);
    assert.ok(!names(c).includes('stroke') && !names(c).includes('fillText'), type);
  }
});
t('unknown type and draft mode are safe', () => {
  const c = mockCtx(); renderDrawing(c, { type: 'zzz', color: '#F0B90B' }, geo, plot); assert.equal(c.depth, 0);
  const d = mockCtx(); renderDrawing(d, { type: 'hline', color: '#F0B90B', p: 1 }, geo, plot, true); assert.equal(d.depth, 0);
});
t('hexToRgba: valid, and a malicious colour string falls back safely', () => {
  assert.equal(hexToRgba('#FF0000', 0.5), 'rgba(255,0,0,0.5)');
  assert.ok(hexToRgba('red;}</style>', 0.5).startsWith('rgba(240,185,11'));
});
t('plotSize: uses the chart axes when available, falls back when not, never exceeds the canvas', () => {
  assert.deepEqual(plotSize({ timeScale: () => ({ width: () => 700, height: () => 28 }) }, 760, 328), { w: 700, h: 300 });
  assert.deepEqual(plotSize({ timeScale: () => ({}) }, 760, 328), { w: 702, h: 302 });
  assert.deepEqual(plotSize({ timeScale: () => { throw new Error('x'); } }, 760, 328), { w: 702, h: 302 });
  assert.deepEqual(plotSize({ timeScale: () => ({ width: () => 5000, height: () => 0 }) }, 760, 328), { w: 760, h: 328 });
});
console.log(`\n${n} render tests passed`);
