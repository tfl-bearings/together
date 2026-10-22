import nodemailer from 'nodemailer';
import { SUPPORT_EMAIL } from './siteInfo';

// Outgoing email (password resets). Configure in Vercel:
//   SMTP_HOST   e.g. smtp.resend.com, smtp-relay.brevo.com, mail.privateemail.com
//   SMTP_PORT   465 (TLS, default) or 587 (STARTTLS)
//   SMTP_USER / SMTP_PASS   the provider's SMTP login
//   MAIL_FROM   optional, default "Bitget FX Markets <support@bitgetfxmarkets.com>";
//               the provider must have this sender's domain verified
// bitgetfxmarkets.com mail is Namecheap forwarding (receive only), so sending
// needs one of those providers. Without SMTP settings nothing is sent and the
// reset form says so instead of pretending.

export function mailConfigured() {
  return !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

const mailFrom = () => process.env.MAIL_FROM || `Bitget FX Markets <${SUPPORT_EMAIL}>`;

// Only plain addresses are mailed. Anything with quotes, brackets, commas or
// comments is refused rather than handed to an address parser.
const SAFE_ADDRESS = /^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}$/;
export const isMailableAddress = a => typeof a === 'string' && a.length <= 254 && SAFE_ADDRESS.test(a);

let transporter = null;
function getTransporter() {
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT) || 465;
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      requireTLS: port !== 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
  }
  return transporter;
}

// Sends one message to one address. Throws if mail isn't configured, the
// address isn't a plain address, or the SMTP server refuses it.
export async function sendMail({ to, subject, text, html }) {
  if (!mailConfigured()) throw new Error('Outgoing email is not configured');
  if (!isMailableAddress(to)) throw new Error('Refusing to send to a non-plain address');
  return getTransporter().sendMail({
    from: mailFrom(),
    to: { name: '', address: to },
    replyTo: SUPPORT_EMAIL,
    subject,
    text,
    html,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
}
