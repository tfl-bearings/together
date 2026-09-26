import { useState } from 'react';
import { useRouter } from 'next/router';
import Head from 'next/head';

export default function Login() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [twoFactorRequired, setTwoFactorRequired] = useState(false);
  const [pendingToken, setPendingToken] = useState('');
  const [code, setCode] = useState('');

  const login = async (e) => {
    e.preventDefault();
    setLoading(true); setError('');
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.toLowerCase().trim(), password }),
      });
      const data = await res.json();
      if (data.twoFactorRequired) {
        setTwoFactorRequired(true);
        setPendingToken(data.pendingToken);
      } else if (data.success) {
        localStorage.setItem('admin_email', email);
        router.replace('/');
      } else {
        setError(data.error || 'Invalid credentials');
      }
    } catch (_) { setError('Network error'); }
    setLoading(false);
  };

  const verify2fa = async (e) => {
    e.preventDefault();
    setLoading(true); setError('');
    try {
      const res = await fetch('/api/2fa-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pendingToken, code }),
      });
      const data = await res.json();
      if (data.success) {
        localStorage.setItem('admin_email', data.email);
        router.replace('/');
      } else {
        setError(data.error || 'Invalid code');
      }
    } catch (_) { setError('Network error'); }
    setLoading(false);
  };

  return (
    <>
      <Head><title>Admin Login | SnipeXTrade</title></Head>
      <style>{`
        *, *::before, *::after { box-sizing:border-box; margin:0; padding:0; }
        body { background:#060810; color:#fff; font-family:'Space Grotesk',sans-serif; }
        @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;600;700;800&display=swap');
        .input { background:rgba(255,255,255,0.05); border:1px solid rgba(255,255,255,0.1); border-radius:8px; padding:.65rem .9rem; color:#fff; font-family:inherit; font-size:.9rem; outline:none; width:100%; transition:border .15s; }
        .input:focus { border-color:rgba(0,255,170,0.4); }
        @keyframes spin { to { transform:rotate(360deg); } }
      `}</style>
      <div style={{ minHeight:'100vh', display:'flex', alignItems:'center', justifyContent:'center', padding:'2rem' }}>
        <div style={{ width:'100%', maxWidth:400 }}>
          <div style={{ textAlign:'center', marginBottom:'2rem' }}>
            <div style={{ fontWeight:800, fontSize:'1.4rem', marginBottom:'.3rem' }}>
              SNIPE<span style={{ color:'#00d4ff' }}>X</span><span style={{ color:'#00ffaa' }}>TRADE</span>
            </div>
            <div style={{ fontSize:'.75rem', color:'rgba(255,255,255,0.3)', fontWeight:600, letterSpacing:'1px' }}>ADMIN PANEL</div>
          </div>

          <div style={{ background:'rgba(255,255,255,0.03)', border:'1px solid rgba(255,255,255,0.08)', borderRadius:14, padding:'2rem' }}>
            <div style={{ fontWeight:700, fontSize:'1rem', marginBottom:'1.5rem' }}>Sign In</div>

            {error && (
              <div style={{ background:'rgba(255,80,80,0.06)', border:'1px solid rgba(255,80,80,0.2)', borderRadius:8, padding:'.65rem .9rem', marginBottom:'1rem', fontSize:'.82rem', color:'#ff5050' }}>
                ⚠ {error}
              </div>
            )}

            <form onSubmit={twoFactorRequired ? verify2fa : login}>
              {!twoFactorRequired ? (
                <>
                  <div style={{ marginBottom:'1rem' }}>
                    <div style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.4)', marginBottom:'.3rem', fontWeight:600 }}>Email</div>
                    <input className="input" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="admin@email.com" required />
                  </div>
                  <div style={{ marginBottom:'1.5rem' }}>
                    <div style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.4)', marginBottom:'.3rem', fontWeight:600 }}>Password</div>
                    <input className="input" type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" required />
                  </div>
                </>
              ) : (
                <div style={{ marginBottom:'1.5rem' }}>
                  <div style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.4)', marginBottom:'.3rem', fontWeight:600 }}>6-digit code from your authenticator app</div>
                  <input className="input" value={code} onChange={e => setCode(e.target.value)} placeholder="123456" maxLength={6} autoFocus required />
                </div>
              )}
              <button type="submit" disabled={loading}
                style={{ width:'100%', padding:'.7rem', background:'linear-gradient(135deg,#00d4ff,#00ffaa)', border:'none', borderRadius:9, color:'#000', fontWeight:700, fontSize:'.9rem', cursor:'pointer', fontFamily:'inherit', display:'flex', alignItems:'center', justifyContent:'center', gap:'.5rem' }}>
                {loading ? <><span style={{ width:16,height:16,border:'2px solid rgba(0,0,0,0.2)',borderTopColor:'#000',borderRadius:'50%',animation:'spin .7s linear infinite',display:'inline-block' }} /> {twoFactorRequired ? 'Verifying...' : 'Signing in...'}</> : (twoFactorRequired ? 'Verify →' : 'Sign In →')}
              </button>
            </form>
          </div>
        </div>
      </div>
    </>
  );
}
