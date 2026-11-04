import PublicLayout from '../components/PublicLayout';
import Link from 'next/link';
import { SUPPORT_EMAIL } from '../lib/siteInfo';

export default function RefundPolicy(props) {
  return (
    <PublicLayout {...props} title="Refund Policy">
      <div className="legal-doc">
        <h1>Refund Policy</h1>
        <div className="note">
          Draft skeleton — not reviewed by a lawyer. Have this reviewed by qualified legal counsel before launch, and make sure it matches your Terms of Service and what the code actually does. Bracketed items need your input.
        </div>

        <h2>1. Trading outcomes are not refundable</h2>
        <p>Trades settle at live market prices. Profits and losses from your own trading are final and are not refundable. Bitway FX Markets does not reimburse trading losses.</p>

        <h2>2. Deposits</h2>
        <p>Deposits credited to your balance are your funds and can be withdrawn (subject to the withdrawal process and any applicable fees), minus any amounts used in trades or fees. We do not "refund" a deposit separately from the normal withdrawal flow.</p>

        <h2>3. Withdrawals</h2>
        <p>Withdrawal requests are reviewed before release and a flat network/processing fee may apply. If a withdrawal is rejected during review, the requested amount (including the fee) is returned to your account balance. See the <Link href="/risk-disclaimer">Risk Disclaimer</Link> for timing and discretion.</p>

        <h2>4. AlgoBot subscription</h2>
        <p>The AlgoBot subscription is billed per 30-day period from your AlgoBot balance. Cancelling stops future renewals but the current paid period is non-refundable. [Confirm whether any pro-rata exceptions apply.]</p>

        <h2>5. Erroneous or duplicate charges</h2>
        <p>If you believe you were charged in error (for example a duplicate subscription charge), contact support with details and we will investigate and correct genuine errors. [Insert the window and process for raising a billing dispute.]</p>

        <h2>6. Contact</h2>
        <p>For refund or billing questions, contact <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p>

        <p style={{ marginTop:'2rem', fontSize:'.85rem' }}>See also our <Link href="/terms">Terms of Service</Link> and <Link href="/privacy">Privacy Policy</Link>.</p>
      </div>
    </PublicLayout>
  );
}
