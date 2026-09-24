import { useState, useEffect } from 'react';
import Head from 'next/head';

const DOC_TYPES = [
  { value: 'passport', label: 'Passport' },
  { value: 'drivers_license', label: "Driver's license" },
  { value: 'national_id', label: 'National ID card' },
];

export default function KycPage({ walletAddress, walletConnected, onConnect }) {
  const [status, setStatus] = useState(null); // 'none' | 'pending' | 'approved' | 'rejected'
  const [docType, setDocType] = useState('passport');
  const [phone, setPhone] = useState('');
  const [fileBase64, setFileBase64] = useState('');
  const [fileName, setFileName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (!walletAddress) return;
    fetch(`/api/dashboard?wallet=${walletAddress}`).then(r => r.json()).then(d => {
      if (d.kycStatus) setStatus(d.kycStatus);
      else setStatus('none');
    }).catch(() => setStatus('none'));
  }, [walletAddress]);

  const onFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { setError('File too large — max 5MB.'); return; }
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => setFileBase64(reader.result);
    reader.readAsDataURL(file);
  };

  const submit = async () => {
    setError(''); setSuccess('');
    if (!fileBase64) { setError('Please upload a photo of your ID.'); return; }
    if (!phone.trim()) { setError('Please enter a phone number.'); return; }
    setLoading(true);
    try {
      const res = await fetch('/api/kyc-submit', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ walletAddress, docType, docImageBase64: fileBase64, phone: phone.trim() }),
      });
      const data = await res.json();
      if (data.success) { setStatus('pending'); setSuccess(data.message); }
      else setError(data.error || 'Submission failed');
    } catch (e) { setError('Network error. Please try again.'); }
    setLoading(false);
  };

  if (!walletConnected) {
    return (
      <>
        <Head><title>Identity Verification | SnipeXTrade</title></Head>
        <div className="page-title">Identity Verification</div>
        <div className="card" style={{ marginTop:'1rem' }}>
          <div className="empty-state">Connect your wallet to continue.</div>
          <button className="btn btn-primary btn-full" onClick={onConnect} style={{ marginTop:'1rem' }}>Connect Wallet</button>
        </div>
      </>
    );
  }

  return (
    <>
      <Head><title>Identity Verification | SnipeXTrade</title></Head>
      <div className="page-title">Identity Verification</div>
      <div style={{ color:'var(--text2)', fontSize:'.82rem', marginTop:'.2rem', marginBottom:'1.5rem' }}>
        Required once, before your first withdrawal. After approval you won't need to do this again.
      </div>

      <div className="card" style={{ maxWidth: 480 }}>
        {status === 'approved' && (
          <div style={{ background:'var(--accent-bg)', border:'1px solid var(--border-strong)', borderRadius:8, padding:'1rem', color:'var(--accent)', fontSize:'.9rem' }}>
            ✓ Verified. You're clear to withdraw.
          </div>
        )}

        {status === 'pending' && (
          <div style={{ background:'var(--surface)', border:'1px solid var(--border)', borderRadius:8, padding:'1rem', color:'var(--text2)', fontSize:'.9rem' }}>
            Your documents are under review. This usually takes a short while — no need to resubmit.
          </div>
        )}

        {(status === 'none' || status === 'rejected') && (
          <>
            {status === 'rejected' && (
              <div style={{ background:'var(--danger-bg)', border:'1px solid var(--border-strong)', borderRadius:8, padding:'.85rem', marginBottom:'1rem', color:'var(--danger)', fontSize:'.85rem' }}>
                Your previous submission was rejected. Please check your documents and try again.
              </div>
            )}

            <div style={{ marginBottom:'1rem' }}>
              <div className="input-label">Document type</div>
              <select className="input" value={docType} onChange={e => setDocType(e.target.value)}>
                {DOC_TYPES.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
              </select>
            </div>

            <div style={{ marginBottom:'1rem' }}>
              <div className="input-label">Phone number</div>
              <input className="input" type="tel" placeholder="+1 555 123 4567" value={phone} onChange={e => setPhone(e.target.value)} />
              <div style={{ fontSize:'.72rem', color:'var(--text3)', marginTop:'.3rem' }}>For support contact only — not used for anything else.</div>
            </div>

            <div style={{ marginBottom:'1.25rem' }}>
              <div className="input-label">Photo of your ID</div>
              <label style={{ display:'block', border:'1px dashed var(--border-strong)', borderRadius:8, padding:'1.25rem', textAlign:'center', cursor:'pointer', background:'var(--surface)' }}>
                <input type="file" accept="image/*" onChange={onFile} style={{ display:'none' }} />
                <div style={{ fontSize:'.85rem', color:'var(--text2)' }}>{fileName || 'Click to upload a clear photo (max 5MB)'}</div>
              </label>
              {fileBase64 && <img src={fileBase64} alt="Preview" style={{ width:'100%', marginTop:'.75rem', borderRadius:8, border:'1px solid var(--border)' }} />}
            </div>

            {error && <div style={{ background:'var(--danger-bg)', border:'1px solid var(--border-strong)', borderRadius:8, padding:'.65rem .9rem', marginBottom:'.85rem', fontSize:'.8rem', color:'var(--danger)' }}>⚠ {error}</div>}
            {success && <div style={{ background:'var(--accent-bg)', border:'1px solid var(--border-strong)', borderRadius:8, padding:'.65rem .9rem', marginBottom:'.85rem', fontSize:'.8rem', color:'var(--accent)' }}>✓ {success}</div>}

            <button className="btn btn-primary btn-full" onClick={submit} disabled={loading}>
              {loading ? <><span className="spinner" style={{width:14,height:14}} /> Submitting...</> : 'Submit for verification'}
            </button>
          </>
        )}
      </div>
    </>
  );
}
