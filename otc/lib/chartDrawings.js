// Pure helpers for the chart drawing tools (no React, no DOM except storage).
// Kept separate from the UI so the maths can be tested on its own.
//
// Drawings are stored in (time, price) space — NOT screen pixels — so they stay
// glued to the right candle when the user pans, zooms, resizes, or switches
// timeframe. Time is Unix seconds, matching lightweight-charts.

export const TOOLS = ['cursor', 'trend', 'hline', 'rect', 'fib', 'text', 'eraser'];
export const PALETTE = ['#F0B90B', '#00C2A8', '#5AA9E6', '#FF5470', '#C084FC', '#8A93A6'];
export const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
export const MAX_DRAWINGS = 60;
export const MAX_TEXT = 80;

const STEP_SECONDS = {
  '1m': 60, '3m': 180, '5m': 300, '15m': 900, '30m': 1800,
  '1h': 3600, '2h': 7200, '4h': 14400, '6h': 21600, '8h': 28800, '12h': 43200,
  '1d': 86400, '3d': 259200, '1w': 604800,
};
export function intervalToSeconds(interval) {
  return STEP_SECONDS[interval] || 900;
}

export function newId() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

// ---- time <-> logical bar index -------------------------------------------
// lightweight-charts positions things by "logical index" (bar 0, bar 1, ...,
// fractional in between, and beyond the last bar for the empty space on the
// right). Converting through the candle times lets drawings sit in the empty
// space to the right of the last candle, which timeToCoordinate() can't do.

export function timeToLogical(times, stepSec, t) {
  const n = times.length;
  if (!n) return null;
  const first = times[0];
  const last = times[n - 1];
  if (t >= last) return (n - 1) + (t - last) / stepSec;
  if (t <= first) return (t - first) / stepSec;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) lo = mid; else hi = mid;
  }
  const span = (times[hi] - times[lo]) || stepSec;
  return lo + (t - times[lo]) / span;
}

export function logicalToTime(times, stepSec, l) {
  const n = times.length;
  if (!n) return null;
  if (l >= n - 1) return times[n - 1] + (l - (n - 1)) * stepSec;
  if (l <= 0) return times[0] + l * stepSec;
  const i = Math.floor(l);
  const frac = l - i;
  return times[i] + frac * (times[i + 1] - times[i]);
}

// ---- geometry --------------------------------------------------------------

export function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

// Level 0 sits on the end point, level 1 on the start point — i.e. a
// retracement of the move a -> b.
export function fibPrices(a, b) {
  return FIB_LEVELS.map(level => ({ level, price: b.p + (a.p - b.p) * level }));
}

export function fmtPrice(p) {
  if (!Number.isFinite(p)) return '';
  const abs = Math.abs(p);
  const digits = abs >= 1000 ? 2 : abs >= 1 ? 4 : 6;
  return p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: digits });
}

export function textWidth(text) {
  return String(text).length * 7 + 14;
}

// geo = { toXY(t, p) -> {x,y}|null, priceToY(p) -> y|null }
export function hitTest(d, geo, px, py, plotW, tol = 9) {
  switch (d.type) {
    case 'hline': {
      const y = geo.priceToY(d.p);
      return y != null && Math.abs(py - y) <= tol;
    }
    case 'trend': {
      const a = geo.toXY(d.a.t, d.a.p);
      const b = geo.toXY(d.b.t, d.b.p);
      return !!(a && b) && distToSegment(px, py, a.x, a.y, b.x, b.y) <= tol;
    }
    case 'rect': {
      const a = geo.toXY(d.a.t, d.a.p);
      const b = geo.toXY(d.b.t, d.b.p);
      if (!a || !b) return false;
      return px >= Math.min(a.x, b.x) - tol && px <= Math.max(a.x, b.x) + tol &&
             py >= Math.min(a.y, b.y) - tol && py <= Math.max(a.y, b.y) + tol;
    }
    case 'fib': {
      const a = geo.toXY(d.a.t, d.a.p);
      const b = geo.toXY(d.b.t, d.b.p);
      if (!a || !b) return false;
      if (distToSegment(px, py, a.x, a.y, b.x, b.y) <= tol) return true;
      const x1 = Math.min(a.x, b.x) - tol;
      const x2 = Math.max(a.x, b.x) + tol;
      if (px < x1 || px > x2) return false;
      return fibPrices(d.a, d.b).some(({ price }) => {
        const y = geo.priceToY(price);
        return y != null && Math.abs(py - y) <= tol;
      });
    }
    case 'text': {
      const a = geo.toXY(d.a.t, d.a.p);
      if (!a) return false;
      return px >= a.x - 4 && px <= a.x + textWidth(d.text) && py >= a.y - 13 && py <= a.y + 13;
    }
    default:
      return false;
  }
}

// ---- persistence -----------------------------------------------------------
// localStorage is user-editable, so anything read back is validated before it
// is ever drawn. Text is only ever painted onto a canvas (never inserted as
// HTML), so it can't be used for script injection either way.

export function sanitizeDrawings(raw) {
  if (!Array.isArray(raw)) return [];
  const num = v => typeof v === 'number' && Number.isFinite(v);
  const pt = o => !!o && num(o.t) && num(o.p);
  const out = [];
  for (const d of raw.slice(0, MAX_DRAWINGS)) {
    if (!d || typeof d !== 'object') continue;
    const color = typeof d.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(d.color) ? d.color : PALETTE[0];
    const id = typeof d.id === 'string' && d.id ? d.id.slice(0, 40) : newId();
    if ((d.type === 'trend' || d.type === 'rect' || d.type === 'fib') && pt(d.a) && pt(d.b)) {
      out.push({ id, type: d.type, color, a: { t: d.a.t, p: d.a.p }, b: { t: d.b.t, p: d.b.p } });
    } else if (d.type === 'hline' && num(d.p)) {
      out.push({ id, type: 'hline', color, p: d.p });
    } else if (d.type === 'text' && pt(d.a) && typeof d.text === 'string' && d.text.trim()) {
      out.push({ id, type: 'text', color, a: { t: d.a.t, p: d.a.p }, text: d.text.trim().slice(0, MAX_TEXT) });
    }
  }
  return out;
}

const storageKey = symbol => `snipex_drawings_v1_${String(symbol).toUpperCase()}`;

export function loadDrawings(symbol) {
  try {
    if (typeof window === 'undefined') return [];
    const raw = window.localStorage.getItem(storageKey(symbol));
    return raw ? sanitizeDrawings(JSON.parse(raw)) : [];
  } catch (_) {
    return [];
  }
}

export function saveDrawings(symbol, list) {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(storageKey(symbol), JSON.stringify(list.slice(-MAX_DRAWINGS)));
  } catch (_) { /* storage full or blocked (private mode) — drawings just won't persist */ }
}
