import { connectToDatabase } from '../../lib/mongodb';
import { requireAdmin } from '../../lib/middleware';
import { ObjectId } from 'mongodb';

// Support tickets, admin side. Replies written here appear in the customer's own
// Support page on the main site — nothing is emailed.
//
// GET  ?status=open|in_progress|resolved|closed   -> the list (with unread counts)
// POST { action: 'reply' }    -> adds your reply to the conversation
// POST { action: 'status' }   -> changes the status
// POST { action: 'note' }     -> private note, never shown to the customer

const MAX_REPLY = 4000;
const MAX_THREAD = 100;
const STATUSES = ['open', 'in_progress', 'resolved', 'closed'];

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const session = await requireAdmin(req, res);
  if (!session) return;

  try {
    const { db } = await connectToDatabase();
    const tickets = db.collection('support_tickets');
    const now = new Date();

    if (req.method === 'GET') {
      const status = STATUSES.includes(req.query.status) ? req.query.status : null;
      const list = await tickets.find(status ? { status } : {}).sort({ lastMessageAt: -1, createdAt: -1 }).limit(100).toArray();
      const counts = {};
      for (const s of STATUSES) counts[s] = await tickets.countDocuments({ status: s });
      counts.unread = await tickets.countDocuments({ unreadForAdmin: true });
      return res.status(200).json({
        counts,
        tickets: list.map(t => ({
          _id: String(t._id),
          ref: t.ref || '',
          name: t.name, email: t.email, subject: t.subject, status: t.status,
          walletAddress: t.walletAddress || null,
          adminNote: t.adminNote || '',
          unread: !!t.unreadForAdmin,
          createdAt: t.createdAt,
          lastMessageAt: t.lastMessageAt || t.createdAt,
          // Tickets created before threads existed still show their original message.
          messages: Array.isArray(t.messages) && t.messages.length
            ? t.messages.map(m => ({ from: m.from, body: m.body, at: m.at, by: m.by || null }))
            : [{ from: 'customer', body: t.message || '', at: t.createdAt }],
        })),
      });
    }

    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

    const { action, ticketId } = req.body || {};
    if (typeof ticketId !== 'string' || !/^[0-9a-f]{24}$/i.test(ticketId)) return res.status(400).json({ error: 'Invalid ticket.' });
    const _id = new ObjectId(ticketId);

    if (action === 'reply') {
      const text = String(req.body.message ?? '').trim().slice(0, MAX_REPLY);
      if (text.length < 1) return res.status(400).json({ error: 'Write a reply first.' });
      const newStatus = STATUSES.includes(req.body.status) ? req.body.status : 'in_progress';
      const r = await tickets.updateOne(
        { _id, $expr: { $lt: [{ $size: { $ifNull: ['$messages', []] } }, MAX_THREAD] } },
        {
          $push: { messages: { from: 'support', body: text, at: now, by: session.email } },
          $set: { status: newStatus, lastMessageAt: now, updatedAt: now, unreadForAdmin: false, repliedBy: session.email },
        }
      );
      if (!r.matchedCount) return res.status(404).json({ error: 'Ticket not found, or this conversation is already very long.' });
      await db.collection('admin_logs').insertOne({ adminEmail: session.email, action: 'support_reply', ticketId, timestamp: now }).catch(() => {});
      return res.status(200).json({ success: true, message: 'Reply sent. The customer will see it in their Support page.' });
    }

    if (action === 'status') {
      const status = req.body.status;
      if (!STATUSES.includes(status)) return res.status(400).json({ error: 'Unknown status.' });
      await tickets.updateOne({ _id }, { $set: { status, updatedAt: now, updatedBy: session.email, unreadForAdmin: false } });
      await db.collection('admin_logs').insertOne({ adminEmail: session.email, action: 'support_status', ticketId, status, timestamp: now }).catch(() => {});
      return res.status(200).json({ success: true });
    }

    if (action === 'note') {
      // Private: stored on the ticket but never returned to the customer by the otc endpoint.
      await tickets.updateOne({ _id }, { $set: { adminNote: String(req.body.adminNote ?? '').slice(0, 2000), updatedAt: now, updatedBy: session.email } });
      return res.status(200).json({ success: true });
    }

    if (action === 'mark_read') {
      await tickets.updateOne({ _id }, { $set: { unreadForAdmin: false } });
      return res.status(200).json({ success: true });
    }

    return res.status(400).json({ error: 'Unknown action.' });
  } catch (e) {
    console.error('[admin support]', e.message);
    return res.status(500).json({ error: 'Something went wrong.' });
  }
}
