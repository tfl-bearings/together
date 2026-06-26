import { connectToDatabase } from '../../lib/mongodb';
import { isRateLimited } from '../../lib/security';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (isRateLimited(req, res, 'support', 3)) return;

  const { name, email, subject, message, walletAddress } = req.body;
  if (!name || !email || !message) return res.status(400).json({ error: 'name, email, message required' });

  try {
    const { db } = await connectToDatabase();
    await db.collection('support_tickets').insertOne({
      name, email, subject: subject || 'General Inquiry', message,
      walletAddress: walletAddress || null,
      status: 'open',
      createdAt: new Date(),
    });
    return res.status(200).json({ success: true });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
