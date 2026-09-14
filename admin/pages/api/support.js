import { connectToDatabase } from '../../lib/mongodb';
import { requireAdmin } from '../../lib/middleware';
import { ObjectId } from 'mongodb';

export default async function handler(req, res) {
  const session = await requireAdmin(req, res);
  if (!session) return;

  const { db } = await connectToDatabase();

  if (req.method === 'GET') {
    const { status } = req.query;
    const query = status ? { status } : {};
    const tickets = await db.collection('support_tickets').find(query).sort({ createdAt: -1 }).limit(100).toArray();
    return res.status(200).json({ tickets });
  }

  if (req.method === 'POST') {
    const { ticketId, status, adminNote } = req.body;
    if (!ticketId) return res.status(400).json({ error: 'ticketId required' });

    await db.collection('support_tickets').updateOne(
      { _id: new ObjectId(ticketId) },
      { $set: { status, adminNote, updatedBy: session.email, updatedAt: new Date() } }
    );

    return res.status(200).json({ success: true });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
