import { useState, useEffect } from 'react';
import Head from 'next/head';

// Keep in sync with otc/lib/prices.js ASSETS keys
const SYMBOLS = ['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'GOLD', 'SILVER', 'AAPL', 'TSLA', 'AMZN', 'NVDA', 'EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD', 'USDCAD', 'USDCHF'];

export default function RiskControls() {
  const [settings, setSettings] = useState({});
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');

  const fetchAll = async () => {
    const [s, o] = await Promise.all([
      fetch('/api/settings').then(r => r.json()),
      fetch('/api/overview').then(r => r.json()),
    ]);
    setSettings(s);
    setOverview(o);
    setLoading(false);
  };

  useEffect(() => { fetchAll(); const i = setInterval(fetchAll, 15000); return () => clearInterval(i); }, []);

  const saveSetting = async (key, value) => {
    setBusy(key);
    const res = await fetch('/api/settings', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ key, value }) });
    const d = await res.json();
    setMsg(d.success ? `✓ ${key} updated` : `Error: ${d.error}`);
    await fetchAll();
    setBusy('');
    setTimeout(() => setMsg(''), 3000);
  };

  const toggleSymbolHalt = (sym) => {
    const current = Array.isArray(settings.halted_symbols) ? settings.halted_symbols : [];
    const next = current.includes(sym) ? current.filter(s => s !== sym) : [...current, sym];
    saveSetting('halted_symbols', next);
  };

  const emergencyCloseAll = async (symbol) => {
    const label = symbol ? `all open ${symbol} trades` : 'ALL open trades platform-wide';
    const typed = prompt(`This will force-close ${label} at entry price (no P&L) and return margin to users.\n\nType CONFIRM to proceed.`);
    if (typed !== 'CONFIRM') return;
    setBusy('closeall');
    const res = await fetch('/api/trades', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ action:'force_close_all', ...(symbol ? { symbol } : {}) }) });
    const d = await res.json();
    setMsg(d.success ? `✓ Force-closed ${d.closedCount} trade(s)` : `Error: ${d.error}`);
    await fetchAll();
    setBusy('');
    setTimeout(() => setMsg(''), 5000);
  };

  const tradingHalted = !!settings.trading_halted;
  const maintenanceMode = !!settings.maintenance_mode;
  const haltedSymbols = Array.isArray(settings.halted_symbols) ? settings.halted_symbols : [];
  const minBuffer = settings.min_buffer_percent ?? '';

  const pool = overview?.totalUserBalances || 0;
  const exposure = overview?.totalExposure || 0;
  const bufferPct = pool > 0 ? ((pool - exposure) / pool) * 100 : 100;

  return (
    <>
      <Head><title>Risk Controls | Bitget FX Markets Admin</title></Head>
      <div className="page-title">Risk Controls</div>
      <p style={{ color:'rgba(255,255,255,0.45)', fontSize:'.85rem', marginBottom:'1.5rem', maxWidth:640 }}>
        These controls affect NEW trade openings only. Users can always close existing positions, even during a halt — that lets people reduce their own risk instead of being trapped.
      </p>

      {msg && <div style={{ background: msg.startsWith('Error')?'rgba(255,80,80,0.06)':'rgba(0,212,170,0.06)', border:`1px solid ${msg.startsWith('Error')?'rgba(255,80,80,0.2)':'rgba(0,212,170,0.2)'}`, borderRadius:8, padding:'.65rem 1rem', marginBottom:'1rem', fontSize:'.82rem', color: msg.startsWith('Error')?'#ff5050':'#00D4AA' }}>{msg}</div>}

      {/* Current buffer status */}
      <div className="card" style={{ marginBottom:'1.5rem' }}>
        <div style={{ fontWeight:600, marginBottom:'.5rem' }}>Current Safety Buffer</div>
        <div style={{ fontSize:'1.6rem', fontWeight:800, color: bufferPct < 10 ? '#ff5050' : bufferPct < 30 ? '#ffaa00' : '#00D4AA' }}>
          {loading ? '...' : `${bufferPct.toFixed(1)}%`}
        </div>
        <div style={{ fontSize:'.78rem', color:'rgba(255,255,255,0.4)' }}>Pool ${pool.toFixed(2)} · Exposure ${exposure.toFixed(2)}</div>
      </div>

      {/* Global halts */}
      <div className="card" style={{ marginBottom:'1rem' }}>
        <div style={{ fontWeight:700, marginBottom:'1rem' }}>Global Controls</div>

        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'.75rem 0', borderBottom:'1px solid rgba(255,255,255,0.06)' }}>
          <div>
            <div style={{ fontWeight:600, fontSize:'.9rem' }}>Halt New Trades</div>
            <div style={{ fontSize:'.75rem', color:'rgba(255,255,255,0.4)' }}>Blocks opening new positions. Deposits, withdrawals, and closing existing trades still work.</div>
          </div>
          <button className={`btn ${tradingHalted ? 'btn-success' : 'btn-danger'}`} disabled={busy==='trading_halted'}
            onClick={() => saveSetting('trading_halted', !tradingHalted)}>
            {busy==='trading_halted' ? '...' : tradingHalted ? 'Resume Trading' : 'Halt New Trades'}
          </button>
        </div>

        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'.75rem 0' }}>
          <div>
            <div style={{ fontWeight:600, fontSize:'.9rem' }}>Full Maintenance Mode</div>
            <div style={{ fontSize:'.75rem', color:'rgba(255,255,255,0.4)' }}>Locks down the entire platform for all users, including new trades.</div>
          </div>
          <button className={`btn ${maintenanceMode ? 'btn-success' : 'btn-danger'}`} disabled={busy==='maintenance_mode'}
            onClick={() => saveSetting('maintenance_mode', !maintenanceMode)}>
            {busy==='maintenance_mode' ? '...' : maintenanceMode ? 'Exit Maintenance' : 'Enter Maintenance Mode'}
          </button>
        </div>
      </div>

      {/* Auto-halt threshold */}
      <div className="card" style={{ marginBottom:'1rem' }}>
        <div style={{ fontWeight:700, marginBottom:'.5rem' }}>Auto-Halt on Low Buffer</div>
        <div style={{ fontSize:'.78rem', color:'rgba(255,255,255,0.4)', marginBottom:'.75rem' }}>
          If a new trade would push the safety buffer below this percentage, it's rejected automatically — no need for you to catch it in real time. Leave blank to disable.
        </div>
        <div style={{ display:'flex', gap:'.5rem', alignItems:'center' }}>
          <input className="input" type="number" placeholder="e.g. 15" defaultValue={minBuffer} style={{ width:120 }}
            id="min-buffer-input"
            onKeyDown={e => { if (e.key === 'Enter') { const v = e.target.value; saveSetting('min_buffer_percent', v === '' ? null : parseFloat(v)); } }} />
          <span style={{ fontSize:'.85rem', color:'rgba(255,255,255,0.4)' }}>%</span>
          <button className="btn btn-primary" disabled={busy==='min_buffer_percent'}
            onClick={() => { const v = document.getElementById('min-buffer-input').value; saveSetting('min_buffer_percent', v === '' ? null : parseFloat(v)); }}>
            {busy==='min_buffer_percent' ? '...' : 'Save'}
          </button>
        </div>
      </div>

      {/* Position risk limits */}
      <div className="card" style={{ marginBottom:'1rem' }}>
        <div style={{ fontWeight:700, marginBottom:'.5rem' }}>Position Risk Limits</div>
        <div style={{ fontSize:'.78rem', color:'rgba(255,255,255,0.4)', marginBottom:'.85rem' }}>
          Stop-out (Exness-style): when an account's margin level (equity ÷ used margin) falls to this %, its most-losing position is closed, repeatedly, until the level is back above it. Exposure caps limit total open position size (USD notional) per asset (platform-wide) and per user; set 0 to disable a cap.
        </div>
        <div style={{ display:'grid', gap:'.85rem', maxWidth:460 }}>
          {[
            { key:'stop_out_level_percent', label:'Stop-out level (margin level %)', def:50 },
            { key:'max_symbol_exposure_usdt', label:'Max exposure per asset (USDT, 0 = off)', def:0 },
            { key:'max_user_exposure_usdt', label:'Max exposure per user (USDT, 0 = off)', def:0 },
          ].map(f => (
            <div key={f.key} style={{ display:'flex', gap:'.5rem', alignItems:'center' }}>
              <div style={{ flex:1 }}>
                <div style={{ fontSize:'.85rem' }}>{f.label}</div>
                <div style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.3)' }}>Current: <strong style={{ color:'rgba(255,255,255,0.5)' }}>{settings[f.key] ?? f.def}</strong></div>
              </div>
              <input className="input" type="number" defaultValue={settings[f.key] ?? f.def} id={`risk-${f.key}`} style={{ width:120 }}
                onKeyDown={e => { if (e.key === 'Enter') saveSetting(f.key, parseFloat(e.target.value)); }} />
              <button className="btn btn-primary" disabled={busy===f.key}
                onClick={() => { const v = document.getElementById(`risk-${f.key}`).value; saveSetting(f.key, parseFloat(v)); }}>
                {busy===f.key ? '...' : 'Save'}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Per-symbol halts */}
      <div className="card" style={{ marginBottom:'1rem' }}>
        <div style={{ fontWeight:700, marginBottom:'.75rem' }}>Per-Asset Halt</div>
        <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(110px, 1fr))', gap:'.5rem' }}>
          {SYMBOLS.map(sym => {
            const halted = haltedSymbols.includes(sym);
            return (
              <button key={sym}
                onClick={() => toggleSymbolHalt(sym)}
                disabled={busy==='halted_symbols'}
                className="btn"
                style={{
                  background: halted ? 'rgba(255,80,80,0.12)' : 'rgba(255,255,255,0.04)',
                  border: `1px solid ${halted ? 'rgba(255,80,80,0.4)' : 'rgba(255,255,255,0.1)'}`,
                  color: halted ? '#ff5050' : '#fff',
                }}>
                {sym} {halted ? '(Halted)' : ''}
              </button>
            );
          })}
        </div>
      </div>

      {/* Emergency close */}
      <div className="card" style={{ borderColor:'rgba(255,80,80,0.3)', background:'rgba(255,80,80,0.03)' }}>
        <div style={{ fontWeight:700, marginBottom:'.5rem', color:'#ff5050' }}>🚨 Emergency: Force Close Trades</div>
        <div style={{ fontSize:'.78rem', color:'rgba(255,255,255,0.5)', marginBottom:'1rem' }}>
          Closes at entry price — no P&L either way, margin returned to users. Requires typed confirmation. Use this if something is badly wrong and you need to stop bleeding immediately.
        </div>
        <div style={{ display:'flex', gap:'.75rem', flexWrap:'wrap' }}>
          <button className="btn btn-danger" disabled={busy==='closeall'} onClick={() => emergencyCloseAll(null)}>
            Force Close ALL Open Trades
          </button>
        </div>
      </div>
    </>
  );
}
