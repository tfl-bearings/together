import { useState, useEffect } from 'react';
import Head from 'next/head';

export default function ReferralApplications() {
  const [pending, setPending] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');

  const fetchData = () => {
    fetch('/api/referral-applications').then(r => r.json()).then(d => { setPending(d.pending || []); setLoading(false); });
  };
  useEffect(() => { fetchData(); }, []);

  const act = async (walletAddress, action) => {
    setBusy(walletAddress + action);
    await fetch('/api/referral-applications', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ walletAddress, action }),
    });
    setBusy('');
    fetchData();
  };

  if (loading) return <div className="empty-state">Loading...</div>;

  return (
    <>
      <Head><title>Referral Applications | Bitget FX Markets Admin</title></Head>
      <div className="page-title">Referral Applications <span style={{ color:'rgba(255,255,255,0.3)', fontSize:'1rem', fontWeight:400 }}>({pending.length} pending)</span></div>

      <div className="card" style={{ padding:0 }}>
        {pending.length === 0 ? (
          <div className="empty-state">No pending applications.</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Email</th><th>Community Size</th><th>Expected Monthly Volume</th><th>Message</th><th>Submitted</th><th>Actions</th></tr></thead>
              <tbody>
                {pending.map(u => (
                  <tr key={u.walletAddress}>
                    <td>{u.email}</td>
                    <td>{u.referralApplication?.communitySize}</td>
                    <td>{u.referralApplication?.monthlyVolume}</td>
                    <td style={{ maxWidth:220, fontSize:'.8rem', color:'rgba(255,255,255,0.6)' }}>{u.referralApplication?.message || '—'}</td>
                    <td className="muted" style={{ fontSize:'.75rem' }}>{u.referralApplication?.submittedAt ? new Date(u.referralApplication.submittedAt).toLocaleDateString() : '—'}</td>
                    <td>
                      <div style={{ display:'flex', gap:'.4rem' }}>
                        <button className="btn btn-success btn-sm" disabled={busy===u.walletAddress+'approve'} onClick={() => act(u.walletAddress, 'approve')}>✓ Approve</button>
                        <button className="btn btn-danger btn-sm" disabled={busy===u.walletAddress+'reject'} onClick={() => act(u.walletAddress, 'reject')}>✕ Reject</button>
                      </div>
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
