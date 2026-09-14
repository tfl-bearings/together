import Head from 'next/head';
import Link from 'next/link';

export default function Terms() {
  return (
    <>
      <Head>
        <title>Terms of Service | SnipeXTrade</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <style>{`
        *, *::before, *::after { box-sizing:border-box; margin:0; padding:0; }
        body { background:#060810; color:#fff; font-family:'Space Grotesk',sans-serif; }
        a { color:#00d4ff; }
        h1 { font-size:2rem; margin-bottom:1.5rem; }
        h2 { font-size:1.2rem; margin:2rem 0 .75rem; color:#00ffaa; }
        p, li { color:rgba(255,255,255,0.75); line-height:1.75; font-size:.95rem; margin-bottom:.75rem; }
        ul { padding-left:1.25rem; margin-bottom:1rem; }
        .wrap { max-width:760px; margin:0 auto; padding:5rem 2rem 4rem; }
        .note { background:rgba(255,170,0,0.06); border:1px solid rgba(255,170,0,0.2); border-radius:10px; padding:1rem; margin-bottom:2rem; font-size:.85rem; color:rgba(255,200,120,0.9); }
      `}</style>
      <div className="wrap">
        <Link href="/">&larr; Back</Link>
        <h1>Terms of Service</h1>
        <div className="note">
          Draft skeleton — not reviewed by a lawyer. Have this reviewed by qualified legal counsel in every jurisdiction you plan to operate in before launch. Bracketed items need your input.
        </div>

        <h2>1. Nature of the service</h2>
        <p>SnipeXTrade OTC ("the Platform") is a custodial trading service. By depositing funds you are transferring custody of those funds to SnipeXTrade, and you are relying on SnipeXTrade to maintain accurate records of your balance and to honor withdrawal requests in accordance with these Terms and the Risk Disclaimer.</p>

        <h2>2. Account balance and ledger</h2>
        <p>Your account balance is an internal record maintained by SnipeXTrade. It does not represent a specific, segregated, on-chain allocation of funds held on your behalf unless explicitly stated otherwise.</p>

        <h2>3. Trade execution</h2>
        <p>All trades are executed bilaterally between you and SnipeXTrade at a quoted price. SnipeXTrade is the counterparty to every trade you open on the Platform.</p>

        <h2>4. Withdrawals</h2>
        <p>Withdrawal requests are subject to manual review. SnipeXTrade may request additional identity verification (KYC) for withdrawals above [$10,000] or where fraud is suspected. SnipeXTrade aims to process withdrawal requests within [24 hours] but does not guarantee a specific processing time.</p>

        <h2>5. Account restrictions</h2>
        <p>SnipeXTrade may freeze an account, restrict trading, or restrict withdrawals where it reasonably suspects fraud, violation of these Terms, money laundering, or a legal or regulatory obligation to do so. [Insert process for user notification and appeal.]</p>

        <h2>6. No guarantee of profit</h2>
        <p>Trading involves risk of loss. SnipeXTrade does not guarantee profits and is not liable for trading losses arising from normal use of the Platform.</p>

        <h2>7. Fees</h2>
        <p>[List spread, withdrawal fee, overnight/financing fee, and any other fees, matching what's actually charged in the code — e.g. current withdrawal fee and spread percentage.]</p>

        <h2>8. Governing law and dispute resolution</h2>
        <p>[Insert jurisdiction, governing law, and dispute resolution process — this has real consequences for what licensing applies to you and needs a lawyer's input, not a template.]</p>

        <h2>9. Changes to these terms</h2>
        <p>SnipeXTrade may update these Terms from time to time. [Insert notice process.]</p>
      </div>
    </>
  );
}
