import { useEffect, useState } from 'react';

// Live numbers for the public pages. Everything shown comes from the same API
// the trading terminal uses, so the site never quotes a spread, fee or price
// that differs from what an order actually gets. While a value is still
// loading (or the API is down) pages show a placeholder, never a guess.

export function useTradingConfig() {
  const [cfg, setCfg] = useState(null);
  useEffect(() => {
    let alive = true;
    fetch('/api/trading-config')
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (alive && d && !d.error) setCfg(d); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  return cfg;
}

export function useLivePrices(intervalMs = 30000) {
  const [state, setState] = useState({ assets: null, updatedAt: null, failed: false });
  useEffect(() => {
    let alive = true;
    const load = () => fetch('/api/prices')
      .then(r => (r.ok ? r.json() : Promise.reject(new Error('prices'))))
      .then(d => { if (alive && d.assets) setState({ assets: d.assets, updatedAt: d.updatedAt || null, failed: false }); })
      .catch(() => { if (alive) setState(s => ({ ...s, failed: true })); });
    load();
    const iv = setInterval(load, intervalMs);
    return () => { alive = false; clearInterval(iv); };
  }, [intervalMs]);
  return state;
}

// The configured spread is per side; the gap between Buy and Sell is twice it.
export const spreadGap = perSide => +(perSide * 2).toFixed(4);

export const pct = v => `${+Number(v).toFixed(4)}%`;

export const usd = v => {
  const n = Number(v);
  const cents = Math.round(n * 100) % 100 !== 0;
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: 2 })}`;
};

// Inline live value: formatted when known, a quiet placeholder until then.
export function Val({ v, f = x => x }) {
  if (v === null || v === undefined || Number.isNaN(v)) return <span className="pub-pending" title="Loading">…</span>;
  return <>{f(v)}</>;
}
