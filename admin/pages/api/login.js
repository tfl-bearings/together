import { connectToDatabase } from '../../lib/mongodb';
import { generateToken, getAdminEmails } from '../../lib/auth';
import crypto from 'crypto';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'Email and password required' });

  const allowedEmails = getAdminEmails();
  if (!allowedEmails.includes(email.toLowerCase().trim()))
    return res.status(401).json({ error: 'Invalid credentials' });

  const expectedPassword = process.env.ADMIN_PASSWORD || 'snipexadmin2026';
  if (password !== expectedPassword)
    return res.status(401).json({ error: 'Invalid credentials' });

  try {
    const { db } = await connectToDatabase();
    const token = generateToken(email);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

    await db.collection('admin_sessions').insertOne({
      token, email, createdAt: new Date(), expiresAt,
    });

    // Set cookie
    res.setHeader('Set-Cookie', `admin_session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=86400`);
    return res.status(200).json({ success: true, email });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
