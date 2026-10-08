// Canvas painting for chart drawings. React-free so it can be tested against a
// mock 2D context. `geo` is { toXY(t,p), priceToY(p) } from the live chart.
import { fibPrices, fmtPrice } from './chartDrawings';

const MONO = '600 11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const SANS = '600 12px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
const INK = '#0A0D14';

export function hexToRgba(hex, a) {
  const m = /^#([0-9a-fA-F]{6})$/.exec(hex);
  if (!m) return `rgba(240,185,11,${a})`;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function dot(ctx, p) {
  ctx.beginPath();
  ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2);
  ctx.fill();
}

function tag(ctx, text, x, y, color, align) {
  ctx.font = MONO;
  const w = ctx.measureText(text).width + 10;
  const h = 18;
  const left = align === 'right' ? x - w : x;
  ctx.save();
  ctx.globalAlpha = 0.92;
  ctx.fillStyle = color;
  ctx.fillRect(left, y - h / 2, w, h);
  ctx.globalAlpha = 1;
  ctx.fillStyle = INK;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, left + 5, y);
  ctx.restore();
}

export function renderDrawing(ctx, d, geo, plot, isDraft = false) {
  ctx.save();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = d.color;
  ctx.fillStyle = d.color;
  ctx.setLineDash([]);
  if (isDraft) ctx.globalAlpha = 0.8;

  switch (d.type) {
    case 'trend': {
      const a = geo.toXY(d.a.t, d.a.p);
      const b = geo.toXY(d.b.t, d.b.p);
      if (!a || !b) break;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      dot(ctx, a); dot(ctx, b);
      break;
    }
    case 'hline': {
      const y = geo.priceToY(d.p);
      if (y == null) break;
      ctx.setLineDash([7, 4]);
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(plot.w, y); ctx.stroke();
      ctx.setLineDash([]);
      tag(ctx, fmtPrice(d.p), plot.w - 4, y, d.color, 'right');
      break;
    }
    case 'rect': {
      const a = geo.toXY(d.a.t, d.a.p);
      const b = geo.toXY(d.b.t, d.b.p);
      if (!a || !b) break;
      const x = Math.min(a.x, b.x);
      const y = Math.min(a.y, b.y);
      const w = Math.abs(a.x - b.x);
      const h = Math.abs(a.y - b.y);
      ctx.fillStyle = hexToRgba(d.color, 0.14);
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);
      break;
    }
    case 'fib': {
      const a = geo.toXY(d.a.t, d.a.p);
      const b = geo.toXY(d.b.t, d.b.p);
      if (!a || !b) break;
      const x1 = Math.min(a.x, b.x);
      const x2 = Math.max(a.x, b.x);
      ctx.save();
      ctx.globalAlpha *= 0.55;
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.restore();
      for (const { level, price } of fibPrices(d.a, d.b)) {
        const y = geo.priceToY(price);
        if (y == null) continue;
        ctx.save();
        ctx.lineWidth = level === 0 || level === 1 ? 1.6 : 1;
        ctx.globalAlpha *= level === 0 || level === 1 ? 1 : 0.8;
        ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(Math.max(x2, x1 + 1), y); ctx.stroke();
        ctx.restore();
        ctx.save();
        ctx.font = MONO;
        ctx.textBaseline = 'bottom';
        ctx.textAlign = 'left';
        ctx.fillText(`${level} (${fmtPrice(price)})`, x1 + 4, y - 3);
        ctx.restore();
      }
      break;
    }
    case 'text': {
      const q = geo.toXY(d.a.t, d.a.p);
      if (!q) break;
      ctx.font = SANS;
      const w = ctx.measureText(d.text).width + 12;
      ctx.save();
      ctx.globalAlpha = 0.92;
      ctx.fillRect(q.x, q.y - 11, w, 22);
      ctx.globalAlpha = 1;
      ctx.fillStyle = INK;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText(d.text, q.x + 6, q.y);
      ctx.restore();
      break;
    }
    default:
      break;
  }
  ctx.restore();
}

// Plot area inside the chart canvas (excludes the price axis on the right and
// the time axis at the bottom), so drawings never paint over the axes.
export function plotSize(chart, w, h) {
  let pw = w - 58;
  let ph = h - 26;
  try {
    const ts = chart.timeScale();
    if (typeof ts.width === 'function') pw = ts.width();
    if (typeof ts.height === 'function') ph = h - ts.height();
  } catch (_) { /* older lightweight-charts: keep the fallbacks above */ }
  return { w: Math.max(1, Math.min(pw, w)), h: Math.max(1, Math.min(ph, h)) };
}
