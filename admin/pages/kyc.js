import { useState, useEffect } from 'react';
import Head from 'next/head';

export default function KycReview() {
  const [submissions, setSubmissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [viewing, setViewing] = useState(null); // { docImageBase64, docType, phone, walletAddress }
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');

  const fetchList = async () => {
    const res = await fetch('/api/kyc');
    if (res.ok) { const d = await res.json(); setSubmissions(d.submissions || []); }
    setLoading(false);
  };

  useEffect(() => { fetchList(); }, []);

  const view = async (submissionId) => {
    setBusy(submissionId); setMsg('');
    try {
      const res = await fetch('/api/kyc', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ action: 'view', submissionId }) });
      const d = await res.json().catch(() => ({}));
      if (res.ok) setViewing({ ...d, submissionId });
      else setMsg(`Error: ${d.error || 'Could not open this document.'}`);
    } catch (e) {
      setMsg('Error: Network error while opening the document.');
    }
    setBusy('');
  };

  const decide = async (submissionId, action) => {
    let reason = '';
    if (action === 'reject') {
      reason = prompt('Reason for rejection (shown in admin logs):') || '';
    }
    setBusy(submissionId);
    const res = await fetch('/api/kyc', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ action, submissionId, reason }) });
    const d = await res.json();
    setMsg(d.success ? `✓ ${action === 'approve' ? 'Approved' : 'Rejected'}` : `Error: ${d.error}`);
    setViewing(null);
    await fetchList();
    setBusy('');
    setTimeout(() => setMsg(''), 4000);
  };

  return (
    <>
      <Head><title>KYC Review | Bitget FX Markets Admin</title></Head>
      <div className="page-title">KYC Review</div>
      <p style={{ color:'rgba(255,255,255,0.45)', fontSize:'.85rem', marginBottom:'1.5rem' }}>
        Required once, before a user's first withdrawal. Document images are encrypted at rest and only decrypted on explicit view — every view is logged.
      </p>

      {msg && <div style={{ background: msg.startsWith('Error')?'rgba(255,80,80,0.06)':'rgba(0,255,170,0.06)', border:`1px solid ${msg.startsWith('Error')?'rgba(255,80,80,0.2)':'rgba(0,255,170,0.2)'}`, borderRadius:8, padding:'.65rem 1rem', marginBottom:'1rem', fontSize:'.82rem', color: msg.startsWith('Error')?'#ff5050':'#00ffaa' }}>{msg}</div>}

      <div className="card" style={{ padding:0, overflow:'hidden' }}>
        <table style={{ width:'100%', borderCollapse:'collapse', fontSize:'.84rem' }}>
          <thead>
            <tr><th>User</th><th>Doc type</th><th>Phone</th><th>Submitted</th><th></th></tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={5}><div className="empty-state">Loading...</div></td></tr>
            ) : submissions.length === 0 ? (
              <tr><td colSpan={5}><div className="empty-state">No pending KYC submissions.</div></td></tr>
            ) : submissions.map(s => (
              <tr key={s._id}>
                <td>
                  <div style={{ fontSize:'.8rem', fontWeight:600, wordBreak:'break-all' }}>{s.email || <span className="muted">(no email)</span>}</div>
                  <div className="mono muted" style={{ fontSize:'.68rem' }}>{s.walletAddress.slice(0,8)}...{s.walletAddress.slice(-6)}</div>
                </td>
                <td style={{ textTransform:'capitalize' }}>{s.docType.replace('_',' ')}</td>
                <td>{s.phone}</td>
                <td style={{ color:'rgba(255,255,255,0.4)', fontSize:'.78rem' }}>{new Date(s.submittedAt).toLocaleString()}</td>
                <td>
                  <button className="btn btn-secondary" style={{ fontSize:'.78rem', padding:'.35rem .75rem' }} disabled={busy===s._id} onClick={() => view(s._id)}>
                    {busy===s._id ? '...' : 'Review'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {viewing && (
        <div className="modal-overlay" onClick={() => setViewing(null)}>
          <div className="modal" style={{ maxWidth: 520 }} onClick={e => e.stopPropagation()}>
            <div className="modal-hd">
              <div className="modal-title">KYC document</div>
              <div className="modal-sub">{viewing.email || '(no email)'} — {viewing.docType?.replace('_',' ')} — {viewing.phone}</div>
              <div className="mono muted" style={{ fontSize:'.7rem' }}>{viewing.walletAddress}</div>
            </div>
            <div className="modal-body">
              <img src={viewing.docImageBase64} alt="KYC document" style={{ width:'100%', borderRadius:8, border:'1px solid rgba(255,255,255,0.1)' }} />
            </div>
            <div className="modal-footer">
              <button className="btn btn-danger" disabled={busy===viewing.submissionId} onClick={() => decide(viewing.submissionId, 'reject')}>Reject</button>
              <button className="btn btn-success" disabled={busy===viewing.submissionId} onClick={() => decide(viewing.submissionId, 'approve')}>Approve</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
