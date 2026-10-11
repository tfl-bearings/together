import { connectToDatabase } from '../../lib/mongodb';
import { requireAdmin } from '../../lib/middleware';

// One lightweight call that powers the sidebar "needs attention" badges, so the
// admin can see where something is waiting without opening every tab. Each number
// is what that section's own page treats as its pending/unread queue:
//   withdrawals / deposits / claims -> status 'pending'
//   kyc -> a pending kyc_submissions row
//   support -> a ticket with an unread customer message (unreadForAdmin)
//   referrals -> a user whose referralStatus is 'pending'
// Keyed by the nav href so the sidebar can look each one up directly.
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const session = await requireAdmin(req, res);
  if (!session) return;

  try {
    const { db } = await connectToDatabase();
    const [withdrawals, deposits, kyc, support, referrals, claims] = await Promise.all([
      db.collection('withdrawals').countDocuments({ status: 'pending' }),
      db.collection('deposits').countDocuments({ status: 'pending' }),
      db.collection('kyc_submissions').countDocuments({ status: 'pending' }),
      db.collection('support_tickets').countDocuments({ unreadForAdmin: true }),
      db.collection('users').countDocuments({ referralStatus: 'pending' }),
      db.collection('bot_claims').countDocuments({ status: 'pending' }),
    ]);

    return res.status(200).json({
      counts: {
        '/withdrawals': withdrawals,
        '/deposits': deposits,
        '/kyc': kyc,
        '/support': support,
        '/referral-applications': referrals,
        '/bot-claims': claims,
      },
    });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
