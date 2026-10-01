import { useState, useEffect } from 'react';
import { useRouter } from 'next/router';
import Head from 'next/head';

export default function WalletPage({ walletAddress, walletConnected, onConnect }) {
  const router = useRouter();
  const [tab, setTab] = useState('deposit');

  useEffect(() => {
    if (router.query.tab === 'withdraw' || router.query.tab === 'deposit') setTab(router.query.tab);
  }, [router.query.tab]);

  const [balance, setBalance] = useState(0);
  const [deposits, setDeposits] = useState([]);
  const [txHash, setTxHash] = useState('');
  const [depositAmt, setDepositAmt] = useState('');
  const [withdrawAmt, setWithdrawAmt] = useState('');
  const [destAddr, setDestAddr] = useState('');
  const [masterWallet, setMasterWallet] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState({ type:'', text:'' });
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!masterWallet) { setQrDataUrl(''); return; }
    let cancelled = false;
    import('qrcode').then(QRCode => {
      QRCode.toDataURL(masterWallet, { width: 176, margin: 1, color: { dark: '#000000', light: '#ffffff' } })
        .then(url => { if (!cancelled) setQrDataUrl(url); })
        .catch(() => {});
    });
    return () => { cancelled = true; };
  }, [masterWallet]);

  useEffect(() => {
    if (!walletAddress) return;
    fetch(`/api/dashboard?wallet=${walletAddress}`).then(r => r.json()).then(d => setBalance(d.balance || 0)).catch(() => {});
    fetch(`/api/deposit?wallet=${walletAddress}`).then(r => r.json()).then(d => {
      setDeposits(d.deposits || []);
      setMasterWallet(d.masterWallet || '');
    }).catch(() => {});
  }, [walletAddress]);

  const copy = (text) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const submitDeposit = async () => {
    if (!txHash.trim() || !depositAmt) { setMsg({ type:'error', text:'Enter transaction hash and amount' }); return; }
    setLoading(true); setMsg({ type:'', text:'' });
    try {
      const res = await fetch('/api/deposit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ walletAddress, txHash: txHash.trim(), amountUsdt: parseFloat(depositAmt) }),
      });
      const d = await res.json();
      if (d.success) {
        if (d.autoVerified) {
          setMsg({ type:'success', text: `✓ Auto-verified! $${d.credited?.toFixed(2)} USDT credited to your balance instantly.` });
          fetch(`/api/dashboard?wallet=${walletAddress}`).then(r => r.json()).then(data => setBalance(data.balance || 0));
        } else {
          setMsg({ type:'warning', text: d.message });
        }
        setTxHash(''); setDepositAmt('');
        fetch(`/api/deposit?wallet=${walletAddress}`).then(r => r.json()).then(d => setDeposits(d.deposits || []));
      } else {
        setMsg({ type:'error', text: d.error });
      }
    } catch (_) { setMsg({ type:'error', text:'Network error' }); }
    setLoading(false);
  };

  const submitWithdraw = async () => {
    if (!withdrawAmt || !destAddr.trim()) { setMsg({ type:'error', text:'Enter amount and destination address' }); return; }
    setLoading(true); setMsg({ type:'', text:'' });
    try {
      const res = await fetch('/api/withdraw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ walletAddress, amount: parseFloat(withdrawAmt), destinationAddress: destAddr.trim() }),
      });
      const d = await res.json();
      if (d.success) {
        setMsg({ type:'success', text: d.message });
        setWithdrawAmt(''); setDestAddr('');
        fetch(`/api/dashboard?wallet=${walletAddress}`).then(r => r.json()).then(d => setBalance(d.balance || 0));
      } else {
        setMsg({ type:'error', text: d.error });
      }
    } catch (_) { setMsg({ type:'error', text:'Network error' }); }
    setLoading(false);
  };

  if (!walletConnected) {
    return (
      <div style={{ display:'flex', alignItems:'center', justifyContent:'center', minHeight:'60vh' }}>
        <div style={{ textAlign:'center' }}>
          <div style={{ fontSize:'3rem', marginBottom:'1rem' }}>💳</div>
          <div style={{ fontWeight:600, marginBottom:'1rem' }}>Sign up to manage funds</div>
          <button className="btn btn-primary" onClick={onConnect}>Sign Up</button>
        </div>
      </div>
    );
  }

  return (
    <>
      <Head><title>Wallet | SnipeXTrade</title></Head>

      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:'1.5rem' }}>
        <div className="page-title">Wallet</div>
        <div style={{ background:'rgba(0,255,170,0.06)', border:'1px solid rgba(0,255,170,0.15)', borderRadius:8, padding:'.5rem 1rem', fontSize:'.85rem' }}>
          Balance: <strong style={{ color:'#00ffaa' }}>${balance.toFixed(2)} USDT</strong>
        </div>
      </div>

      {/* Tab switcher */}
      <div style={{ display:'flex', gap:'.5rem', marginBottom:'1.5rem' }}>
        {['deposit', 'withdraw', 'history'].map(t => (
          <button key={t} onClick={() => { setTab(t); setMsg({ type:'', text:'' }); }}
            style={{ padding:'.5rem 1.25rem', borderRadius:8, border:'1px solid', cursor:'pointer', fontFamily:'inherit', fontWeight:600, fontSize:'.85rem', textTransform:'capitalize',
              background: tab===t ? 'rgba(0,255,170,0.1)' : 'transparent',
              borderColor: tab===t ? 'rgba(0,255,170,0.3)' : 'rgba(255,255,255,0.08)',
              color: tab===t ? '#00ffaa' : 'rgba(255,255,255,0.5)' }}>
            {t}
          </button>
        ))}
      </div>

      {msg.text && (
        <div style={{
          background: msg.type==='error' ? 'rgba(255,80,80,0.06)' : msg.type==='warning' ? 'rgba(255,170,0,0.06)' : 'rgba(0,255,170,0.06)',
          border: `1px solid ${msg.type==='error' ? 'rgba(255,80,80,0.2)' : msg.type==='warning' ? 'rgba(255,170,0,0.2)' : 'rgba(0,255,170,0.2)'}`,
          borderRadius:8, padding:'.7rem 1rem', marginBottom:'1rem', fontSize:'.82rem',
          color: msg.type==='error' ? '#ff5050' : msg.type==='warning' ? '#ffaa00' : '#00ffaa'
        }}>
          {msg.type==='error' ? '⚠ ' : msg.type==='warning' ? '⏳ ' : '✓ '}{msg.text}
        </div>
      )}

      {/* Deposit tab */}
      {tab === 'deposit' && (
        <div style={{ maxWidth:520 }}>
          <div className="card" style={{ marginBottom:'1rem' }}>
            <div style={{ fontWeight:700, fontSize:'1rem', marginBottom:'1rem' }}>Deposit USDT</div>

            <div style={{ background:'rgba(0,212,255,0.04)', border:'1px solid rgba(0,212,255,0.12)', borderRadius:10, padding:'1rem', marginBottom:'1.25rem' }}>
              <div style={{ fontSize:'.82rem', color:'rgba(255,255,255,0.6)', marginBottom:'.75rem', lineHeight:'1.6' }}>
                Send <strong style={{ color:'#fff' }}>USDT (BEP-20)</strong> to the address below on the <strong style={{ color:'#fff' }}>BNB Smart Chain</strong> network. After sending, paste your transaction hash below.
              </div>
              <div style={{ display:'flex', alignItems:'center', gap:'.5rem', marginBottom:'.5rem', flexWrap:'wrap' }}>
                <span style={{ background:'rgba(243,186,47,0.12)', border:'1px solid rgba(243,186,47,0.25)', borderRadius:6, padding:'.15rem .5rem', fontSize:'.72rem', fontWeight:700, color:'#f3ba2f' }}>BNB Smart Chain</span>
                <span style={{ background:'rgba(0,212,255,0.08)', border:'1px solid rgba(0,212,255,0.2)', borderRadius:6, padding:'.15rem .5rem', fontSize:'.72rem', fontWeight:700, color:'#00d4ff' }}>BEP-20</span>
                <span style={{ background:'rgba(0,255,170,0.08)', border:'1px solid rgba(0,255,170,0.2)', borderRadius:6, padding:'.15rem .5rem', fontSize:'.72rem', fontWeight:700, color:'#00ffaa' }}>USDT</span>
              </div>
              <div style={{ display:'flex', gap:'1rem', alignItems:'flex-start', flexWrap:'wrap', marginBottom:'.6rem' }}>
                {qrDataUrl && (
                  <div style={{ flexShrink:0, textAlign:'center' }}>
                    <img src={qrDataUrl} alt="Deposit address QR code" width={112} height={112}
                      style={{ borderRadius:8, background:'#fff', padding:6 }} />
                    <div style={{ fontSize:'.66rem', color:'rgba(255,255,255,0.35)', marginTop:'.35rem', maxWidth:112 }}>
                      Or scan from Binance or your wallet app
                    </div>
                  </div>
                )}
                <div style={{ flex:1, minWidth:180 }}>
                  <div style={{ fontFamily:'monospace', fontSize:'.78rem', background:'rgba(255,255,255,0.04)', borderRadius:8, padding:'.65rem .85rem', wordBreak:'break-all', color:'rgba(255,255,255,0.8)', marginBottom:'.6rem' }}>
                    {masterWallet || 'Loading deposit address...'}
                  </div>
                  <button className="btn btn-secondary" style={{ fontSize:'.78rem', padding:'.3rem .75rem' }} onClick={() => copy(masterWallet)}>
                    {copied ? '✓ Copied!' : 'Copy Address'}
                  </button>
                </div>
              </div>
            </div>

            <div style={{ marginBottom:'1rem' }}>
              <div className="input-label">Transaction Hash (proof of payment)</div>
              <input className="input" placeholder="Paste your BSC tx hash here (0x...)" value={txHash} onChange={e => setTxHash(e.target.value)} />
              {txHash && txHash.startsWith('0x') && (
                <a href={`https://bscscan.com/tx/${txHash}`} target="_blank" rel="noreferrer"
                  style={{ fontSize:'.73rem', color:'#00d4ff', marginTop:'.3rem', display:'inline-block' }}>
                  🔍 Verify on BscScan →
                </a>
              )}
            </div>
            <div style={{ marginBottom:'1.25rem' }}>
              <div className="input-label">Amount Sent (USDT)</div>
              <input className="input" type="number" placeholder="e.g. 500" value={depositAmt} onChange={e => setDepositAmt(e.target.value)} />
            </div>

            <button className="btn btn-primary btn-full" onClick={submitDeposit} disabled={loading}>
              {loading ? <><span className="spinner" style={{width:14,height:14}} /> Submitting...</> : 'Submit Deposit'}
            </button>

            <div style={{ marginTop:'.75rem', fontSize:'.75rem', color:'rgba(255,255,255,0.25)', lineHeight:'1.5' }}>
              ⚠ Only send USDT on BNB Smart Chain (BEP-20). Sending on wrong network will result in loss of funds. Deposits credited within 30 minutes.
            </div>
          </div>
        </div>
      )}

      {/* Withdraw tab */}
      {tab === 'withdraw' && (
        <div style={{ maxWidth:520 }}>
          <div className="card">
            <div style={{ fontWeight:700, fontSize:'1rem', marginBottom:'1rem' }}>Withdraw USDT</div>

            <div style={{ marginBottom:'1rem' }}>
              <div className="input-label">Amount (USDT)</div>
              <input className="input" type="number" placeholder="Min $10" value={withdrawAmt} onChange={e => setWithdrawAmt(e.target.value)} />
              <div style={{ display:'flex', gap:'.4rem', marginTop:'.4rem' }}>
                {[25,50,75,100].map(pct => (
                  <button key={pct} onClick={() => setWithdrawAmt(((balance * pct) / 100).toFixed(2))}
                    style={{ flex:1, padding:'.2rem', background:'rgba(255,255,255,0.04)', border:'1px solid rgba(255,255,255,0.08)', borderRadius:6, color:'rgba(255,255,255,0.5)', fontSize:'.7rem', cursor:'pointer', fontFamily:'inherit' }}>
                    {pct}%
                  </button>
                ))}
              </div>
            </div>
            <div style={{ marginBottom:'1.25rem' }}>
              <div className="input-label">Destination USDT Address</div>
              <input className="input" placeholder="Your USDT wallet address" value={destAddr} onChange={e => setDestAddr(e.target.value)} />
            </div>

            <div style={{ background:'rgba(255,255,255,0.02)', borderRadius:8, padding:'.75rem', marginBottom:'1rem', fontSize:'.8rem' }}>
              <div style={{ display:'flex', justifyContent:'space-between', marginBottom:'.35rem' }}>
                <span className="muted">Amount</span><span>${parseFloat(withdrawAmt||0).toFixed(2)}</span>
              </div>
              <div style={{ display:'flex', justifyContent:'space-between', marginBottom:'.35rem' }}>
                <span className="muted">Fee</span><span>$1.00 USDT</span>
              </div>
              <div style={{ display:'flex', justifyContent:'space-between', paddingTop:'.35rem', borderTop:'1px solid rgba(255,255,255,0.06)', fontWeight:600 }}>
                <span>You receive</span><span style={{ color:'#00ffaa' }}>${Math.max(0, parseFloat(withdrawAmt||0)-1).toFixed(2)}</span>
              </div>
            </div>

            <button className="btn btn-primary btn-full" onClick={submitWithdraw} disabled={loading}>
              {loading ? <><span className="spinner" style={{width:14,height:14}} /> Processing...</> : 'Request Withdrawal'}
            </button>

            <div style={{ marginTop:'.75rem', fontSize:'.75rem', color:'rgba(255,255,255,0.25)', lineHeight:'1.5' }}>
              Withdrawals are processed within 24 hours. KYC required for amounts above $10,000.
            </div>
          </div>
        </div>
      )}

      {/* History tab */}
      {tab === 'history' && (
        <div className="card" style={{ padding:0 }}>
          {deposits.length === 0 ? (
            <div className="empty-state">No deposit history yet</div>
          ) : (
            <div className="table-wrap">
              <table className="rt">
                <thead>
                  <tr><th>Date</th><th>Amount</th><th>Network</th><th>TX Hash</th><th>Status</th></tr>
                </thead>
                <tbody>
                  {deposits.map(d => (
                    <tr key={d._id}>
                      <td data-label="Date" className="muted" style={{ fontSize:'.78rem' }}>{new Date(d.createdAt).toLocaleString()}</td>
                      <td data-label="Amount" style={{ fontWeight:600, color:'#00ffaa' }}>${d.amountUsdt?.toFixed(2)}</td>
                      <td data-label="Network" className="muted">{d.network}</td>
                      <td data-label="TX Hash" className="mono" style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.4)' }}>{d.txHash?.slice(0,16)}...</td>
                      <td data-label="Status"><span className={`badge ${d.status==='approved' ? 'badge-green' : d.status==='rejected' ? 'badge-red' : 'badge-yellow'}`}>{d.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </>
  );
}
