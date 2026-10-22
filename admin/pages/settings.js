import { useState, useEffect } from 'react';
import Head from 'next/head';

const SETTINGS = [
  { key:'spread_percent', label:'Spread % (crypto & stocks)', desc:'Buy/sell price difference. Default: 0.3', type:'number', default:0.3 },
  { key:'gold_spread_usd', label:'Gold spread (USD)', desc:'Full gap between the gold Buy and Sell price, in dollars, whatever the gold price. 0.18 = Buy $0.09 above spot, Sell $0.09 below; a new 0.01-lot trade starts at -$0.18. Max 5. Default: 0.18', type:'number', default:0.18 },
  { key:'lot_spread_percent', label:'Spread % (silver & forex)', desc:'Added on each side of the price, so the Buy-Sell gap is twice this. At 0.01: EUR/USD about 2.2 pips, silver about $0.01. Max 0.05. Gold has its own spread above. Default: 0.01', type:'number', default:0.01 },
  { key:'max_leverage', label:'Max Leverage', desc:'Leverage cap. 1 = DISABLED (spot only) — the launch default. Raising it re-enables leverage platform-wide; the trade UI has no leverage selector.', type:'number', default:1 },
  { key:'bot_position_size_percent', label:'Bot Position Size %', desc:'% of a subscriber\'s balance the auto-trading bot risks per trade. Default: 10', type:'number', default:10 },
  { key:'bot_confidence_threshold', label:'Bot Confidence Threshold', desc:'Minimum signal confidence (0-1) required before the bot acts. Default: 0.6', type:'number', default:0.6 },
  { key:'ai_subscription_price_usdt', label:'AlgoBot Subscription Price (USDT/month)', desc:'What subscribers pay for AlgoBot signal access + auto-trading. Default: 100', type:'number', default:100 },
  { key:'referral_commission_percent', label:'Referral Commission (%)', desc:'Share of real platform revenue (trading P&L + fees + subscriptions) paid to whoever referred a user, calculated daily. Default: 40', type:'number', default:40 },
  { key:'overnight_fee_percent', label:'Overnight Fee %', desc:'Charged per night on open positions. Default: 0.05', type:'number', default:0.05 },
  { key:'withdrawal_fee_usdt', label:'Withdrawal Fee (USDT)', desc:'Flat fee per withdrawal. Default: 1', type:'number', default:1 },
  { key:'min_trade_usdt', label:'Min Trade (USDT)', desc:'Minimum trade size. Default: 10', type:'number', default:10 },
  { key:'max_trade_usdt', label:'Max Trade (USDT)', desc:'Maximum trade size per order. Default: 50000', type:'number', default:50000 },
  { key:'max_trades_per_day', label:'Max Trades / Day', desc:'How many trades a user can open per UTC day. 0 = unlimited. Default: 10', type:'number', default:10 },
  { key:'maintenance_mode', label:'Maintenance Mode', desc:'Shuts down platform for all users', type:'bool', default:false },
];

export default function Settings() {
  const [values, setValues] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    fetch('/api/settings').then(r => r.json()).then(d => { setValues(d); setLoading(false); }).catch(() => setLoading(false));
  }, []);

  const save = async (key, value) => {
    setSaving(key);
    const res = await fetch('/api/settings', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ key, value }) });
    const d = await res.json();
    if (d.success) setValues(prev => ({ ...prev, [key]: value }));
    setMsg(d.success ? `✓ ${key} updated` : `Error: ${d.error}`);
    setSaving('');
    setTimeout(() => setMsg(''), 3000);
  };

  return (
    <>
      <Head><title>Settings | Bitget FX Markets Admin</title></Head>
      <div className="page-title">Platform Settings</div>

      {msg && <div style={{ background: msg.startsWith('Error')?'rgba(255,80,80,0.06)':'rgba(0,212,170,0.06)', border:`1px solid ${msg.startsWith('Error')?'rgba(255,80,80,0.2)':'rgba(0,212,170,0.2)'}`, borderRadius:8, padding:'.65rem 1rem', marginBottom:'1rem', fontSize:'.82rem', color: msg.startsWith('Error')?'#ff5050':'#00D4AA' }}>{msg}</div>}

      <div style={{ display:'flex', flexDirection:'column', gap:'.75rem', maxWidth:640 }}>
        {SETTINGS.map(s => {
          const currentVal = values[s.key] !== undefined ? values[s.key] : s.default;
          return (
            <div className="card" key={s.key} style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:'1rem', flexWrap:'wrap' }}>
              <div style={{ flex:1 }}>
                <div style={{ fontWeight:600, fontSize:'.9rem', marginBottom:'.2rem' }}>{s.label}</div>
                <div style={{ fontSize:'.75rem', color:'rgba(255,255,255,0.4)' }}>{s.desc}</div>
                <div style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.25)', marginTop:'.2rem' }}>Current: <strong style={{ color:'rgba(255,255,255,0.5)' }}>{String(currentVal)}</strong></div>
              </div>
              {s.type === 'bool' ? (
                <div style={{ display:'flex', alignItems:'center', gap:'.75rem' }}>
                  <span style={{ fontSize:'.82rem', color: currentVal ? '#ff5050' : '#00D4AA' }}>{currentVal ? 'ON' : 'OFF'}</span>
                  <button
                    className={`btn ${currentVal ? 'btn-success' : 'btn-danger'}`}
                    onClick={() => save(s.key, !currentVal)}
                    disabled={saving === s.key}>
                    {saving === s.key ? '...' : currentVal ? 'Turn OFF' : 'Turn ON'}
                  </button>
                </div>
              ) : (
                <div style={{ display:'flex', gap:'.5rem', alignItems:'center' }}>
                  <input className="input" type="number" defaultValue={currentVal} style={{ width:120 }}
                    onKeyDown={e => { if (e.key === 'Enter') save(s.key, parseFloat(e.target.value)); }}
                    id={`setting-${s.key}`} />
                  <button className="btn btn-primary"
                    onClick={() => { const el = document.getElementById(`setting-${s.key}`); save(s.key, parseFloat(el.value)); }}
                    disabled={saving === s.key}>
                    {saving === s.key ? '...' : 'Save'}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
