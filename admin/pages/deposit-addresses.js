import { useState, useEffect } from 'react';
import Head from 'next/head';

export default function DepositAddresses() {
  const [addresses, setAddresses] = useState({});
  const [networks, setNetworks] = useState({});
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');

  const fetchData = async () => {
    const res = await fetch('/api/deposit-addresses');
    const d = await res.json();
    setAddresses(d.addresses || {});
    setNetworks(d.networks || {});
    setDrafts(d.addresses || {});
    setLoading(false);
  };

  useEffect(() => { fetchData(); }, []);

  const save = async (network) => {
    const address = (drafts[network] || '').trim();
    setBusy(network);
    const res = await fetch('/api/deposit-addresses', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ network, address }),
    });
    const d = await res.json();
    setMsg(d.success ? `✓ ${network} address updated — live across the platform immediately, no redeploy needed.` : `Error: ${d.error}`);
    if (d.success) setAddresses(d.addresses);
    setBusy('');
    setTimeout(() => setMsg(''), 5000);
  };

  return (
    <>
      <Head><title>Deposit Addresses | Bitget FX Markets Admin</title></Head>
      <div className="page-title">Deposit Addresses</div>
      <p style={{ color:'rgba(255,255,255,0.45)', fontSize:'.85rem', marginBottom:'1.5rem', maxWidth:600 }}>
        These are the addresses users are told to send USDT to, and the address deposit verification checks incoming transactions against. Changing one here takes effect immediately across the whole platform — no redeploy required.
      </p>

      {msg && <div style={{ background: msg.startsWith('Error')?'rgba(255,80,80,0.06)':'rgba(0,255,170,0.06)', border:`1px solid ${msg.startsWith('Error')?'rgba(255,80,80,0.2)':'rgba(0,255,170,0.2)'}`, borderRadius:8, padding:'.65rem 1rem', marginBottom:'1rem', fontSize:'.82rem', color: msg.startsWith('Error')?'#ff5050':'#00ffaa' }}>{msg}</div>}

      {loading ? (
        <div className="empty-state">Loading...</div>
      ) : (
        <div style={{ display:'flex', flexDirection:'column', gap:'1rem', maxWidth:600 }}>
          {Object.entries(networks).map(([key, net]) => (
            <div key={key} className="card">
              <div style={{ fontWeight:700, marginBottom:'.75rem' }}>{net.label}</div>
              <div style={{ display:'flex', gap:'.5rem' }}>
                <input className="input" style={{ fontFamily:'monospace', fontSize:'.85rem' }}
                  placeholder={`Enter your ${net.label} deposit address`}
                  value={drafts[key] || ''}
                  onChange={e => setDrafts({ ...drafts, [key]: e.target.value })} />
                <button className="btn btn-primary" disabled={busy===key} onClick={() => save(key)}>
                  {busy===key ? '...' : 'Save'}
                </button>
              </div>
              {addresses[key] && (
                <div style={{ fontSize:'.72rem', color:'rgba(255,255,255,0.3)', marginTop:'.5rem', fontFamily:'monospace' }}>
                  Currently live: {addresses[key]}
                </div>
              )}
              {!addresses[key] && (
                <div style={{ fontSize:'.72rem', color:'#ffaa00', marginTop:'.5rem' }}>
                  ⚠ Not configured — deposits on this network will be rejected until set.
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
