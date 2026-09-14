import { useState, useEffect } from 'react';
import Head from 'next/head';

export default function Support() {
  const [tickets, setTickets] = useState([]);
  const [selected, setSelected] = useState(null);
  const [note, setNote] = useState('');
  const [status, setStatus] = useState('open');
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');

  const fetchTickets = async () => {
    setLoading(true);
    const res = await fetch(`/api/support?status=${status}`);
    const d = await res.json();
    setTickets(d.tickets || []);
    setLoading(false);
  };

  useEffect(() => { fetchTickets(); }, [status]);

  const update = async (ticketId, newStatus, adminNote) => {
    const res = await fetch('/api/support', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ ticketId, status: newStatus, adminNote }) });
    const d = await res.json();
    setMsg(d.success ? '✓ Ticket updated' : `Error: ${d.error}`);
    fetchTickets();
    setSelected(null);
    setTimeout(() => setMsg(''), 3000);
  };

  return (
    <>
      <Head><title>Support | SnipeXTrade Admin</title></Head>
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:'1.5rem' }}>
        <div className="page-title" style={{ marginBottom:0 }}>Support Inbox</div>
        <div style={{ display:'flex', gap:'.5rem' }}>
          {['open','in_progress','resolved'].map(s => (
            <button key={s} onClick={() => setStatus(s)}
              style={{ padding:'.35rem .85rem', borderRadius:20, border:'1px solid', fontSize:'.78rem', fontWeight:600, cursor:'pointer', fontFamily:'inherit', textTransform:'capitalize',
                background: status===s?'rgba(0,255,170,0.1)':'transparent',
                borderColor: status===s?'rgba(0,255,170,0.3)':'rgba(255,255,255,0.1)',
                color: status===s?'#00ffaa':'rgba(255,255,255,0.5)' }}>
              {s.replace('_',' ')}
            </button>
          ))}
        </div>
      </div>

      {msg && <div style={{ background:'rgba(0,255,170,0.06)', border:'1px solid rgba(0,255,170,0.2)', borderRadius:8, padding:'.65rem 1rem', marginBottom:'1rem', fontSize:'.82rem', color:'#00ffaa' }}>{msg}</div>}

      <div style={{ display: selected ? 'grid' : 'block', gridTemplateColumns:'1fr 380px', gap:'1.5rem', alignItems:'start' }}>
        <div className="card" style={{ padding:0 }}>
          {loading ? <div className="empty-state"><div className="spinner" style={{ margin:'0 auto .75rem' }} />Loading...</div> :
          tickets.length === 0 ? <div className="empty-state">No {status.replace('_',' ')} tickets</div> : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Date</th><th>Name</th><th>Email</th><th>Subject</th><th>Status</th><th></th></tr></thead>
                <tbody>
                  {tickets.map(t => (
                    <tr key={t._id} style={{ cursor:'pointer', background: selected?._id===t._id?'rgba(0,255,170,0.03)':'' }} onClick={() => { setSelected(t); setNote(t.adminNote||''); }}>
                      <td className="muted" style={{ fontSize:'.75rem' }}>{new Date(t.createdAt).toLocaleDateString()}</td>
                      <td style={{ fontWeight:500 }}>{t.name}</td>
                      <td className="muted" style={{ fontSize:'.78rem' }}>{t.email}</td>
                      <td style={{ fontSize:'.82rem' }}>{t.subject||'General'}</td>
                      <td><span className={`badge ${t.status==='resolved'?'badge-green':t.status==='in_progress'?'badge-blue':'badge-yellow'}`}>{t.status?.replace('_',' ')}</span></td>
                      <td><button className="btn btn-secondary btn-sm">View →</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {selected && (
          <div style={{ position:'sticky', top:'1rem' }}>
            <div className="card">
              <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'1rem', paddingBottom:'1rem', borderBottom:'1px solid rgba(255,255,255,0.06)' }}>
                <div style={{ fontWeight:700 }}>Ticket Details</div>
                <button className="btn btn-secondary btn-sm" onClick={() => setSelected(null)}>✕</button>
              </div>
              <div style={{ marginBottom:'.75rem' }}>
                <div style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.4)', marginBottom:'.2rem' }}>From</div>
                <div style={{ fontWeight:600 }}>{selected.name}</div>
                <div style={{ fontSize:'.8rem', color:'rgba(255,255,255,0.5)' }}>{selected.email}</div>
                {selected.walletAddress && <div className="mono muted" style={{ fontSize:'.72rem', marginTop:'.2rem' }}>{selected.walletAddress?.slice(0,16)}...</div>}
              </div>
              <div style={{ marginBottom:'1rem' }}>
                <div style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.4)', marginBottom:'.3rem' }}>Message</div>
                <div style={{ background:'rgba(255,255,255,0.03)', borderRadius:8, padding:'.75rem', fontSize:'.82rem', lineHeight:1.6, color:'rgba(255,255,255,0.8)', whiteSpace:'pre-wrap' }}>
                  {selected.message}
                </div>
              </div>
              <div style={{ marginBottom:'1rem' }}>
                <div style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.4)', marginBottom:'.3rem' }}>Admin Note</div>
                <textarea className="input" rows={3} style={{ resize:'vertical' }} value={note} onChange={e => setNote(e.target.value)} placeholder="Internal note..." />
              </div>
              <div style={{ display:'flex', flexDirection:'column', gap:'.4rem' }}>
                <button className="btn btn-primary" style={{ justifyContent:'center' }} onClick={() => update(selected._id, 'in_progress', note)}>Mark In Progress</button>
                <button className="btn btn-success" style={{ justifyContent:'center' }} onClick={() => update(selected._id, 'resolved', note)}>✓ Mark Resolved</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
