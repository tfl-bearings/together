import { useState, useEffect } from 'react';
import { useRouter } from 'next/router';
import Head from 'next/head';
import Icon from '../components/Icon';
import { MIN_WITHDRAWAL_USDT as MIN_WITHDRAWAL } from '../lib/limits';

const MSG_STYLE = {
  error: { cls: 'alert-danger', icon: 'alert' },
  warning: { cls: 'alert-warning', icon: 'hourglass' },
  success: { cls: 'alert-success', icon: 'check' },
};

// The minimum comes from lib/limits, the same constant withdraw.js enforces, and
// the fee is loaded from /api/trading-config, the same setting withdraw.js
// charges. They only drive UI hints and button state; the server re-checks all.
// withdraw.js takes amount + fee from the balance and the full amount is sent.
const EVM_ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const usd2 = n => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Payment screenshots are re-encoded as JPEG (longest side 2000px) before
// upload: phone images run to several MB and Vercel refuses requests over
// 4.5 MB. /api/deposit accepts up to 4 MB of data URL.
const MAX_UPLOAD_CHARS = 3.5 * 1024 * 1024;
async function shrinkImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const scale = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.88, 0.75, 0.6, 0.45]) {
      const data = canvas.toDataURL('image/jpeg', quality);
      if (data.length <= MAX_UPLOAD_CHARS) return data;
    }
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function WalletPage({ walletAddress, walletConnected, onConnect }) {
  const router = useRouter();
  const [tab, setTab] = useState('deposit');

  useEffect(() => {
    if (router.query.tab === 'withdraw' || router.query.tab === 'deposit') setTab(router.query.tab);
  }, [router.query.tab]);

  // balance = what can be withdrawn now (free margin, never cash backing an open
  // loss); accountBalance = the Exness-style Balance the trade page shows.
  const [balance, setBalance] = useState(0);
  const [accountBalance, setAccountBalance] = useState(0);
  const applyAccount = (d) => {
    setBalance(d.account?.withdrawable ?? d.balance ?? 0);
    setAccountBalance(d.account?.balance ?? d.balance ?? 0);
  };
  const [deposits, setDeposits] = useState([]);
  const [txHash, setTxHash] = useState('');
  const [depositAmt, setDepositAmt] = useState('');
  const [withdrawAmt, setWithdrawAmt] = useState('');
  const [destAddr, setDestAddr] = useState('');
  const [masterWallet, setMasterWallet] = useState('');
  const [tronWallet, setTronWallet] = useState('');
  const [depNetwork, setDepNetwork] = useState('BSC');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState({ type:'', text:'' });
  const [copied, setCopied] = useState(false);
  const [screenshot, setScreenshot] = useState(null);
  const [screenshotPreview, setScreenshotPreview] = useState('');

  const activeDepositAddr = depNetwork === 'TRON' ? tronWallet : masterWallet;

  useEffect(() => {
    if (!activeDepositAddr) { setQrDataUrl(''); return; }
    let cancelled = false;
    import('qrcode').then(QRCode => {
      QRCode.toDataURL(activeDepositAddr, { width: 176, margin: 1, color: { dark: '#000000', light: '#ffffff' } })
        .then(url => { if (!cancelled) setQrDataUrl(url); })
        .catch(() => {});
    });
    return () => { cancelled = true; };
  }, [activeDepositAddr]);

  useEffect(() => {
    if (!walletAddress) return;
    fetch(`/api/dashboard?wallet=${walletAddress}`).then(r => r.json()).then(applyAccount).catch(() => {});
    fetch(`/api/deposit?wallet=${walletAddress}`).then(r => r.json()).then(d => {
      setDeposits(d.deposits || []);
      setMasterWallet(d.masterWallet || '');
      setTronWallet(d.tronWallet || '');
    }).catch(() => {});
  }, [walletAddress]);

  // null until loaded: withdrawing stays disabled rather than quoting a guessed fee.
  const [withdrawFee, setWithdrawFee] = useState(null);
  useEffect(() => {
    fetch('/api/trading-config').then(r => r.json()).then(d => {
      if (typeof d.withdrawalFeeUsdt === 'number') setWithdrawFee(d.withdrawalFeeUsdt);
    }).catch(() => {});
  }, []);

  const copy = (text) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleScreenshot = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';   // picking the same file again still fires onChange
    if (!file) return;
    if (!file.type.startsWith('image/')) { setMsg({ type:'error', text:'Please upload an image file (PNG or JPG).' }); return; }
    if (file.size > 25 * 1024 * 1024) { setMsg({ type:'error', text:'That image is over 25 MB. Please upload a screenshot instead of the original photo.' }); return; }
    const data = await shrinkImage(file).catch(() => null);
    if (!data) { setMsg({ type:'error', text:'That image could not be read. Please upload a PNG or JPG screenshot.' }); return; }
    setScreenshot(data); setScreenshotPreview(data);
    if (msg.type === 'error') setMsg({ type:'', text:'' });
  };

  const submitDeposit = async () => {
    if (!(parseFloat(depositAmt) > 0)) { setMsg({ type:'error', text:'Enter the amount of USDT you sent.' }); return; }
    if (!txHash.trim() && !screenshot) { setMsg({ type:'error', text:'Add the transaction hash or upload a payment screenshot.' }); return; }
    setLoading(true); setMsg({ type:'', text:'' });
    try {
      const res = await fetch('/api/deposit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ walletAddress, txHash: txHash.trim(), amountUsdt: parseFloat(depositAmt), network: depNetwork === 'TRON' ? 'TRON (TRC-20)' : 'BNB Smart Chain (BEP-20)', screenshot: screenshot || undefined }),
      });
      const d = await res.json();
      if (d.success) {
        if (d.autoVerified) {
          setMsg({ type:'success', text: `✓ Auto-verified! $${d.credited?.toFixed(2)} USDT credited to your balance instantly.` });
          fetch(`/api/dashboard?wallet=${walletAddress}`).then(r => r.json()).then(applyAccount);
        } else {
          setMsg({ type:'warning', text: d.message });
        }
        setTxHash(''); setDepositAmt(''); setScreenshot(null); setScreenshotPreview('');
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
        fetch(`/api/dashboard?wallet=${walletAddress}`).then(r => r.json()).then(applyAccount);
      } else {
        setMsg({ type:'error', text: d.error });
      }
    } catch (_) { setMsg({ type:'error', text:'Network error' }); }
    setLoading(false);
  };

  if (!walletConnected) {
    return (
      <div className="gate">
        <div className="empty-state">
          <div className="empty-icon"><Icon name="wallet" size={22} /></div>
          <div className="empty-title">Sign up to manage funds</div>
          Deposit and withdraw USDT
          <div><button className="btn btn-primary" onClick={onConnect}>Sign Up</button></div>
        </div>
      </div>
    );
  }

  const tone = MSG_STYLE[msg.type] || MSG_STYLE.success;

  // Withdrawal pre-checks — same rules the server enforces, surfaced before submit.
  const feeKnown = typeof withdrawFee === 'number';
  const fee = feeKnown ? withdrawFee : 0;
  const wdAmt = parseFloat(withdrawAmt || 0);
  const wdTotal = wdAmt + fee;                 // what leaves the balance
  const maxWithdraw = Math.max(0, balance - fee);
  const destTrim = destAddr.trim();
  const wdBelowMin = withdrawAmt !== '' && wdAmt > 0 && wdAmt < MIN_WITHDRAWAL;
  const wdInsufficient = feeKnown && wdAmt > 0 && wdTotal > balance;
  const wdBadAddr = destTrim.length > 0 && !EVM_ADDRESS.test(destTrim);
  const wdError = wdBelowMin
    ? `Minimum withdrawal is $${MIN_WITHDRAWAL} USDT.`
    : wdInsufficient
      ? `You can withdraw up to $${usd2(maxWithdraw)} right now (after the $${usd2(fee)} fee; open positions' losses must stay covered), but you requested $${usd2(wdAmt)}.`
      : wdBadAddr
        ? 'Enter a valid BEP-20 (BSC) address — it starts with 0x and is 42 characters.'
        : '';
  const canWithdraw = feeKnown && wdAmt >= MIN_WITHDRAWAL && wdTotal <= balance && EVM_ADDRESS.test(destTrim) && !loading;

  return (
    <>
      <Head><title>Wallet | Bitget FX Markets</title></Head>

      <div className="page-head">
        <div>
          <h1 className="page-title">Wallet</h1>
          <div className="page-sub">Deposit and withdraw USDT</div>
        </div>
        <div className="pill">Balance <strong>${accountBalance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong> USDT</div>
      </div>

      {/* Tab switcher */}
      <div className="seg" role="tablist" aria-label="Wallet" style={{ marginBottom:'1.25rem' }}>
        {['deposit', 'withdraw', 'history'].map(t => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? 'active' : ''}
            onClick={() => { setTab(t); setMsg({ type:'', text:'' }); }} style={{ textTransform:'capitalize' }}>
            {t}
          </button>
        ))}
      </div>

      {msg.text && (
        <div className={`alert ${tone.cls}`} role="status" style={{ maxWidth:560 }}>
          <Icon name={tone.icon} size={17} />
          <div className="alert-body">{msg.text}</div>
        </div>
      )}

      {/* Deposit tab */}
      {tab === 'deposit' && (
        <div style={{ maxWidth:560 }}>
          <div className="card">
            <div className="section-title" style={{ marginBottom:'1rem' }}>Deposit USDT</div>

            {/* Network selector */}
            <div className="seg" role="group" aria-label="Deposit network" style={{ marginBottom:'1rem' }}>
              <button type="button" className={depNetwork === 'BSC' ? 'active' : ''} onClick={() => setDepNetwork('BSC')}>BEP-20 (BSC)</button>
              <button type="button" className={depNetwork === 'TRON' ? 'active' : ''} onClick={() => setDepNetwork('TRON')}>TRC-20 (Tron)</button>
            </div>

            <div style={{ background:'var(--surface)', border:'1px solid var(--border)', borderRadius:14, padding:'1rem', marginBottom:'1.25rem' }}>
              <div style={{ display:'flex', alignItems:'center', gap:'.4rem', marginBottom:'.75rem', flexWrap:'wrap' }}>
                {depNetwork === 'BSC' ? (
                  <><span className="badge badge-yellow">BNB Smart Chain</span><span className="badge badge-blue">BEP-20</span></>
                ) : (
                  <><span className="badge badge-red">Tron Network</span><span className="badge badge-blue">TRC-20</span></>
                )}
                <span className="badge badge-green">USDT</span>
              </div>
              <div style={{ fontSize:'.8125rem', color:'var(--text2)', marginBottom:'1rem', lineHeight:1.6 }}>
                {depNetwork === 'BSC'
                  ? <>Send <strong style={{ color:'var(--text)' }}>USDT (BEP-20)</strong> to the address below on the <strong style={{ color:'var(--text)' }}>BNB Smart Chain</strong> network.</>
                  : <>Send <strong style={{ color:'var(--text)' }}>USDT (TRC-20)</strong> to the address below on the <strong style={{ color:'var(--text)' }}>Tron</strong> network.</>
                } After sending, paste your transaction hash below.
              </div>
              <div style={{ display:'flex', gap:'1rem', alignItems:'flex-start', flexWrap:'wrap' }}>
                {qrDataUrl && (
                  <div style={{ flexShrink:0, textAlign:'center' }}>
                    <img src={qrDataUrl} alt="Deposit address QR code" width={112} height={112}
                      style={{ display:'block', borderRadius:12, background:'#fff', padding:6, border:'1px solid var(--border)' }} />
                    <div style={{ fontSize:'.68rem', color:'var(--text3)', marginTop:'.4rem', maxWidth:112, lineHeight:1.4 }}>
                      Or scan from your wallet app
                    </div>
                  </div>
                )}
                <div style={{ flex:1, minWidth:200 }}>
                  <div className="input-label">Deposit address</div>
                  <div className="code-box" style={{ marginBottom:'.6rem', background:'var(--surface2)' }}>
                    {activeDepositAddr || 'Loading deposit address...'}
                  </div>
                  <button className="btn btn-secondary btn-sm" onClick={() => copy(activeDepositAddr)} disabled={!activeDepositAddr}>
                    <Icon name={copied ? 'check' : 'copy'} size={15} /> {copied ? 'Copied' : 'Copy address'}
                  </button>
                </div>
              </div>
            </div>

            <div style={{ marginBottom:'1rem' }}>
              <label className="input-label" htmlFor="dep-hash" style={{ display:'block' }}>Transaction hash <span style={{ color:'var(--text3)', fontWeight:400 }}>(optional if you upload a screenshot)</span></label>
              <input id="dep-hash" className="input mono" placeholder={depNetwork === 'TRON' ? 'Paste your TRC-20 tx hash here' : 'Paste your BSC tx hash here (0x...)'} value={txHash} onChange={e => setTxHash(e.target.value)} />
              {txHash && depNetwork === 'BSC' && txHash.startsWith('0x') && (
                <a href={`https://bscscan.com/tx/${txHash}`} target="_blank" rel="noreferrer"
                  style={{ fontSize:'.75rem', color:'var(--info)', marginTop:'.4rem', display:'inline-flex', alignItems:'center', gap:'.3rem', fontWeight:500 }}>
                  Verify on BscScan <Icon name="external" size={13} />
                </a>
              )}
              {txHash && depNetwork === 'TRON' && /^[a-fA-F0-9]{64}$/.test(txHash.trim()) && (
                <a href={`https://tronscan.org/#/transaction/${txHash.trim()}`} target="_blank" rel="noreferrer"
                  style={{ fontSize:'.75rem', color:'var(--info)', marginTop:'.4rem', display:'inline-flex', alignItems:'center', gap:'.3rem', fontWeight:500 }}>
                  Verify on TronScan <Icon name="external" size={13} />
                </a>
              )}
            </div>
            <div style={{ marginBottom:'1.25rem' }}>
              <label className="input-label" htmlFor="dep-amt" style={{ display:'block' }}>Amount sent (USDT)</label>
              <input id="dep-amt" className="input mono" type="number" placeholder="e.g. 500" value={depositAmt} onChange={e => setDepositAmt(e.target.value)} />
            </div>

            <div style={{ marginBottom:'1.25rem' }}>
              <label className="input-label" htmlFor="dep-screenshot" style={{ display:'block' }}>
                Payment screenshot <span style={{ color:'var(--text3)', fontWeight:400 }}>{txHash.trim() ? '(optional)' : '(required without a transaction hash)'}</span>
              </label>
              <div style={{ fontSize:'.75rem', color:'var(--text3)', marginBottom:'.5rem', lineHeight:1.5 }}>
                Show the amount, our deposit address and the time. Without a hash, your deposit is checked by hand before it is credited.
              </div>
              <div style={{ display:'flex', alignItems:'center', gap:'.75rem', flexWrap:'wrap' }}>
                <label htmlFor="dep-screenshot" style={{
                  display:'inline-flex', alignItems:'center', gap:'.4rem', padding:'.55rem 1rem',
                  background:'var(--surface)', border:'1px dashed var(--border)', borderRadius:10,
                  cursor:'pointer', fontSize:'.8125rem', color:'var(--text2)', transition:'border-color .15s' }}>
                  <Icon name="plus" size={15} /> {screenshot ? 'Change screenshot' : 'Upload screenshot'}
                </label>
                <input id="dep-screenshot" type="file" accept="image/png,image/jpeg,image/webp" onChange={handleScreenshot} style={{ display:'none' }} />
                {screenshotPreview && (
                  <div style={{ position:'relative', display:'inline-block' }}>
                    <img src={screenshotPreview} alt="Payment proof" style={{ height:64, borderRadius:8, border:'1px solid var(--border)' }} />
                    <button type="button" onClick={() => { setScreenshot(null); setScreenshotPreview(''); }} className="icon-btn"
                      style={{ position:'absolute', top:-6, right:-6, width:20, height:20, borderRadius:'50%', background:'var(--danger)', color:'#fff', display:'flex', alignItems:'center', justifyContent:'center' }}
                      aria-label="Remove screenshot"><Icon name="close" size={12} /></button>
                  </div>
                )}
              </div>
            </div>

            <button className="btn btn-primary btn-full" onClick={submitDeposit} disabled={loading}>
              {loading ? <><span className="spinner" style={{width:14,height:14}} /> Submitting...</> : 'Submit Deposit'}
            </button>

            <div className="alert alert-warning" style={{ marginTop:'1rem', marginBottom:0, fontSize:'.75rem' }}>
              <Icon name="alert" size={15} />
              <div className="alert-body">Only send USDT on the network you selected ({depNetwork === 'TRON' ? 'TRC-20' : 'BEP-20'}). Sending on the wrong network will result in loss of funds. Deposits are credited within 30 minutes.</div>
            </div>
          </div>
        </div>
      )}

      {/* Withdraw tab */}
      {tab === 'withdraw' && (
        <div style={{ maxWidth:560 }}>
          <div className="card">
            <div className="section-title" style={{ marginBottom:'1rem' }}>Withdraw USDT</div>

            <div style={{ marginBottom:'1rem' }}>
              <div style={{ display:'flex', alignItems:'baseline', justifyContent:'space-between', gap:'.5rem' }}>
                <label className="input-label" htmlFor="wd-amt" style={{ marginBottom:'.4rem' }}>Amount (USDT)</label>
                <span style={{ fontSize:'.75rem', color:'var(--text2)' }}>Available <strong className="num" style={{ color:'var(--text)' }}>${usd2(balance)}</strong></span>
              </div>
              <input id="wd-amt" className="input mono" type="number" min={MIN_WITHDRAWAL} placeholder={`Min $${MIN_WITHDRAWAL}`} value={withdrawAmt}
                onChange={e => setWithdrawAmt(e.target.value)}
                aria-invalid={wdBelowMin || wdInsufficient} style={(wdBelowMin || wdInsufficient) ? { borderColor:'var(--danger)' } : undefined} />
              <div style={{ display:'flex', gap:'.4rem', marginTop:'.5rem' }}>
                {[25,50,75,100].map(pct => (
                  <button key={pct} type="button" className="chip"
                    onClick={() => setWithdrawAmt((pct === 100 ? maxWithdraw : (balance * pct) / 100).toFixed(2))}>
                    {pct === 100 ? 'Max' : `${pct}%`}
                  </button>
                ))}
              </div>
            </div>
            <div style={{ marginBottom:'1.25rem' }}>
              <label className="input-label" htmlFor="wd-dest" style={{ display:'block' }}>Destination USDT address</label>
              <input id="wd-dest" className="input mono" placeholder="0x… BEP-20 address" value={destAddr} onChange={e => setDestAddr(e.target.value)}
                aria-invalid={wdBadAddr} style={wdBadAddr ? { borderColor:'var(--danger)' } : undefined} />
            </div>

            <div className="num" style={{ background:'var(--surface)', border:'1px solid var(--border)', borderRadius:12, padding:'.85rem .95rem', marginBottom:'1rem', fontSize:'.8125rem' }}>
              <div style={{ display:'flex', justifyContent:'space-between', marginBottom:'.4rem' }}>
                <span className="muted">You receive</span><span style={{ color:'var(--accent)' }}>${usd2(Math.max(0, wdAmt))}</span>
              </div>
              <div style={{ display:'flex', justifyContent:'space-between', marginBottom:'.4rem' }}>
                <span className="muted">Fee</span><span>{feeKnown ? `$${usd2(fee)} USDT` : '—'}</span>
              </div>
              <div style={{ display:'flex', justifyContent:'space-between', paddingTop:'.5rem', borderTop:'1px solid var(--border)', fontWeight:600 }}>
                <span>Taken from your balance</span><span>{feeKnown ? `$${usd2(Math.max(0, wdAmt) + fee)}` : '—'}</span>
              </div>
            </div>

            {wdError && (
              <div className="alert alert-danger" role="alert" style={{ marginBottom:'1rem' }}>
                <Icon name="alert" size={16} /><div className="alert-body">{wdError}</div>
              </div>
            )}

            <button className="btn btn-primary btn-full" onClick={submitWithdraw} disabled={!canWithdraw}>
              {loading ? <><span className="spinner" style={{width:14,height:14}} /> Processing...</> : 'Request Withdrawal'}
            </button>

            <div style={{ marginTop:'.85rem', fontSize:'.75rem', color:'var(--text3)', lineHeight:1.55 }}>
              Withdrawals are processed within 24 hours. KYC required for amounts above $10,000.
            </div>
          </div>
        </div>
      )}

      {/* History tab */}
      {tab === 'history' && (
        <div className="card" style={{ padding:0, overflow:'hidden' }}>
          {deposits.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon"><Icon name="inbox" size={20} /></div>
              No deposit history yet
            </div>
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
                      <td data-label="Amount" className="mono" style={{ fontWeight:600 }}>${d.amountUsdt?.toFixed(2)}</td>
                      <td data-label="Network" className="muted">{d.network}</td>
                      <td data-label="TX Hash" className="mono" style={{ fontSize:'.75rem', color:'var(--text3)' }}>{d.txHash ? `${d.txHash.slice(0,16)}...` : (d.hasScreenshot ? 'Screenshot sent' : '—')}</td>
                      <td data-label="Status"><span className={`badge ${d.status==='approved' ? 'badge-green' : d.status==='rejected' ? 'badge-red' : 'badge-yellow'}`} style={{ textTransform:'capitalize' }}>{d.status}</span></td>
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
