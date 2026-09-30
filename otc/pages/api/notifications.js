import { connectToDatabase } from '../../lib/mongodb';
import { getSessionWallet } from '../../lib/userAuth';
import { ObjectId } from 'mongodb';

// Reads (and marks read) the notifications an admin sent to this account via the
// admin panel's send_notification action. Always scoped to the logged-in
// account from the session cookie, so one user can never read or dismiss
// another's messages.
export default async function handler(req, res) {
  try {
    const { db } = await connectToDatabase();
    const walletAddress = await getSessionWallet(req, db);
    if (!walletAddress) return res.status(401).json({ error: 'Please log in first.' });

    if (req.method === 'GET') {
      const notifications = await db.collection('notifications')
        .find({ walletAddress })
        .sort({ createdAt: -1 })
        .limit(50)
        .toArray();
      const unread = notifications.filter(n => !n.read).length;
      return res.status(200).json({ notifications, unread });
    }

    if (req.method === 'POST') {
      const { id, all } = req.body;
      if (all) {
        await db.collection('notifications').updateMany(
          { walletAddress, read: { $ne: true } },
          { $set: { read: true, readAt: new Date() } }
        );
      } else if (id) {
        await db.collection('notifications').updateOne(
          { _id: new ObjectId(id), walletAddress }, // scoped — can't mark someone else's
          { $set: { read: true, readAt: new Date() } }
        );
      } else {
        return res.status(400).json({ error: 'id or all required' });
      }
      return res.status(200).json({ success: true });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (e) {
    console.error('[notifications]', e.message);
    return res.status(500).json({ error: 'Could not load notifications right now.' });
  }
}
