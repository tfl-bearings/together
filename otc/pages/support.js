import { useState } from 'react';
import Head from 'next/head';

export default function Support({ walletAddress }) {
  const [form, setForm] = useState({ name:'', email:'', subject:'', message:'' });
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const submit = async () => {
    if (!form.name || !form.email || !form.message) { setError('Please fill all required fields'); return; }
    setLoading(true); setError('');
    try {
      const res = await fetch('/api/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, walletAddress }),
      });
      const d = await res.json();
      if (d.success) { setSent(true); }
      else { setError(d.error || 'Failed to send'); }
    } catch (_) { setError('Network error'); }
    setLoading(false);
  };

  return (
    <>
      <Head><title>Support | SnipeXTrade</title></Head>
      <div className="page-title" style={{ marginBottom:'1.5rem' }}>Support</div>

      <div style={{ maxWidth:560 }}>
        {sent ? (
          <div className="card" style={{ textAlign:'center', padding:'2.5rem' }}>
            <div style={{ fontSize:'3rem', marginBottom:'1rem' }}>✅</div>
            <div style={{ fontWeight:700, fontSize:'1.1rem', marginBottom:'.5rem' }}>Message Sent</div>
            <div style={{ color:'rgba(255,255,255,0.5)', fontSize:'.85rem' }}>We'll get back to you within 24 hours.</div>
          </div>
        ) : (
          <div className="card">
            {error && <div style={{ background:'rgba(255,80,80,0.06)', border:'1px solid rgba(255,80,80,0.2)', borderRadius:8, padding:'.65rem', marginBottom:'1rem', color:'#ff5050', fontSize:'.82rem' }}>⚠ {error}</div>}
            <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(200px, 1fr))', gap:'1rem', marginBottom:'1rem' }}>
              <div>
                <div className="input-label">Name *</div>
                <input className="input" value={form.name} onChange={e => setForm(f=>({...f,name:e.target.value}))} placeholder="Your name" />
              </div>
              <div>
                <div className="input-label">Email *</div>
                <input className="input" type="email" value={form.email} onChange={e => setForm(f=>({...f,email:e.target.value}))} placeholder="your@email.com" />
              </div>
            </div>
            <div style={{ marginBottom:'1rem' }}>
              <div className="input-label">Subject</div>
              <input className="input" value={form.subject} onChange={e => setForm(f=>({...f,subject:e.target.value}))} placeholder="What's this about?" />
            </div>
            <div style={{ marginBottom:'1.25rem' }}>
              <div className="input-label">Message *</div>
              <textarea className="input" rows={5} style={{ resize:'vertical' }} value={form.message} onChange={e => setForm(f=>({...f,message:e.target.value}))} placeholder="Describe your issue..." />
            </div>
            <button className="btn btn-primary btn-full" onClick={submit} disabled={loading}>
              {loading ? 'Sending...' : 'Send Message'}
            </button>
          </div>
        )}
      </div>
    </>
  );
}
