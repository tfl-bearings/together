import { useState, useEffect, useRef, useCallback } from 'react';
import {
  PALETTE, MAX_DRAWINGS, MAX_TEXT, newId, timeToLogical, logicalToTime,
  hitTest, loadDrawings, saveDrawings,
} from '../lib/chartDrawings';
import { renderDrawing, plotSize } from '../lib/chartRender';

// ---------------------------------------------------------------------------
// Drawing tools for the trade chart. Self-contained on purpose: all styling
// lives in this file (no global CSS changes) and all state lives in the
// useDrawings() hook, so the host page only wires three components together.
// ---------------------------------------------------------------------------

const CSS = `
.cd-wrap { display:flex; align-items:stretch; }
.cd-area { position:relative; flex:1; min-width:0; }
.cd-toolbar { display:flex; flex-direction:column; align-items:center; gap:1px; padding:4px; border-right:1px solid var(--border); flex-shrink:0; overflow:hidden; }
.cd-btn { width:28px; height:28px; display:flex; align-items:center; justify-content:center; border-radius:7px; border:1px solid transparent; background:transparent; color:var(--text2); cursor:pointer; padding:0; flex-shrink:0; -webkit-tap-highlight-color:transparent; }
.cd-btn:hover:not(:disabled) { background:var(--surface); color:var(--text); }
.cd-btn.active { background:var(--accent-bg); border-color:var(--border-strong); color:var(--accent); }
.cd-btn:disabled { opacity:.35; cursor:default; }
.cd-sep { width:18px; height:1px; background:var(--border); margin:4px 0; flex-shrink:0; }
.cd-swatch { width:14px; height:14px; border-radius:50%; box-shadow:0 0 0 1px var(--border-strong); display:block; }
@media (max-width: 768px) {
  .cd-wrap { flex-direction:column; }
  .cd-toolbar { flex-direction:row; border-right:none; border-bottom:1px solid var(--border); overflow-x:auto; overflow-y:hidden; padding:4px 8px; gap:2px; scrollbar-width:none; }
  .cd-toolbar::-webkit-scrollbar { display:none; }
  .cd-btn { width:40px; height:40px; }
  .cd-sep { width:1px; height:20px; margin:0 4px; }
}
`;

export function ChartToolsStyles() {
  return <style>{CSS}</style>;
}

// ---- state -----------------------------------------------------------------

export function useDrawings(symbol) {
  // Keyed by symbol so a stale list from the previous asset can never paint
  // (or be saved) onto the new one for a frame while switching.
  const [store, setStore] = useState({ sym: null, list: [] });
  useEffect(() => { setStore({ sym: symbol, list: loadDrawings(symbol) }); }, [symbol]);
  const drawings = store.sym === symbol ? store.list : [];

  const update = useCallback((fn) => {
    setStore(prev => {
      const base = prev.sym === symbol ? prev.list : [];
      const next = fn(base);
      saveDrawings(symbol, next);
      return { sym: symbol, list: next };
    });
  }, [symbol]);

  const add = useCallback(d => update(prev => [...prev, d].slice(-MAX_DRAWINGS)), [update]);
  const remove = useCallback(id => update(prev => prev.filter(d => d.id !== id)), [update]);
  const undo = useCallback(() => update(prev => prev.slice(0, -1)), [update]);
  const clear = useCallback(() => update(() => []), [update]);
  return { drawings, add, remove, undo, clear };
}

// ---- toolbar ---------------------------------------------------------------

const ICON_PATHS = {
  cursor: <path d="M5 3.2l10.2 5.4-4.6 1.4-2 4.8z" fill="currentColor" stroke="none" />,
  trend: <><circle cx="4.5" cy="15" r="1.7" /><circle cx="15.5" cy="5" r="1.7" /><path d="M5.8 13.8L14.2 6.2" /></>,
  hline: <><path d="M2.5 10h15" /><circle cx="10" cy="10" r="1.7" /></>,
  rect: <rect x="3.5" y="5.5" width="13" height="9" rx="1" />,
  fib: <><path d="M3 4.5h14M3 8.5h14M3 12h14M3 15.5h14" /><path d="M5 15.5L15 4.5" strokeDasharray="1.6 1.6" /></>,
  text: <path d="M4.5 5.5h11M10 5.5v10M7.8 15.5h4.4" />,
  eraser: <><path d="M4.2 12.8l6.4-6.9a1.6 1.6 0 012.2-.1l2.6 2.4a1.6 1.6 0 01.1 2.2L10.8 16H7z" /><path d="M7.6 11.2l4.6 4.2M7 16h9" /></>,
  undo: <><path d="M7.2 4.8L3.6 8.4l3.6 3.6" /><path d="M4 8.4h8a3.8 3.8 0 010 7.6H9" /></>,
  trash: <path d="M4.5 6h11M8 6V4h4v2M6 6l.7 10h6.6L14 6" />,
};

function Icon({ name }) {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICON_PATHS[name]}
    </svg>
  );
}

const TOOL_ITEMS = [
  ['cursor', 'Cursor: pan and zoom the chart'],
  ['trend', 'Trend line: drag from start to end'],
  ['hline', 'Horizontal line: tap a price level'],
  ['rect', 'Rectangle: drag corner to corner'],
  ['fib', 'Fib retracement: drag along a move'],
  ['text', 'Text note: tap where to place it'],
  ['eraser', 'Eraser: tap a drawing to delete it'],
];

export function DrawingToolbar({ tool, setTool, color, setColor, count, onUndo, onClear }) {
  const nextColor = () => setColor(PALETTE[(PALETTE.indexOf(color) + 1) % PALETTE.length]);
  return (
    <div className="cd-toolbar" role="toolbar" aria-label="Chart drawing tools">
      {TOOL_ITEMS.map(([id, label]) => (
        <button key={id} type="button" className={`cd-btn${tool === id ? ' active' : ''}`}
          title={label} aria-label={label} aria-pressed={tool === id} onClick={() => setTool(id)}>
          <Icon name={id} />
        </button>
      ))}
      <span className="cd-sep" />
      <button type="button" className="cd-btn" title="Drawing colour: tap to change" aria-label="Change drawing colour" onClick={nextColor}>
        <span className="cd-swatch" style={{ background: color }} />
      </button>
      <button type="button" className="cd-btn" title="Undo last drawing" aria-label="Undo last drawing" disabled={!count} onClick={onUndo}>
        <Icon name="undo" />
      </button>
      <button type="button" className="cd-btn" title="Delete all drawings" aria-label="Delete all drawings" disabled={!count}
        onClick={() => { if (window.confirm('Delete all drawings on this chart?')) onClear(); }}>
        <Icon name="trash" />
      </button>
    </div>
  );
}

// ---- overlay canvas --------------------------------------------------------
// Sits exactly on top of the chart. It only captures pointer events while a
// drawing tool is selected; with the cursor tool it is click-through, so the
// chart's own pan/zoom/crosshair behave exactly as before. A requestAnimationFrame
// loop repaints so drawings track every pan, zoom, autoscale and live tick
// (lightweight-charts has no event for price-axis rescaling). The loop does
// nothing when there is nothing to draw.

export function DrawingCanvas({ chartRef, seriesRef, timesRef, intervalSec, drawings, tool, color, onAdd, onRemove, onToolDone }) {
  const boxRef = useRef(null);
  const canvasRef = useRef(null);
  const draftRef = useRef(null);
  const dirtyRef = useRef(false);
  const plotRef = useRef({ w: 1, h: 1 });
  const live = useRef({});
  live.current = { drawings, tool, color, intervalSec, onAdd, onRemove, onToolDone };

  const geoRef = useRef(null);
  if (!geoRef.current) {
    geoRef.current = {
      priceToY(p) {
        const s = seriesRef.current;
        if (!s) return null;
        const y = s.priceToCoordinate(p);
        return y == null ? null : y;
      },
      toXY(t, p) {
        const c = chartRef.current;
        const s = seriesRef.current;
        if (!c || !s) return null;
        const l = timeToLogical(timesRef.current, live.current.intervalSec, t);
        if (l == null) return null;
        const x = c.timeScale().logicalToCoordinate(l);
        const y = s.priceToCoordinate(p);
        return x == null || y == null ? null : { x, y };
      },
      fromXY(x, y) {
        const c = chartRef.current;
        const s = seriesRef.current;
        if (!c || !s) return null;
        const l = c.timeScale().coordinateToLogical(x);
        const p = s.coordinateToPrice(y);
        if (l == null || p == null) return null;
        const t = logicalToTime(timesRef.current, live.current.intervalSec, l);
        return t == null ? null : { t, p };
      },
    };
  }
  const geo = geoRef.current;

  useEffect(() => {
    const box = boxRef.current;
    const canvas = canvasRef.current;
    if (!box || !canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    const size = { w: 1, h: 1, dpr: 1 };

    const resize = () => {
      const r = box.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const w = Math.max(1, Math.floor(r.width));
      const h = Math.max(1, Math.floor(r.height));
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
      }
      size.w = w; size.h = h; size.dpr = dpr;
    };
    resize();
    let ro = null;
    if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(resize); ro.observe(box); }
    else window.addEventListener('resize', resize);

    let raf = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const chart = chartRef.current;
      const list = live.current.drawings;
      const draft = draftRef.current;
      ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0);
      if (!chart || (!list.length && !draft)) {
        if (dirtyRef.current) { ctx.clearRect(0, 0, size.w, size.h); dirtyRef.current = false; }
        return;
      }
      dirtyRef.current = true;
      ctx.clearRect(0, 0, size.w, size.h);
      const plot = plotSize(chart, size.w, size.h);
      plotRef.current = plot;
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, plot.w, plot.h); ctx.clip();
      try {
        for (const d of list) renderDrawing(ctx, d, geo, plot);
        if (draft) renderDrawing(ctx, draft, geo, plot, true);
      } catch (_) { /* a bad drawing must never break the chart */ }
      ctx.restore();
    };
    raf = requestAnimationFrame(frame);

    const onKey = (e) => {
      if (e.key === 'Escape') { draftRef.current = null; live.current.onToolDone(); }
    };
    window.addEventListener('keydown', onKey);

    return () => {
      cancelAnimationFrame(raf);
      if (ro) ro.disconnect(); else window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', onKey);
    };
  }, [geo, chartRef]);

  const local = (e) => {
    const r = boxRef.current.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onPointerDown = (e) => {
    const L = live.current;
    if (L.tool === 'cursor') return;
    if (e.button != null && e.button !== 0) return;
    e.preventDefault();
    const pt = local(e);

    if (L.tool === 'eraser') {
      for (let i = L.drawings.length - 1; i >= 0; i--) {
        if (hitTest(L.drawings[i], geo, pt.x, pt.y, plotRef.current.w)) { L.onRemove(L.drawings[i].id); break; }
      }
      return;
    }

    const pos = geo.fromXY(pt.x, pt.y);
    if (!pos) return;

    if (L.tool === 'hline') {
      L.onAdd({ id: newId(), type: 'hline', color: L.color, p: pos.p });
      L.onToolDone();
      return;
    }
    if (L.tool === 'text') {
      const raw = window.prompt(`Text note (max ${MAX_TEXT} characters)`);
      const text = raw ? raw.trim().slice(0, MAX_TEXT) : '';
      if (text) L.onAdd({ id: newId(), type: 'text', color: L.color, a: pos, text });
      L.onToolDone();
      return;
    }
    // two-point shapes: trend, rect, fib
    draftRef.current = { id: newId(), type: L.tool, color: L.color, a: pos, b: pos, x0: pt.x, y0: pt.y, moved: 0 };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* not critical */ }
  };

  const onPointerMove = (e) => {
    const d = draftRef.current;
    if (!d) return;
    const pt = local(e);
    const pos = geo.fromXY(pt.x, pt.y);
    if (pos) d.b = pos;
    d.moved = Math.hypot(pt.x - d.x0, pt.y - d.y0);
  };

  const onPointerUp = () => {
    const d = draftRef.current;
    if (!d) return;
    draftRef.current = null;
    // A tap with no drag isn't a shape: ignore it and keep the tool armed.
    if (d.moved >= 6) {
      const { x0, y0, moved, ...clean } = d;
      live.current.onAdd(clean);
      live.current.onToolDone();
    }
  };

  const onPointerCancel = () => { draftRef.current = null; };

  const active = tool !== 'cursor';
  return (
    <div ref={boxRef}
      style={{
        position: 'absolute', inset: 0, zIndex: 5,
        pointerEvents: active ? 'auto' : 'none',
        touchAction: active ? 'none' : 'auto',
        cursor: tool === 'eraser' ? 'pointer' : active ? 'crosshair' : 'default',
      }}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove}
      onPointerUp={onPointerUp} onPointerCancel={onPointerCancel}>
      <canvas ref={canvasRef} style={{ display: 'block', pointerEvents: 'none' }} />
    </div>
  );
}
