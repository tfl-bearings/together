import { useState, useEffect } from 'react';
import Head from 'next/head';

export default function Liquidity() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetch_ = async () => {
      const res = await fetch('/api/overview');
      if (res.ok) setData(await res.json());
      setLoading(false);
    };
    fetch_();
    const i = setInterval(fetch_, 30000);
    return () => clearInterval(i);
  }, []);

  const pool = data?.totalUserBalances || 0;
  const exposure = data?.totalExposure || 0;
  const buffer = pool - exposure;
  const bufferPct = pool > 0 ? (buffer / pool) * 100 : 100;
  const exposurePct = pool > 0 ? (exposure / pool) * 100 : 0;
  const isHealthy = bufferPct > 30;
  const isWarning = bufferPct > 10 && bufferPct <= 30;
  const isDanger = bufferPct <= 10;

  return (
    <>
      <Head><title>Liquidity | Bitway FX Markets Admin</title></Head>
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:'1.5rem' }}>
        <div className="page-title" style={{ marginBottom:0 }}>Liquidity Manager</div>
        <div style={{ fontSize:'.75rem', color:'rgba(255,255,255,0.3)' }}>Auto-refreshes every 30s</div>
      </div>

      {/* Health indicator */}
      <div className="card" style={{ marginBottom:'1.5rem', borderColor: isDanger?'rgba(255,80,80,0.3)':isWarning?'rgba(255,170,0,0.3)':'rgba(0,212,170,0.15)', background: isDanger?'rgba(255,80,80,0.04)':isWarning?'rgba(255,170,0,0.04)':'rgba(0,212,170,0.03)' }}>
        <div style={{ display:'flex', alignItems:'center', gap:'1rem', flexWrap:'wrap' }}>
          <div style={{ fontSize:'2rem' }}>{isDanger?'🚨':isWarning?'⚠️':'✅'}</div>
          <div>
            <div style={{ fontWeight:700, fontSize:'1.05rem', color: isDanger?'#ff5050':isWarning?'#ffaa00':'#00D4AA' }}>
              {isDanger?'DANGER: Low Buffer':isWarning?'WARNING: Buffer Getting Low':'Pool Health: Good'}
            </div>
            <div style={{ fontSize:'.82rem', color:'rgba(255,255,255,0.5)', marginTop:'.2rem' }}>
              {isDanger?'Exposure is dangerously close to pool balance. Consider pausing trading or adding liquidity.':
               isWarning?'Buffer is below 30%. Monitor closely.':
               'Pool has sufficient buffer to cover open positions.'}
            </div>
          </div>
        </div>
      </div>

      <div className="grid-4" style={{ marginBottom:'1.5rem' }}>
        {[
          { label:'Total Pool', value:`$${pool.toFixed(2)}`, sub:'Sum of all user balances', color:'#00D4AA' },
          { label:'Open Exposure', value:`$${exposure.toFixed(2)}`, sub:`${data?.openTradesCount||0} open trades`, color:'#ffaa00' },
          { label:'Safety Buffer', value:`$${buffer.toFixed(2)}`, sub:`${bufferPct.toFixed(1)}% of pool`, color: isDanger?'#ff5050':isWarning?'#ffaa00':'#00D4AA' },
          { label:'Total Users', value: data?.totalUsers||0, sub:`${data?.frozenUsers||0} accounts frozen` },
        ].map((s,i) => (
          <div className="card" key={i}>
            <div className="stat-label">{s.label}</div>
            <div className="stat-value" style={{ color:s.color||'#fff', fontSize:'1.4rem' }}>{loading?'...':s.value}</div>
            <div style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.3)', marginTop:'.25rem' }}>{s.sub}</div>
          </div>
        ))}
      </div>

      {/* Visual pool bar */}
      <div className="card" style={{ marginBottom:'1.5rem' }}>
        <div style={{ fontWeight:600, marginBottom:'1rem' }}>Pool Breakdown</div>
        <div style={{ background:'rgba(255,255,255,0.05)', borderRadius:8, height:32, overflow:'hidden', marginBottom:'.75rem', position:'relative' }}>
          <div style={{ position:'absolute', left:0, top:0, bottom:0, width:`${Math.min(exposurePct,100)}%`, background:'linear-gradient(90deg,rgba(255,170,0,0.6),rgba(255,80,80,0.6))', borderRadius:8, transition:'width .5s' }} />
          <div style={{ position:'absolute', left:0, top:0, bottom:0, width:'100%', display:'flex', alignItems:'center', paddingLeft:'1rem', fontSize:'.78rem', fontWeight:600 }}>
            Exposure: {exposurePct.toFixed(1)}% | Buffer: {bufferPct.toFixed(1)}%
          </div>
        </div>
        <div style={{ display:'flex', gap:'1.5rem', fontSize:'.78rem' }}>
          <div style={{ display:'flex', alignItems:'center', gap:'.4rem' }}><div style={{ width:10,height:10,borderRadius:2,background:'rgba(255,170,0,0.6)' }} />Open Exposure</div>
          <div style={{ display:'flex', alignItems:'center', gap:'.4rem' }}><div style={{ width:10,height:10,borderRadius:2,background:'rgba(0,212,170,0.3)' }} />Free Buffer</div>
        </div>
      </div>

      {/* Financial summary */}
      <div className="grid-2">
        <div className="card">
          <div style={{ fontWeight:600, marginBottom:'.85rem' }}>All Time</div>
          <div style={{ display:'flex', justifyContent:'space-between', marginBottom:'.5rem', fontSize:'.85rem' }}>
            <span className="muted">Total Deposited</span>
            <span style={{ color:'#00C8E6', fontWeight:600 }}>${(data?.totalDeposited||0).toFixed(2)}</span>
          </div>
          <div style={{ display:'flex', justifyContent:'space-between', fontSize:'.85rem' }}>
            <span className="muted">Total Withdrawn</span>
            <span style={{ color:'#ffaa00', fontWeight:600 }}>${(data?.totalWithdrawn||0).toFixed(2)}</span>
          </div>
          <div style={{ marginTop:'.75rem', paddingTop:'.75rem', borderTop:'1px solid rgba(255,255,255,0.06)', display:'flex', justifyContent:'space-between', fontSize:'.85rem' }}>
            <span className="muted">Net Flow</span>
            <span style={{ fontWeight:700, color:'#00D4AA' }}>${((data?.totalDeposited||0)-(data?.totalWithdrawn||0)).toFixed(2)}</span>
          </div>
        </div>

        <div className="card">
          <div style={{ fontWeight:600, marginBottom:'.85rem' }}>Today</div>
          <div style={{ display:'flex', justifyContent:'space-between', marginBottom:'.5rem', fontSize:'.85rem' }}>
            <span className="muted">New Deposits</span>
            <span style={{ color:'#00C8E6', fontWeight:600 }}>{data?.todayDeposits||0}</span>
          </div>
          <div style={{ display:'flex', justifyContent:'space-between', marginBottom:'.5rem', fontSize:'.85rem' }}>
            <span className="muted">Withdrawals</span>
            <span style={{ color:'#ffaa00', fontWeight:600 }}>{data?.todayWithdrawals||0}</span>
          </div>
          <div style={{ display:'flex', justifyContent:'space-between', fontSize:'.85rem' }}>
            <span className="muted">New Users</span>
            <span style={{ color:'#00D4AA', fontWeight:600 }}>{data?.todayUsers||0}</span>
          </div>
        </div>
      </div>
    </>
  );
}
