import { connectToDatabase } from '../../lib/mongodb';
import { isRateLimited } from '../../lib/security';
import { getSessionWallet } from '../../lib/userAuth';
import crypto from 'crypto';

// Customer support tickets, as a real back-and-forth conversation.
//
// A ticket holds a `messages` array. Each entry is { from: 'customer' | 'support', body, at }.
// GET                              -> the signed-in customer's tickets, newest first, with the whole thread
// POST { action: 'create' }        -> opens a ticket (first message included); linked to the
//                                     signed-in account if there is one, else name + email only
// POST { action: 'reply' }         -> adds a follow-up message to one of THEIR tickets
//
// The account always comes from the session cookie, never from the request:
// trusting a walletAddress sent by the browser let anyone who knew an account
// id read that customer's conversations or post in them.

const MAX_MESSAGE = 4000;
const MAX_SUBJECT = 120;
const MAX_OPEN_TICKETS = 10;      // stops one account filling the queue
const MAX_THREAD = 100;

// Short human-friendly reference (#A4F2) so the customer can quote it. Not a secret, not an id.
const makeRef = () => '#' + crypto.randomBytes(2).toString('hex').toUpperCase();
const clean = (v, max) => String(v ?? '').trim().slice(0, max);
const isEmail = e => /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/.test(e);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const { db } = await connectToDatabase();
    const tickets = db.collection('support_tickets');

    // ---- the customer's own tickets ----
    if (req.method === 'GET') {
      const walletAddress = await getSessionWallet(req, db);
      if (!walletAddress) return res.status(401).json({ error: 'Please sign in to see your messages.' });
      const mine = await tickets.find({ walletAddress }).sort({ lastMessageAt: -1, createdAt: -1 }).limit(50).toArray();
      return res.status(200).json({
        tickets: mine.map(t => ({
          id: String(t._id),
          ref: t.ref || '',
          subject: t.subject,
          status: t.status,
          createdAt: t.createdAt,
          lastMessageAt: t.lastMessageAt || t.createdAt,
          // Older tickets predate threads: show their single message so nothing is lost.
          messages: Array.isArray(t.messages) && t.messages.length
            ? t.messages.map(m => ({ from: m.from, body: m.body, at: m.at }))
            : [{ from: 'customer', body: t.message || '', at: t.createdAt }],
        })),
      });
    }

    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
    if (isRateLimited(req, res, 'support', 5)) return;

    const body = req.body || {};
    const action = body.action === 'reply' ? 'reply' : 'create';
    const now = new Date();

    // ---- follow-up on an existing ticket ----
    if (action === 'reply') {
      const walletAddress = await getSessionWallet(req, db);
      const ticketId = clean(body.ticketId, 40);
      const message = clean(body.message, MAX_MESSAGE);
      if (!walletAddress) return res.status(401).json({ error: 'Please sign in first.' });
      if (!/^[0-9a-f]{24}$/i.test(ticketId)) return res.status(400).json({ error: 'Unknown conversation.' });
      if (message.length < 2) return res.status(400).json({ error: 'Please write a message.' });

      const { ObjectId } = await import('mongodb');
      // The walletAddress in the filter is what stops anyone adding messages to someone else's ticket.
      const r = await tickets.updateOne(
        { _id: new ObjectId(ticketId), walletAddress, $expr: { $lt: [{ $size: { $ifNull: ['$messages', []] } }, MAX_THREAD] } },
        {
          $push: { messages: { from: 'customer', body: message, at: now } },
          $set: { status: 'open', lastMessageAt: now, updatedAt: now, unreadForAdmin: true },
        }
      );
      if (!r.matchedCount) return res.status(404).json({ error: 'That conversation was not found, or it already has too many messages.' });
      return res.status(200).json({ success: true, message: 'Message sent. We usually reply within 24 hours.' });
    }

    // ---- new ticket ----
    const name = clean(body.name, 80);
    const email = clean(body.email, 120).toLowerCase();
    const subject = clean(body.subject, MAX_SUBJECT) || 'General Inquiry';
    const message = clean(body.message, MAX_MESSAGE);
    const walletAddress = (await getSessionWallet(req, db)) || null;
    if (!name || !email || !message) return res.status(400).json({ error: 'Please fill in your name, email and message.' });
    if (!isEmail(email)) return res.status(400).json({ error: 'Please enter a valid email address.' });
    if (message.length < 2) return res.status(400).json({ error: 'Please write a message.' });

    if (walletAddress) {
      const open = await tickets.countDocuments({ walletAddress, status: { $ne: 'closed' } });
      if (open >= MAX_OPEN_TICKETS) return res.status(429).json({ error: 'You already have several open conversations. Please continue in one of those.' });
    }

    const ref = makeRef();
    const doc = await tickets.insertOne({
      name, email, subject,
      message,                                   // kept so anything reading the old shape still works
      messages: [{ from: 'customer', body: message, at: now }],
      walletAddress,
      ref,
      status: 'open',
      unreadForAdmin: true,
      createdAt: now,
      lastMessageAt: now,
    });

    return res.status(200).json({
      success: true,
      ref,
      ticketId: String(doc.insertedId),
      linkedToAccount: !!walletAddress,
      message: `Your ticket ${ref} has been created. We usually reply within 24 hours${walletAddress ? ', and the reply will appear here in Support' : ''}.`,
    });
  } catch (e) {
    console.error('[support]', e.message);
    return res.status(500).json({ error: 'Could not send your message right now. Please try again.' });
  }
}
