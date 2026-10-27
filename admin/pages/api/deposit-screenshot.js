import { connectToDatabase } from '../../lib/mongodb';
import { requireAdmin } from '../../lib/middleware';
import { ObjectId } from 'mongodb';

// GET ?id=<depositId> -> the payment screenshot a customer sent with a
// deposit. Loaded only when an admin opens it (the pending list leaves images
// out); each view is logged.
export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const session = await requireAdmin(req, res);
  if (!session) return;

  const id = String(req.query.id || '');
  if (!/^[0-9a-f]{24}$/i.test(id)) return res.status(400).json({ error: 'Invalid deposit.' });

  try {
    const { db } = await connectToDatabase();
    const deposit = await db.collection('deposits').findOne({ _id: new ObjectId(id) }, { projection: { screenshot: 1, walletAddress: 1 } });
    if (!deposit) return res.status(404).json({ error: 'Deposit not found.' });
    if (typeof deposit.screenshot !== 'string' || !/^data:image\/(png|jpe?g|webp);base64,/.test(deposit.screenshot))
      return res.status(404).json({ error: 'No screenshot was sent with this deposit.' });

    await db.collection('admin_logs').insertOne({ adminEmail: session.email, action: 'view_deposit_screenshot', walletAddress: deposit.walletAddress, depositId: id, timestamp: new Date() }).catch(() => {});
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).json({ screenshot: deposit.screenshot });
  } catch (e) {
    console.error('[deposit-screenshot]', e.message);
    return res.status(500).json({ error: 'Could not load the screenshot.' });
  }
}
