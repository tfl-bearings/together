import PublicLayout from '../components/PublicLayout';
import { COPY } from '../lib/siteCopy';

export default function Terms(props) {
  return (
    <PublicLayout {...props} title="Terms of Service">
      <div className="legal-doc">
        <h1>Terms of Service</h1>
        <div className="note">
          Draft skeleton — not reviewed by a lawyer. Have this reviewed by qualified legal counsel in every jurisdiction you plan to operate in before launch. Bracketed items need your input.
        </div>

        <h2>1. Nature of the service</h2>
        <p>Bitget FX Markets ("the Platform") is a custodial trading service. By depositing funds you are transferring custody of those funds to Bitget FX Markets, and you are relying on Bitget FX Markets to maintain accurate records of your balance and to honor withdrawal requests in accordance with these Terms and the Risk Disclaimer.</p>

        <h2>2. Account balance and ledger</h2>
        <p>Your account balance is an internal record maintained by Bitget FX Markets. It does not represent a specific, segregated, on-chain allocation of funds held on your behalf unless explicitly stated otherwise.</p>

        <h2>3. Trade execution</h2>
        <p>{COPY.termsExecution}</p>

        <h2>4. Withdrawals</h2>
        <p>Withdrawal requests are subject to manual review. Bitget FX Markets may request additional identity verification (KYC) for withdrawals above [$10,000] or where fraud is suspected. Bitget FX Markets aims to process withdrawal requests within [24 hours] but does not guarantee a specific processing time.</p>

        <h2>5. Account restrictions</h2>
        <p>Bitget FX Markets may freeze an account, restrict trading, or restrict withdrawals where it reasonably suspects fraud, violation of these Terms, money laundering, or a legal or regulatory obligation to do so. [Insert process for user notification and appeal.]</p>

        <h2>6. No guarantee of profit</h2>
        <p>Trading involves risk of loss. Bitget FX Markets does not guarantee profits and is not liable for trading losses arising from normal use of the Platform.</p>

        <h2>7. Fees</h2>
        <p>[List spread, withdrawal fee, overnight/financing fee, and any other fees, matching what's actually charged in the code — e.g. current withdrawal fee and spread percentage.]</p>

        <h2>8. Governing law and dispute resolution</h2>
        <p>[Insert jurisdiction, governing law, and dispute resolution process — this has real consequences for what licensing applies to you and needs a lawyer's input, not a template.]</p>

        <h2>9. Changes to these terms</h2>
        <p>Bitget FX Markets may update these Terms from time to time. [Insert notice process.]</p>
      </div>
    </PublicLayout>
  );
}
