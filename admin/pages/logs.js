import { useState, useEffect } from 'react';
import Head from 'next/head';

export default function Logs() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/logs').then(r => r.json()).then(d => { setLogs(d.logs || []); setLoading(false); });
  }, []);

  const actionColors = {
    freeze_account: '#ff5050', unfreeze_account: '#00ffaa',
    adjust_balance: '#00d4ff', force_close_all_trades: '#ffaa00',
    approve_deposit: '#00ffaa', complete_withdrawal: '#00ffaa',
    reject_withdrawal: '#ff5050', approve_kyc: '#00ffaa',
    reject_kyc: '#ff5050', update_setting: '#00d4ff',
    force_close_trade: '#ffaa00', send_notification: '#00d4ff',
  };

  return (
    <>
      <Head><title>Logs | Bitget FX Markets Admin</title></Head>
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:'1.5rem' }}>
        <div className="page-title" style={{ marginBottom:0 }}>Admin Logs</div>
        <div style={{ fontSize:'.75rem', color:'rgba(255,255,255,0.3)' }}>Last 200 actions — cannot be deleted</div>
      </div>

      <div className="card" style={{ padding:0 }}>
        {loading ? <div className="empty-state"><div className="spinner" style={{ margin:'0 auto .75rem' }} />Loading...</div> :
        logs.length === 0 ? <div className="empty-state">No logs yet</div> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Time</th><th>Admin</th><th>Action</th><th>Target</th><th>Details</th></tr></thead>
              <tbody>
                {logs.map(l => (
                  <tr key={l._id}>
                    <td className="muted" style={{ fontSize:'.72rem', whiteSpace:'nowrap' }}>{new Date(l.timestamp).toLocaleString()}</td>
                    <td style={{ fontSize:'.78rem' }}>{l.adminEmail}</td>
                    <td>
                      <span style={{ fontSize:'.72rem', fontWeight:700, color: actionColors[l.action]||'rgba(255,255,255,0.6)', background:`${actionColors[l.action]||'rgba(255,255,255,0.1)'}15`, padding:'.15rem .45rem', borderRadius:4 }}>
                        {l.action?.replace(/_/g,' ')}
                      </span>
                    </td>
                    <td className="mono muted" style={{ fontSize:'.72rem' }}>{l.walletAddress?.slice(0,10)||'-'}...</td>
                    <td className="muted" style={{ fontSize:'.75rem' }}>
                      {l.amount !== undefined && `Amount: $${l.amount} | `}
                      {l.reason && `Reason: ${l.reason} | `}
                      {l.key && `Key: ${l.key} = ${l.value}`}
                      {l.tradesCount !== undefined && `${l.tradesCount} trades closed`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
